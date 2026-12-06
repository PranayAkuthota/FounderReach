import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

export interface SafeSendParams {
  authenticatedUserTestEmail: string;
  requestedRecipient?: string;
  founderKnownEmails: string[];
  founderName: string;
  startupName: string;
  subject: string;
  body: string;
}

export interface SafeSendResult {
  recipientEmail: string;
  transportMode: 'SMTP' | 'LOCAL_PREVIEW';
  delivered: boolean;
  previewed: boolean;
  messageId: string;
  summary: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

/**
 * Enforces non-negotiable assignment guardrail:
 * - Never sends to real founders.
 * - Never allows arbitrary recipient overrides.
 * - Routes test sends strictly to authenticated user's own testEmail.
 */
export function enforceSelfOnlyRecipient(params: {
  authenticatedUserTestEmail: string;
  requestedRecipient?: string;
  founderKnownEmails: string[];
}): string {
  const selfEmail = params.authenticatedUserTestEmail.trim().toLowerCase();
  if (!selfEmail) {
    throw new AppError('User test email address is not configured', 400, 'TEST_EMAIL_MISSING');
  }

  if (params.requestedRecipient !== undefined) {
    const requested = params.requestedRecipient.trim().toLowerCase();
    const isFounderAddress = params.founderKnownEmails.some(
      (fe) => fe.trim().toLowerCase() === requested,
    );

    if (isFounderAddress && requested !== selfEmail) {
      throw new AppError(
        'Sending emails to real founders is strictly disabled during this assignment. Test sends are allowed only to your own address.',
        403,
        'FOUNDER_RECIPIENT_BLOCKED',
      );
    }

    if (requested !== selfEmail) {
      throw new AppError(
        `Recipient override blocked by safe test-send mode. Test emails may only be sent to your own verified address (${selfEmail}).`,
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

export async function sendSafeTestEmail(params: SafeSendParams): Promise<SafeSendResult> {
  const recipientEmail = enforceSelfOnlyRecipient({
    authenticatedUserTestEmail: params.authenticatedUserTestEmail,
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

  if (isSmtpConfigured()) {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });

    const fromAddress = env.SMTP_FROM_EMAIL || env.SMTP_USER;
    const info = await transporter.sendMail({
      from: `"${env.SMTP_FROM_NAME}" <${fromAddress}>`,
      to: recipientEmail,
      subject: wrappedSubject,
      text: wrappedText,
    });

    logger.info('Real SMTP self-test email delivered', {
      recipientEmail,
      messageId: info.messageId,
    });

    return {
      recipientEmail,
      transportMode: 'SMTP',
      delivered: true,
      previewed: false,
      messageId: info.messageId,
      summary: `Delivered via SMTP to your test address (${recipientEmail}).`,
    };
  }

  const previewId = `local-preview-${Date.now()}`;
  logger.info('Recorded local preview test-send (SMTP not configured)', {
    recipientEmail,
    previewId,
  });

  return {
    recipientEmail,
    transportMode: 'LOCAL_PREVIEW',
    delivered: false,
    previewed: true,
    messageId: previewId,
    summary: `Recorded as a local self-test preview for ${recipientEmail} (SMTP not configured — no external email sent).`,
  };
}

