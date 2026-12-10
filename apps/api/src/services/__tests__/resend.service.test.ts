import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getActiveEmailProvider, sendSafeTestEmail, type SmtpRuntimeConfig } from '../mailer.service.js';
import {
  sendViaResend,
  validateResendSenderAddress,
  type ResendRuntimeConfig,
} from '../resend.service.js';

const BASE_RESEND_CONFIG: ResendRuntimeConfig = {
  apiKey: 're_test_secret_key_never_expose_12345',
  fromEmail: 'outreach@verified-domain.test',
  fromName: 'FounderReach Test Send',
  timeoutMs: 600,
};

const EMPTY_SMTP_CONFIG: SmtpRuntimeConfig = {
  host: '',
  port: 587,
  secure: false,
  user: '',
  pass: '',
  fromName: 'FounderReach Test Send',
  fromEmail: '',
  connectionTimeoutMs: 600,
  greetingTimeoutMs: 600,
  socketTimeoutMs: 600,
};

const POPULATED_SMTP_CONFIG: SmtpRuntimeConfig = {
  ...EMPTY_SMTP_CONFIG,
  host: 'smtp.fallback.test',
  user: 'fallback@example.test',
  pass: 'fallback-pass',
};

const BASE_PARAMS = {
  authenticatedUserEmail: 'candidate@gmail.com',
  founderKnownEmails: ['founder@startup.in'],
  founderName: 'Founder Name',
  startupName: 'ExampleStartup',
  subject: 'Quick engineering note',
  body: 'Hello, sharing a concise note grounded in your product.',
  idempotencyKey: 'test-send-draft-1-attempt-1',
};

describe('resend.service & primary Resend delivery abstraction (mocked, zero quota)', () => {
  it('selects RESEND when configured, SMTP when only SMTP is configured, else LOCAL_PREVIEW', () => {
    expect(
      getActiveEmailProvider({ resendConfig: BASE_RESEND_CONFIG, smtpConfig: EMPTY_SMTP_CONFIG }),
    ).toBe('RESEND');
    expect(
      getActiveEmailProvider({
        resendConfig: { ...BASE_RESEND_CONFIG, apiKey: '', fromEmail: '' },
        smtpConfig: POPULATED_SMTP_CONFIG,
      }),
    ).toBe('SMTP');
    expect(
      getActiveEmailProvider({
        resendConfig: { ...BASE_RESEND_CONFIG, apiKey: '', fromEmail: '' },
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).toBe('LOCAL_PREVIEW');
  });

  it('accepts email via mocked Resend SDK, preserves messageId + idempotencyKey, allows Gmail recipient, and distinguishes acceptance from inbox delivery', async () => {
    const sendSpy = vi.fn().mockResolvedValue({
      data: { id: 're_mock_msg_abc123' },
      error: null,
      headers: null,
    });

    const res = await sendSafeTestEmail(BASE_PARAMS, {
      resendConfig: BASE_RESEND_CONFIG,
      createResendClient: () => ({ emails: { send: sendSpy } }),
      smtpConfig: POPULATED_SMTP_CONFIG,
    });

    expect(res.transportMode).toBe('RESEND');
    expect(res.deliveryStatus).toBe('ACCEPTED_BY_PROVIDER');
    expect(res.delivered).toBe(true);
    expect(res.previewed).toBe(false);
    expect(res.messageId).toBe('re_mock_msg_abc123');
    expect(res.recipientEmail).toBe('candidate@gmail.com');
    expect(res.summary).toContain('Accepted by Resend (ID: re_mock_msg_abc123)');
    expect(res.summary).toContain('does not confirm final inbox delivery');

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'FounderReach Test Send <outreach@verified-domain.test>',
        to: ['candidate@gmail.com'],
      }),
      { idempotencyKey: 'test-send-draft-1-attempt-1' },
    );
  });

  it('enforces self-only recipient validation before ever calling Resend API', async () => {
    const sendSpy = vi.fn();

    await expect(
      sendSafeTestEmail(
        { ...BASE_PARAMS, requestedRecipient: 'founder@startup.in' },
        {
          resendConfig: BASE_RESEND_CONFIG,
          createResendClient: () => ({ emails: { send: sendSpy } }),
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FOUNDER_RECIPIENT_BLOCKED' });

    await expect(
      sendSafeTestEmail(
        { ...BASE_PARAMS, requestedRecipient: 'other@person.dev' },
        {
          resendConfig: BASE_RESEND_CONFIG,
          createResendClient: () => ({ emails: { send: sendSpy } }),
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'RECIPIENT_BLOCKED_BY_SAFE_MODE' });

    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('rejects consumer webmail sender domains (gmail.com) and provider-reported unverified senders', async () => {
    expect(() => validateResendSenderAddress('someone@gmail.com')).toThrowError(AppError);
    try {
      validateResendSenderAddress('someone@gmail.com');
    } catch (err) {
      expect((err as AppError).statusCode).toBe(422);
      expect((err as AppError).code).toBe('RESEND_SENDER_UNVERIFIED');
    }

    const sendSpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        name: 'validation_error',
        statusCode: 403,
        message: 'The custom-domain.test domain is not verified.',
      },
      headers: null,
    });

    await expect(
      sendViaResend(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          resendConfig: { ...BASE_RESEND_CONFIG, fromEmail: 'hi@custom-domain.test' },
          createClient: () => ({ emails: { send: sendSpy } }),
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'RESEND_SENDER_UNVERIFIED',
    });
  });

  it('classifies invalid API key, quota exceeded, timeout, and network failures without leaking secrets or falling back', async () => {
    // 1. Invalid API key
    const invalidKeySpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        name: 'invalid_api_key',
        statusCode: 401,
        message: `API key ${BASE_RESEND_CONFIG.apiKey} is invalid`,
      },
      headers: null,
    });
    const smtpFallbackSpy = vi.fn();

    let authErr: unknown;
    try {
      await sendSafeTestEmail(BASE_PARAMS, {
        resendConfig: BASE_RESEND_CONFIG,
        createResendClient: () => ({ emails: { send: invalidKeySpy } }),
        smtpConfig: POPULATED_SMTP_CONFIG,
        createTransport: () => ({ sendMail: smtpFallbackSpy }),
      });
    } catch (err) {
      authErr = err;
    }
    expect(authErr).toBeInstanceOf(AppError);
    expect((authErr as AppError).statusCode).toBe(502);
    expect((authErr as AppError).code).toBe('RESEND_AUTH_FAILED');
    expect((authErr as AppError).message).not.toContain(BASE_RESEND_CONFIG.apiKey);
    // Must never fall back to SMTP or LOCAL_PREVIEW when Resend fails
    expect(smtpFallbackSpy).not.toHaveBeenCalled();

    // 2. Quota / Rate limit
    const quotaSpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        name: 'daily_quota_exceeded',
        statusCode: 429,
        message: 'You have reached your daily email sending quota.',
      },
      headers: null,
    });
    await expect(
      sendViaResend(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          resendConfig: BASE_RESEND_CONFIG,
          createClient: () => ({ emails: { send: quotaSpy } }),
        },
      ),
    ).rejects.toMatchObject({ statusCode: 429, code: 'RESEND_QUOTA_EXCEEDED' });

    // 3. Bounded Timeout
    const hangSpy = vi.fn(() => new Promise<never>(() => {}));
    const start = Date.now();
    await expect(
      sendViaResend(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          resendConfig: { ...BASE_RESEND_CONFIG, timeoutMs: 500 },
          createClient: () => ({ emails: { send: hangSpy } }),
        },
      ),
    ).rejects.toMatchObject({ statusCode: 504, code: 'RESEND_TIMEOUT' });
    expect(Date.now() - start).toBeLessThan(2000);

    // 4. Network rejection
    const netErrSpy = vi.fn().mockRejectedValue(new Error('fetch failed'));
    await expect(
      sendViaResend(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          resendConfig: BASE_RESEND_CONFIG,
          createClient: () => ({ emails: { send: netErrSpy } }),
        },
      ),
    ).rejects.toMatchObject({ statusCode: 502, code: 'RESEND_DELIVERY_FAILED' });

    // 5. Partial Resend config rejects explicitly instead of falling back to preview
    await expect(
      sendSafeTestEmail(BASE_PARAMS, {
        resendConfig: { ...BASE_RESEND_CONFIG, fromEmail: '' },
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'RESEND_CONFIG_INCOMPLETE' });
  });

  it('records accurately labelled LOCAL_PREVIEW only when neither Resend nor SMTP is configured', async () => {
    const res = await sendSafeTestEmail(BASE_PARAMS, {
      resendConfig: { ...BASE_RESEND_CONFIG, apiKey: '', fromEmail: '' },
      smtpConfig: EMPTY_SMTP_CONFIG,
    });

    expect(res.transportMode).toBe('LOCAL_PREVIEW');
    expect(res.deliveryStatus).toBe('LOCAL_PREVIEW');
    expect(res.delivered).toBe(false);
    expect(res.previewed).toBe(true);
    expect(res.summary).toContain('no external email provider configured — no email sent');
  });

  it('redacts RESEND_API_KEY from error logs and blocks reusing processed idempotency keys', async () => {
    const loggerSpy = vi.spyOn(logger, 'error');
    const badKeySpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        name: 'invalid_api_key',
        statusCode: 401,
        message: `Rejected key ${BASE_RESEND_CONFIG.apiKey}`,
      },
      headers: null,
    });

    await expect(
      sendViaResend(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          resendConfig: BASE_RESEND_CONFIG,
          createClient: () => ({ emails: { send: badKeySpy } }),
        },
      ),
    ).rejects.toMatchObject({ code: 'RESEND_AUTH_FAILED' });

    const loggedPayloads = JSON.stringify(loggerSpy.mock.calls);
    expect(loggedPayloads).not.toContain(BASE_RESEND_CONFIG.apiKey);
    expect(loggedPayloads).toContain('[REDACTED_RESEND_KEY]');
    loggerSpy.mockRestore();

    // Verify PostgreSQL rejects duplicate idempotencyKey reuse
    const app = createApp();
    const testEmail = 'resend-idem-test@example.test';
    await prisma.user.deleteMany({ where: { email: testEmail } });
    try {
      const reg = await request(app).post('/api/auth/register').send({
        email: testEmail,
        password: 'TestPassword123!',
        fullName: 'Idempotency Test User',
      });
      expect(reg.status).toBe(201);
      const token = reg.body.token as string;
      await prisma.user.update({
        where: { email: testEmail },
        data: { emailVerifiedAt: new Date() },
      });

      const foundersRes = await request(app)
        .get('/api/founders?limit=1')
        .set('Authorization', `Bearer ${token}`);
      const founderId = foundersRes.body.items[0].id as string;

      const draftRes = await request(app)
        .post('/api/emails/generate')
        .set('Authorization', `Bearer ${token}`)
        .send({ founderId, purpose: 'INTERNSHIP', tone: 'CONCISE_DIRECT', length: 'SHORT' });
      const draftId = draftRes.body.draft.id as string;

      const fixedKey = 'idem-test-key-fixed-12345';
      const firstSend = await request(app)
        .post(`/api/emails/${draftId}/test-send`)
        .set('Authorization', `Bearer ${token}`)
        .send({ idempotencyKey: fixedKey });
      expect(firstSend.status).toBe(200);

      const secondSend = await request(app)
        .post(`/api/emails/${draftId}/test-send`)
        .set('Authorization', `Bearer ${token}`)
        .send({ idempotencyKey: fixedKey });
      expect(secondSend.status).toBe(409);
      expect(secondSend.body.error.code).toBe('DUPLICATE_IDEMPOTENCY_KEY');
    } finally {
      await prisma.user.deleteMany({ where: { email: testEmail } });
    }
  });
});
