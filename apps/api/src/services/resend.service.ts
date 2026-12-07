import { Resend, type CreateEmailOptions, type CreateEmailRequestOptions, type CreateEmailResponse } from 'resend';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

const UNVERIFIABLE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

export interface ResendRuntimeConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
  timeoutMs: number;
}

export interface ResendClientLike {
  emails: {
    send(
      payload: CreateEmailOptions,
      requestOptions?: CreateEmailRequestOptions,
    ): Promise<CreateEmailResponse>;
  };
}

export interface SendViaResendParams {
  to: string;
  subject: string;
  text: string;
  idempotencyKey?: string;
}

export interface SendViaResendOptions {
  resendConfig?: ResendRuntimeConfig;
  createClient?: (apiKey: string) => ResendClientLike;
}

export interface SendViaResendResult {
  messageId: string;
  deliveryStatus: 'ACCEPTED_BY_PROVIDER';
}

export function getResendRuntimeConfig(override?: ResendRuntimeConfig): ResendRuntimeConfig {
  if (override) return override;
  return {
    apiKey: env.RESEND_API_KEY.trim(),
    fromEmail: env.RESEND_FROM_EMAIL.trim(),
    fromName: env.RESEND_FROM_NAME.trim() || 'FounderReach Test Send',
    timeoutMs: env.RESEND_TIMEOUT_MS,
  };
}

export function isResendConfigured(config?: ResendRuntimeConfig): boolean {
  const c = getResendRuntimeConfig(config);
  return Boolean(c.apiKey && c.fromEmail);
}

export function hasPartialResendConfig(config?: ResendRuntimeConfig): boolean {
  const c = getResendRuntimeConfig(config);
  return Boolean(c.apiKey) !== Boolean(c.fromEmail);
}

/**
 * Validates that RESEND_FROM_EMAIL is syntactically valid and does not blindly rely on
 * consumer webmail domains (e.g. gmail.com) that cannot be domain-verified in Resend.
 */
export function validateResendSenderAddress(fromEmail: string): string {
  const clean = fromEmail.trim();
  if (/[\r\n<>]/.test(clean) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new AppError(
      'RESEND_FROM_EMAIL must be a valid sender email address on a verified Resend domain.',
      422,
      'RESEND_SENDER_INVALID',
    );
  }

  const domain = clean.split('@')[1]?.toLowerCase() ?? '';
  if (UNVERIFIABLE_WEBMAIL_DOMAINS.has(domain)) {
    throw new AppError(
      `Consumer webmail domains (${domain}) cannot be verified as Resend senders. Configure RESEND_FROM_EMAIL with an address on your verified Resend domain (or onboarding@resend.dev for account-owner sandbox testing); your personal test email remains the recipient.`,
      422,
      'RESEND_SENDER_UNVERIFIED',
    );
  }

  return clean;
}

interface ResendErrorLike {
  name?: string;
  statusCode?: number | null;
  message?: string;
  code?: string;
}

function redactResendSecrets(message: string, explicitSecret?: string): string {
  let out = message
    .replace(/\bre_[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_RESEND_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+\b/gi, 'Bearer [REDACTED]');
  if (explicitSecret && explicitSecret.trim().length > 0) {
    out = out.split(explicitSecret.trim()).join('[REDACTED_RESEND_KEY]');
  }
  return out;
}

export function classifyResendError(err: unknown, explicitSecret?: string): AppError {
  const shape = (err && typeof err === 'object' ? err : {}) as ResendErrorLike;
  const name = (shape.name || '').toLowerCase();
  const code = (shape.code || '').toUpperCase();
  const statusCode = typeof shape.statusCode === 'number' ? shape.statusCode : undefined;
  const rawMessage = redactResendSecrets(
    err instanceof Error ? err.message : String(shape.message || err || 'Unknown Resend error'),
    explicitSecret,
  );
  const msgLower = rawMessage.toLowerCase();

  logger.error('Resend test-send failed', {
    name: name || undefined,
    code: code || undefined,
    statusCode,
    message: rawMessage.slice(0, 300),
  });

  if (
    name === 'aborterror' ||
    name === 'timeouterror' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    msgLower.includes('timed out') ||
    msgLower.includes('timeout')
  ) {
    return new AppError(
      'Resend API request timed out before confirmation. Refresh Activity & Test History to check status before retrying.',
      504,
      'RESEND_TIMEOUT',
    );
  }

  if (
    name === 'invalid_api_key' ||
    name === 'missing_api_key' ||
    name === 'restricted_api_key' ||
    name === 'invalid_access' ||
    statusCode === 401
  ) {
    return new AppError(
      'Resend API authentication failed. Check RESEND_API_KEY in server configuration.',
      502,
      'RESEND_AUTH_FAILED',
    );
  }

  if (
    name === 'monthly_quota_exceeded' ||
    name === 'daily_quota_exceeded' ||
    name === 'rate_limit_exceeded' ||
    statusCode === 429 ||
    msgLower.includes('quota') ||
    msgLower.includes('rate limit')
  ) {
    return new AppError(
      'Resend sending quota or rate limit exceeded. Please try again later.',
      429,
      'RESEND_QUOTA_EXCEEDED',
    );
  }

  if (
    name === 'invalid_from_address' ||
    ((statusCode === 403 || statusCode === 422 || name === 'validation_error') &&
      (msgLower.includes('domain') ||
        msgLower.includes('not verified') ||
        msgLower.includes('verify') ||
        msgLower.includes('sender') ||
        msgLower.includes('from')))
  ) {
    return new AppError(
      'Sender address or domain is not verified in Resend. Verify your sending domain in Resend and configure RESEND_FROM_EMAIL accordingly.',
      422,
      'RESEND_SENDER_UNVERIFIED',
    );
  }

  if (
    name === 'concurrent_idempotent_requests' ||
    name === 'invalid_idempotent_request' ||
    statusCode === 409
  ) {
    return new AppError(
      'Duplicate test-send request is already being processed or conflicted with an idempotency key.',
      409,
      'RESEND_IDEMPOTENCY_CONFLICT',
    );
  }

  if (
    name === 'validation_error' ||
    name === 'invalid_idempotency_key' ||
    name === 'invalid_parameter' ||
    name === 'missing_required_field' ||
    statusCode === 400 ||
    statusCode === 422
  ) {
    return new AppError(
      'Resend rejected the email payload due to validation settings. Check RESEND_FROM_EMAIL and recipient formatting.',
      400,
      'RESEND_VALIDATION_ERROR',
    );
  }

  return new AppError(
    'Unable to send test email via Resend. Check network connectivity and Resend service status.',
    502,
    'RESEND_DELIVERY_FAILED',
  );
}

function defaultCreateClient(apiKey: string): ResendClientLike {
  return new Resend(apiKey);
}

export async function sendViaResend(
  params: SendViaResendParams,
  options: SendViaResendOptions = {},
): Promise<SendViaResendResult> {
  const config = getResendRuntimeConfig(options.resendConfig);

  if (!isResendConfigured(config)) {
    throw new AppError(
      'Resend is not fully configured. Set both RESEND_API_KEY and RESEND_FROM_EMAIL.',
      503,
      'RESEND_CONFIG_INCOMPLETE',
    );
  }

  const verifiedFromEmail = validateResendSenderAddress(config.fromEmail);
  const safeFromName = config.fromName.replace(/["\r\n<>]/g, '').trim() || 'FounderReach Test Send';
  const client = (options.createClient ?? defaultCreateClient)(config.apiKey);

  let timer: NodeJS.Timeout | undefined;
  let response: CreateEmailResponse;
  try {
    response = await Promise.race([
      client.emails.send(
        {
          from: `${safeFromName} <${verifiedFromEmail}>`,
          to: [params.to],
          subject: params.subject,
          text: params.text,
        },
        params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined,
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(Object.assign(new Error('Resend API request timed out'), { name: 'TimeoutError', code: 'ETIMEDOUT' }));
        }, config.timeoutMs);
      }),
    ]);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw classifyResendError(err, config.apiKey);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (response.error) {
    throw classifyResendError(response.error, config.apiKey);
  }

  const messageId = response.data?.id;
  if (!messageId) {
    throw new AppError(
      'Resend returned an empty response without a message ID.',
      502,
      'RESEND_DELIVERY_FAILED',
    );
  }

  logger.info('Test email accepted by Resend API (provider acceptance recorded)', {
    recipientEmail: params.to,
    messageId,
  });

  return {
    messageId,
    deliveryStatus: 'ACCEPTED_BY_PROVIDER',
  };
}
