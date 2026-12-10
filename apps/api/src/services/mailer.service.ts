import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  hasPartialBrevoConfig,
  isBrevoConfigured,
  sendViaBrevo,
  type BrevoFetchLike,
  type BrevoRuntimeConfig,
} from './brevo.service.js';
import {
  hasPartialResendConfig,
  isResendConfigured,
  sendViaResend,
  type ResendClientLike,
  type ResendRuntimeConfig,
} from './resend.service.js';

export interface SafeSendParams {
  authenticatedUserEmail: string;
  requestedRecipient?: string;
  founderKnownEmails: string[];
  founderName: string;
  startupName: string;
  subject: string;
  body: string;
  idempotencyKey?: string;
}

export interface SafeSendResult {
  recipientEmail: string;
  transportMode: 'BREVO' | 'RESEND' | 'SMTP' | 'LOCAL_PREVIEW';
  deliveryStatus: 'ACCEPTED_BY_PROVIDER' | 'LOCAL_PREVIEW';
  delivered: boolean;
  previewed: boolean;
  messageId: string;
  summary: string;
}

export interface SmtpRuntimeConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
  connectionTimeoutMs: number;
  greetingTimeoutMs: number;
  socketTimeoutMs: number;
}

export interface SmtpTransportLike {
  sendMail(mailOptions: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<{ messageId?: string }>;
  close?: () => void;
}

export interface SendSafeTestEmailOptions {
  brevoConfig?: BrevoRuntimeConfig;
  brevoFetchFn?: BrevoFetchLike;
  resendConfig?: ResendRuntimeConfig;
  createResendClient?: (apiKey: string) => ResendClientLike;
  smtpConfig?: SmtpRuntimeConfig;
  createTransport?: (config: SmtpRuntimeConfig) => SmtpTransportLike;
}

interface NodemailerErrorShape {
  code?: string;
  command?: string;
  responseCode?: number;
  message?: string;
}

function getRuntimeSmtpConfig(override?: SmtpRuntimeConfig): SmtpRuntimeConfig {
  if (override) return override;
  return {
    host: env.SMTP_HOST.trim(),
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER.trim(),
    pass: env.SMTP_PASS,
    fromName: env.SMTP_FROM_NAME,
    fromEmail: env.SMTP_FROM_EMAIL.trim(),
    connectionTimeoutMs: env.SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeoutMs: env.SMTP_GREETING_TIMEOUT_MS,
    socketTimeoutMs: env.SMTP_SOCKET_TIMEOUT_MS,
  };
}

export function isSmtpConfigured(config?: SmtpRuntimeConfig): boolean {
  const c = getRuntimeSmtpConfig(config);
  return Boolean(c.host && c.user && c.pass);
}

export function hasPartialSmtpConfig(config?: SmtpRuntimeConfig): boolean {
  const c = getRuntimeSmtpConfig(config);
  const parts = [Boolean(c.host), Boolean(c.user), Boolean(c.pass)];
  return parts.some(Boolean) && !parts.every(Boolean);
}

export function getActiveEmailProvider(options?: {
  brevoConfig?: BrevoRuntimeConfig;
  resendConfig?: ResendRuntimeConfig;
  smtpConfig?: SmtpRuntimeConfig;
}): 'BREVO' | 'RESEND' | 'SMTP' | 'LOCAL_PREVIEW' {
  if (isBrevoConfigured(options?.brevoConfig)) {
    return 'BREVO';
  }
  if (isResendConfigured(options?.resendConfig)) {
    return 'RESEND';
  }
  if (isSmtpConfigured(options?.smtpConfig)) {
    return 'SMTP';
  }
  return 'LOCAL_PREVIEW';
}

/**
 * Maps low-level Nodemailer / socket / TLS / auth errors into deterministic HTTP AppErrors
 * without exposing secrets or raw credentials.
 */
export function classifySmtpError(err: unknown, config: SmtpRuntimeConfig): AppError {
  const shape = (err && typeof err === 'object' ? err : {}) as NodemailerErrorShape;
  const code = (shape.code || '').toUpperCase();
  const command = (shape.command || '').toUpperCase();
  const responseCode = typeof shape.responseCode === 'number' ? shape.responseCode : undefined;
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown SMTP error');
  const msgLower = rawMessage.toLowerCase();

  logger.error('SMTP test-send failed', {
    host: config.host,
    port: config.port,
    secure: config.secure,
    code: code || undefined,
    command: command || undefined,
    responseCode,
    message: rawMessage.slice(0, 300),
  });

  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    msgLower.includes('connection timeout') ||
    msgLower.includes('greeting never received') ||
    msgLower.includes('timed out')
  ) {
    return new AppError(
      'Unable to connect to the SMTP server. Check your SMTP configuration.',
      504,
      'SMTP_CONNECTION_TIMEOUT',
    );
  }

  if (
    code === 'EAUTH' ||
    code === 'NOAUTH' ||
    command === 'AUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    msgLower.includes('invalid login') ||
    msgLower.includes('username and password not accepted') ||
    msgLower.includes('authentication failed')
  ) {
    return new AppError(
      'SMTP authentication failed. Check SMTP_USER and SMTP_PASS (or provider App Password).',
      502,
      'SMTP_AUTH_FAILED',
    );
  }

  if (
    code === 'ETLS' ||
    code.startsWith('ERR_TLS') ||
    code.startsWith('CERT_') ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'EPROTO' ||
    command === 'STARTTLS' ||
    msgLower.includes('wrong version number') ||
    msgLower.includes('tls') ||
    msgLower.includes('certificate')
  ) {
    return new AppError(
      'SMTP TLS/SSL negotiation failed. Verify SMTP_PORT and SMTP_SECURE match your provider.',
      502,
      'SMTP_TLS_ERROR',
    );
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EDNS' ||
    code === 'EAI_AGAIN' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'ECONNRESET' ||
    code === 'ESOCKET' ||
    code === 'ECONNECTION' ||
    code === 'EPROTOCOL' ||
    command === 'CONN'
  ) {
    return new AppError(
      'Unable to connect to the SMTP server. Check your SMTP configuration.',
      502,
      'SMTP_CONNECTION_FAILED',
    );
  }

  if (
    code === 'EENVELOPE' ||
    code === 'EMESSAGE' ||
    code === 'EADDRESS' ||
    code === 'ESTREAM' ||
    (responseCode !== undefined && responseCode >= 500)
  ) {
    return new AppError(
      'The SMTP server rejected the message. Check SMTP_FROM_EMAIL and recipient settings.',
      502,
      'SMTP_DELIVERY_REJECTED',
    );
  }

  return new AppError(
    'Unable to send test email via SMTP. Check your SMTP configuration.',
    502,
    'SMTP_SEND_FAILED',
  );
}

/**
 * Enforces non-negotiable assignment guardrail:
 * - Never sends to real founders.
 * - Never allows arbitrary recipient overrides.
 * - Routes test sends strictly to the authenticated user's own account email (user.email).
 */
export function enforceSelfOnlyRecipient(params: {
  authenticatedUserEmail: string;
  requestedRecipient?: string;
  founderKnownEmails: string[];
}): string {
  const selfEmail = params.authenticatedUserEmail.trim().toLowerCase();
  if (!selfEmail) {
    throw new AppError('Authenticated user email address is missing', 400, 'ACCOUNT_EMAIL_MISSING');
  }

  const normalizedFounderEmails = new Set(
    params.founderKnownEmails.map((fe) => fe.trim().toLowerCase()).filter(Boolean),
  );

  if (normalizedFounderEmails.has(selfEmail)) {
    throw new AppError(
      'Sending emails to real founders is strictly disabled during this assignment. Accounts matching known founder contact addresses cannot receive test emails.',
      403,
      'FOUNDER_RECIPIENT_BLOCKED',
    );
  }

  if (params.requestedRecipient !== undefined) {
    const requested = params.requestedRecipient.trim().toLowerCase();

    if (normalizedFounderEmails.has(requested)) {
      throw new AppError(
        'Sending emails to real founders is strictly disabled during this assignment. Test sends are allowed only to your authenticated account email.',
        403,
        'FOUNDER_RECIPIENT_BLOCKED',
      );
    }

    if (requested !== selfEmail) {
      throw new AppError(
        `Recipient override blocked by safe test-send mode. Test emails may only be sent to your authenticated account email (${selfEmail}).`,
        403,
        'RECIPIENT_BLOCKED_BY_SAFE_MODE',
      );
    }
  }

  if (!env.SAFE_TEST_SEND_ONLY) {
    // Even if env flag is altered, assignment safety guardrail requires self-only in this build
    logger.warn('SAFE_TEST_SEND_ONLY was false; enforcing self-only guardrail anyway');
  }

  return selfEmail;
}

function defaultCreateTransport(config: SmtpRuntimeConfig): SmtpTransportLike {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    connectionTimeout: config.connectionTimeoutMs,
    greetingTimeout: config.greetingTimeoutMs,
    socketTimeout: config.socketTimeoutMs,
    dnsTimeout: Math.min(config.connectionTimeoutMs, 8000),
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

async function sendWithHardTimeout(
  transporter: SmtpTransportLike,
  mailOptions: { from: string; to: string; subject: string; text: string },
  deadlineMs: number,
): Promise<{ messageId?: string }> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      transporter.sendMail(mailOptions),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error('Connection timeout') as Error & NodemailerErrorShape;
          timeoutErr.code = 'ETIMEDOUT';
          timeoutErr.command = 'CONN';
          reject(timeoutErr);
        }, deadlineMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function sendSafeTestEmail(
  params: SafeSendParams,
  options: SendSafeTestEmailOptions = {},
): Promise<SafeSendResult> {
  const recipientEmail = enforceSelfOnlyRecipient({
    authenticatedUserEmail: params.authenticatedUserEmail,
    requestedRecipient: params.requestedRecipient,
    founderKnownEmails: params.founderKnownEmails,
  });

  const wrappedSubject = `[FounderReach Test — ${params.founderName} @ ${params.startupName}] ${params.subject}`;
  const wrappedText = [
    '--- FOUNDERREACH SAFE SELF-TEST PREVIEW ---',
    `Intended Founder: ${params.founderName} (${params.startupName})`,
    `Delivered Strictly To Your Address: ${recipientEmail}`,
    '------------------------------------------',
    '',
    params.body,
  ].join('\n');

  // 1. Primary Transactional Provider: Brevo HTTP API (HTTPS / Port 443)
  if (hasPartialBrevoConfig(options.brevoConfig)) {
    throw new AppError(
      'Brevo configuration is incomplete. Set both BREVO_API_KEY and BREVO_FROM_EMAIL (or clear both to fall back to optional Resend / SMTP / local preview).',
      503,
      'BREVO_CONFIG_INCOMPLETE',
    );
  }

  if (isBrevoConfigured(options.brevoConfig)) {
    const brevoRes = await sendViaBrevo(
      {
        to: recipientEmail,
        subject: wrappedSubject,
        text: wrappedText,
        idempotencyKey: params.idempotencyKey,
      },
      {
        brevoConfig: options.brevoConfig,
        fetchFn: options.brevoFetchFn,
      },
    );

    return {
      recipientEmail,
      transportMode: 'BREVO',
      deliveryStatus: brevoRes.deliveryStatus,
      delivered: true,
      previewed: false,
      messageId: brevoRes.messageId,
      summary: `Accepted by Brevo (ID: ${brevoRes.messageId}) for delivery to your test address (${recipientEmail}). Provider acceptance does not confirm final inbox delivery.`,
    };
  }

  // 2. Optional Transactional Provider: Resend API (HTTPS / Port 443)
  if (hasPartialResendConfig(options.resendConfig)) {
    throw new AppError(
      'Resend configuration is incomplete. Set both RESEND_API_KEY and RESEND_FROM_EMAIL (or clear both to fall back to optional SMTP / local preview).',
      503,
      'RESEND_CONFIG_INCOMPLETE',
    );
  }

  if (isResendConfigured(options.resendConfig)) {
    const resendRes = await sendViaResend(
      {
        to: recipientEmail,
        subject: wrappedSubject,
        text: wrappedText,
        idempotencyKey: params.idempotencyKey,
      },
      {
        resendConfig: options.resendConfig,
        createClient: options.createResendClient,
      },
    );

    return {
      recipientEmail,
      transportMode: 'RESEND',
      deliveryStatus: resendRes.deliveryStatus,
      delivered: true,
      previewed: false,
      messageId: resendRes.messageId,
      summary: `Accepted by Resend (ID: ${resendRes.messageId}) for delivery to your test address (${recipientEmail}). Provider acceptance does not confirm final inbox delivery.`,
    };
  }

  // 2. Optional Fallback Transport: SMTP (only when Resend is unconfigured)
  const smtpConfig = getRuntimeSmtpConfig(options.smtpConfig);

  if (hasPartialSmtpConfig(smtpConfig)) {
    logger.warn('Incomplete SMTP configuration detected on test-send', {
      hostSet: Boolean(smtpConfig.host),
      userSet: Boolean(smtpConfig.user),
      passSet: Boolean(smtpConfig.pass),
      port: smtpConfig.port,
      secure: smtpConfig.secure,
    });
    throw new AppError(
      'SMTP configuration is incomplete. Set SMTP_HOST, SMTP_USER, and SMTP_PASS, or clear all SMTP values to use local preview mode.',
      503,
      'SMTP_CONFIG_INCOMPLETE',
    );
  }

  if (isSmtpConfigured(smtpConfig)) {
    if (smtpConfig.port === 465 && !smtpConfig.secure) {
      logger.warn('SMTP_PORT is 465 while SMTP_SECURE is false; implicit TLS typically requires SMTP_SECURE=true', {
        host: smtpConfig.host,
        port: smtpConfig.port,
      });
    }

    const transporter = (options.createTransport ?? defaultCreateTransport)(smtpConfig);
    const fromAddress = smtpConfig.fromEmail || smtpConfig.user;
    // Exceeds Nodemailer's internal connection/greeting/socket timers so Nodemailer destroys
    // its underlying TCP socket first; acts strictly as a last-resort deadlock ceiling.
    const hardDeadlineMs =
      smtpConfig.connectionTimeoutMs + smtpConfig.greetingTimeoutMs + smtpConfig.socketTimeoutMs + 2000;

    try {
      const info = await sendWithHardTimeout(
        transporter,
        {
          from: `"${smtpConfig.fromName}" <${fromAddress}>`,
          to: recipientEmail,
          subject: wrappedSubject,
          text: wrappedText,
        },
        hardDeadlineMs,
      );

      const messageId = info.messageId || `smtp-${Date.now()}`;
      logger.info('Real SMTP self-test email accepted by SMTP relay', {
        recipientEmail,
        host: smtpConfig.host,
        port: smtpConfig.port,
        messageId,
      });

      return {
        recipientEmail,
        transportMode: 'SMTP',
        deliveryStatus: 'ACCEPTED_BY_PROVIDER',
        delivered: true,
        previewed: false,
        messageId,
        summary: `Accepted via SMTP (ID: ${messageId}) for delivery to your test address (${recipientEmail}).`,
      };
    } catch (err) {
      throw classifySmtpError(err, smtpConfig);
    } finally {
      try {
        transporter.close?.();
      } catch {
        // Ignore transport cleanup errors
      }
    }
  }

  // 3. Zero-config Safe Local Preview (only when NO external provider is configured)
  const previewId = `local-preview-${Date.now()}`;
  logger.info('Recorded local preview test-send (no external email provider configured)', {
    recipientEmail,
    previewId,
  });

  return {
    recipientEmail,
    transportMode: 'LOCAL_PREVIEW',
    deliveryStatus: 'LOCAL_PREVIEW',
    delivered: false,
    previewed: true,
    messageId: previewId,
    summary: `Recorded as a local self-test preview for ${recipientEmail} (no external email provider configured — no email sent).`,
  };
}
