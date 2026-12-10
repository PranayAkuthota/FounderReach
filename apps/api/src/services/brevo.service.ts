import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

const BREVO_SEND_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export interface BrevoRuntimeConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
  timeoutMs: number;
}

export type BrevoFetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface SendViaBrevoParams {
  to: string;
  subject: string;
  text: string;
  idempotencyKey?: string;
}

export interface SendViaBrevoOptions {
  brevoConfig?: BrevoRuntimeConfig;
  fetchFn?: BrevoFetchLike;
}

export interface SendViaBrevoResult {
  messageId: string;
  deliveryStatus: 'ACCEPTED_BY_PROVIDER';
}

export function getBrevoRuntimeConfig(override?: BrevoRuntimeConfig): BrevoRuntimeConfig {
  if (override) return override;
  return {
    apiKey: env.BREVO_API_KEY.trim(),
    fromEmail: env.BREVO_FROM_EMAIL.trim(),
    fromName: env.BREVO_FROM_NAME.trim() || 'FounderReach Test Send',
    timeoutMs: env.BREVO_TIMEOUT_MS,
  };
}

export function isBrevoConfigured(config?: BrevoRuntimeConfig): boolean {
  const c = getBrevoRuntimeConfig(config);
  return Boolean(c.apiKey && c.fromEmail);
}

export function hasPartialBrevoConfig(config?: BrevoRuntimeConfig): boolean {
  const c = getBrevoRuntimeConfig(config);
  return Boolean(c.apiKey) !== Boolean(c.fromEmail);
}

/**
 * Validates BREVO_FROM_EMAIL syntax without blocking individually verified webmail
 * sender addresses (e.g. a verified Gmail sender in Brevo when custom domain DNS
 * authentication is not yet configured).
 */
export function validateBrevoSenderAddress(fromEmail: string): string {
  const clean = fromEmail.trim();
  if (/[\r\n<>]/.test(clean) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new AppError(
      'BREVO_FROM_EMAIL must be a valid email address registered as a verified sender in Brevo.',
      422,
      'BREVO_SENDER_INVALID',
    );
  }
  return clean;
}

export function redactBrevoSecrets(message: string, explicitSecret?: string): string {
  let out = message
    .replace(/\bxkeysib-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_BREVO_KEY]')
    .replace(/\bapi-key\s*:\s*[^\s,;]+/gi, 'api-key: [REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+\b/gi, 'Bearer [REDACTED]');
  if (explicitSecret && explicitSecret.trim().length > 0) {
    out = out.split(explicitSecret.trim()).join('[REDACTED_BREVO_KEY]');
  }
  return out;
}

interface BrevoApiErrorShape {
  status?: number;
  code?: string;
  message?: string;
}

export function classifyBrevoError(err: unknown, explicitSecret?: string): AppError {
  const shape = (err && typeof err === 'object' ? err : {}) as BrevoApiErrorShape;
  const status = typeof shape.status === 'number' ? shape.status : undefined;
  const code = (shape.code || '').toLowerCase();
  const rawMessage = redactBrevoSecrets(
    err instanceof Error ? err.message : String(shape.message || err || 'Unknown Brevo error'),
    explicitSecret,
  );
  const msgLower = rawMessage.toLowerCase();

  logger.error('Brevo transactional email failed', {
    status,
    code: code || undefined,
    message: rawMessage.slice(0, 300),
  });

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    code === 'timeout' ||
    code === 'etimedout' ||
    msgLower.includes('timed out') ||
    msgLower.includes('timeout') ||
    msgLower.includes('aborted')
  ) {
    return new AppError(
      'Brevo API request timed out before confirmation. Refresh Activity & Test History to check status before retrying.',
      504,
      'BREVO_TIMEOUT',
    );
  }

  if (
    status === 401 ||
    code === 'unauthorized' ||
    msgLower.includes('key not found') ||
    msgLower.includes('invalid api key') ||
    msgLower.includes('api-key') ||
    msgLower.includes('authentication')
  ) {
    return new AppError(
      'Brevo API authentication failed. Check BREVO_API_KEY in server configuration.',
      502,
      'BREVO_AUTH_FAILED',
    );
  }

  if (
    status === 403 ||
    code === 'permission_denied' ||
    code === 'account_under_validation' ||
    msgLower.includes('permission') ||
    msgLower.includes('not enabled') ||
    msgLower.includes('account under validation')
  ) {
    return new AppError(
      'Brevo rejected the request due to account permissions or validation status. Confirm your restricted API key enables Transactional Email.',
      502,
      'BREVO_PERMISSION_DENIED',
    );
  }

  if (
    status === 429 ||
    code === 'too_many_requests' ||
    code === 'not_enough_credits' ||
    msgLower.includes('quota') ||
    msgLower.includes('credit') ||
    msgLower.includes('rate limit')
  ) {
    return new AppError(
      'Brevo sending quota or rate limit exceeded. Please try again later.',
      429,
      'BREVO_QUOTA_EXCEEDED',
    );
  }

  if (
    status === 400 ||
    status === 402 ||
    code === 'invalid_parameter' ||
    code === 'missing_parameter'
  ) {
    if (
      msgLower.includes('sender') ||
      msgLower.includes('from') ||
      msgLower.includes('verified') ||
      msgLower.includes('not valid')
    ) {
      return new AppError(
        'Brevo rejected the sender address. Confirm BREVO_FROM_EMAIL matches a verified sender in your Brevo account.',
        422,
        'BREVO_SENDER_INVALID',
      );
    }

    return new AppError(
      'Brevo rejected the email payload due to invalid parameters. Check BREVO_FROM_EMAIL and recipient formatting.',
      400,
      'BREVO_VALIDATION_ERROR',
    );
  }

  return new AppError(
    'Unable to send email via Brevo. Check network connectivity and Brevo service status.',
    502,
    'BREVO_DELIVERY_FAILED',
  );
}

export async function sendViaBrevo(
  params: SendViaBrevoParams,
  options: SendViaBrevoOptions = {},
): Promise<SendViaBrevoResult> {
  const config = getBrevoRuntimeConfig(options.brevoConfig);

  if (!isBrevoConfigured(config)) {
    throw new AppError(
      'Brevo is not fully configured. Set both BREVO_API_KEY and BREVO_FROM_EMAIL.',
      503,
      'BREVO_CONFIG_INCOMPLETE',
    );
  }

  const verifiedFromEmail = validateBrevoSenderAddress(config.fromEmail);
  const safeFromName = config.fromName.replace(/["\r\n<>]/g, '').trim() || 'FounderReach Test Send';
  const fetchImpl = options.fetchFn ?? fetch;

  const headers: Record<string, string> = {};
  if (params.idempotencyKey) {
    headers['X-Idempotency-Key'] = params.idempotencyKey.slice(0, 128);
  }

  const payload = {
    sender: {
      name: safeFromName,
      email: verifiedFromEmail,
    },
    to: [{ email: params.to }],
    subject: params.subject,
    textContent: params.text,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, config.timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(BREVO_SEND_EMAIL_ENDPOINT, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': config.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw classifyBrevoError(err, config.apiKey);
  } finally {
    clearTimeout(timer);
  }

  let parsedBody: { messageId?: string; messageIds?: string[]; code?: string; message?: string } = {};
  try {
    const rawText = await response.text();
    if (rawText.trim()) {
      parsedBody = JSON.parse(rawText) as typeof parsedBody;
    }
  } catch {
    parsedBody = {};
  }

  if (!response.ok) {
    throw classifyBrevoError(
      {
        status: response.status,
        code: parsedBody.code,
        message: parsedBody.message || `Brevo API returned HTTP ${response.status}`,
      },
      config.apiKey,
    );
  }

  const messageId = parsedBody.messageId || parsedBody.messageIds?.[0];
  if (!messageId) {
    throw new AppError(
      'Brevo returned a success response without a messageId.',
      502,
      'BREVO_DELIVERY_FAILED',
    );
  }

  logger.info('Email accepted by Brevo transactional API (provider acceptance recorded)', {
    recipientEmail: params.to,
    messageId,
  });

  return {
    messageId,
    deliveryStatus: 'ACCEPTED_BY_PROVIDER',
  };
}
