import { describe, expect, it, vi } from 'vitest';
import { logger } from '../../config/logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  getActiveEmailProvider,
  sendSafeTestEmail,
  type SmtpRuntimeConfig,
} from '../mailer.service.js';
import {
  sendViaBrevo,
  validateBrevoSenderAddress,
  type BrevoFetchLike,
  type BrevoRuntimeConfig,
} from '../brevo.service.js';
import type { ResendRuntimeConfig } from '../resend.service.js';

const BASE_BREVO_CONFIG: BrevoRuntimeConfig = {
  apiKey: 'xkeysib-test-secret-key-never-expose-123456',
  fromEmail: 'akuthotapranaykumar@gmail.com',
  fromName: 'FounderReach Test Send',
  timeoutMs: 600,
};

const EMPTY_BREVO_CONFIG: BrevoRuntimeConfig = {
  ...BASE_BREVO_CONFIG,
  apiKey: '',
  fromEmail: '',
};

const POPULATED_RESEND_CONFIG: ResendRuntimeConfig = {
  apiKey: 're_test_secret_fallback_12345',
  fromEmail: 'outreach@verified-domain.test',
  fromName: 'FounderReach Test Send',
  timeoutMs: 600,
};

const EMPTY_RESEND_CONFIG: ResendRuntimeConfig = {
  ...POPULATED_RESEND_CONFIG,
  apiKey: '',
  fromEmail: '',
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

const BASE_PARAMS = {
  authenticatedUserEmail: 'candidate@gmail.com',
  founderKnownEmails: ['founder@startup.in'],
  founderName: 'Founder Name',
  startupName: 'ExampleStartup',
  subject: 'Quick note on backend engineering',
  body: 'Hello, sharing a concise note tailored to your product.',
  idempotencyKey: 'brevo-idem-key-1',
};

describe('brevo.service & primary Brevo transactional HTTP API integration', () => {
  it('selects BREVO before Resend/SMTP without requiring a verified Resend domain', () => {
    expect(
      getActiveEmailProvider({
        brevoConfig: BASE_BREVO_CONFIG,
        resendConfig: EMPTY_RESEND_CONFIG,
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).toBe('BREVO');

    expect(
      getActiveEmailProvider({
        brevoConfig: BASE_BREVO_CONFIG,
        resendConfig: POPULATED_RESEND_CONFIG,
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).toBe('BREVO');

    expect(
      getActiveEmailProvider({
        brevoConfig: EMPTY_BREVO_CONFIG,
        resendConfig: POPULATED_RESEND_CONFIG,
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).toBe('RESEND');

    expect(validateBrevoSenderAddress('akuthotapranaykumar@gmail.com')).toBe(
      'akuthotapranaykumar@gmail.com',
    );
  });

  it('delivers via Brevo transactional HTTP API with verified Gmail sender, api-key header, and provider acceptance semantics', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const fetchMock: BrevoFetchLike = vi.fn(async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({ messageId: '<20261210164500.12345@smtp-relay.mailin.fr>' }),
        {
          status: 201,
          headers: { 'content-type': 'application/json' },
        },
      );
    });

    const resendClientSpy = vi.fn();

    const res = await sendSafeTestEmail(BASE_PARAMS, {
      brevoConfig: BASE_BREVO_CONFIG,
      brevoFetchFn: fetchMock,
      resendConfig: {
        ...POPULATED_RESEND_CONFIG,
        fromEmail: 'blocked-webmail@gmail.com',
      },
      createResendClient: resendClientSpy,
      smtpConfig: EMPTY_SMTP_CONFIG,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(resendClientSpy).not.toHaveBeenCalled();
    expect(capturedUrl).toBe('https://api.brevo.com/v3/smtp/email');
    expect(capturedInit?.method).toBe('POST');

    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers['api-key']).toBe(BASE_BREVO_CONFIG.apiKey);
    expect(headers['content-type']).toBe('application/json');

    const parsedPayload = JSON.parse(String(capturedInit?.body)) as {
      sender: { name: string; email: string };
      to: Array<{ email: string }>;
      subject: string;
      textContent: string;
      headers?: Record<string, string>;
    };
    expect(parsedPayload.sender).toEqual({
      name: 'FounderReach Test Send',
      email: 'akuthotapranaykumar@gmail.com',
    });
    expect(parsedPayload.to).toEqual([{ email: 'candidate@gmail.com' }]);
    expect(parsedPayload.headers?.['X-Idempotency-Key']).toBe('brevo-idem-key-1');

    expect(res.transportMode).toBe('BREVO');
    expect(res.deliveryStatus).toBe('ACCEPTED_BY_PROVIDER');
    expect(res.delivered).toBe(true);
    expect(res.previewed).toBe(false);
    expect(res.recipientEmail).toBe('candidate@gmail.com');
    expect(res.messageId).toBe('<20261210164500.12345@smtp-relay.mailin.fr>');
    expect(res.summary).toContain('Provider acceptance does not confirm final inbox delivery');
  });

  it('enforces self-only recipient and founder-address blocking before calling Brevo API', async () => {
    const fetchSpy = vi.fn();

    await expect(
      sendSafeTestEmail(
        {
          ...BASE_PARAMS,
          requestedRecipient: 'founder@startup.in',
        },
        {
          brevoConfig: BASE_BREVO_CONFIG,
          brevoFetchFn: fetchSpy,
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'FOUNDER_RECIPIENT_BLOCKED',
    });

    await expect(
      sendSafeTestEmail(
        {
          ...BASE_PARAMS,
          authenticatedUserEmail: 'founder@startup.in',
        },
        {
          brevoConfig: BASE_BREVO_CONFIG,
          brevoFetchFn: fetchSpy,
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'FOUNDER_RECIPIENT_BLOCKED',
    });

    await expect(
      sendSafeTestEmail(
        {
          ...BASE_PARAMS,
          requestedRecipient: 'someone-else@gmail.com',
        },
        {
          brevoConfig: BASE_BREVO_CONFIG,
          brevoFetchFn: fetchSpy,
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'RECIPIENT_BLOCKED_BY_SAFE_MODE',
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('classifies Brevo auth, permission, sender, quota, timeout, and network errors cleanly without fallback or key leakage', async () => {
    const loggerSpy = vi.spyOn(logger, 'error');
    const resendFallbackSpy = vi.fn();

    // 1. Invalid API key (401) + verify secret redaction & zero fallback
    const unauthorizedFetch: BrevoFetchLike = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 'unauthorized',
          message: `Key not found: ${BASE_BREVO_CONFIG.apiKey}`,
        }),
        { status: 401 },
      );
    });

    let authErr: unknown;
    try {
      await sendSafeTestEmail(BASE_PARAMS, {
        brevoConfig: BASE_BREVO_CONFIG,
        brevoFetchFn: unauthorizedFetch,
        resendConfig: POPULATED_RESEND_CONFIG,
        createResendClient: resendFallbackSpy,
        smtpConfig: EMPTY_SMTP_CONFIG,
      });
    } catch (err) {
      authErr = err;
    }

    expect(authErr).toBeInstanceOf(AppError);
    expect((authErr as AppError).statusCode).toBe(502);
    expect((authErr as AppError).code).toBe('BREVO_AUTH_FAILED');
    expect((authErr as AppError).message).not.toContain(BASE_BREVO_CONFIG.apiKey);
    expect(resendFallbackSpy).not.toHaveBeenCalled();

    const loggedPayloads = JSON.stringify(loggerSpy.mock.calls);
    expect(loggedPayloads).not.toContain(BASE_BREVO_CONFIG.apiKey);
    expect(loggedPayloads).toContain('[REDACTED_BREVO_KEY]');
    loggerSpy.mockRestore();

    // 2. Restricted API key missing transactional permission (403)
    const permissionFetch: BrevoFetchLike = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 'permission_denied',
          message: 'Transactional permission is not enabled for this key',
        }),
        { status: 403 },
      );
    });
    await expect(
      sendViaBrevo(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        { brevoConfig: BASE_BREVO_CONFIG, fetchFn: permissionFetch },
      ),
    ).rejects.toMatchObject({ statusCode: 502, code: 'BREVO_PERMISSION_DENIED' });

    // 3. Sender rejected / not verified in Brevo (400)
    const senderFetch: BrevoFetchLike = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 'invalid_parameter',
          message: 'sender is not valid or not verified',
        }),
        { status: 400 },
      );
    });
    await expect(
      sendViaBrevo(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        { brevoConfig: BASE_BREVO_CONFIG, fetchFn: senderFetch },
      ),
    ).rejects.toMatchObject({ statusCode: 422, code: 'BREVO_SENDER_INVALID' });

    // 4. Quota / rate limit exceeded (429)
    const quotaFetch: BrevoFetchLike = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 'not_enough_credits',
          message: 'Daily sending quota exceeded',
        }),
        { status: 429 },
      );
    });
    await expect(
      sendViaBrevo(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        { brevoConfig: BASE_BREVO_CONFIG, fetchFn: quotaFetch },
      ),
    ).rejects.toMatchObject({ statusCode: 429, code: 'BREVO_QUOTA_EXCEEDED' });

    // 5. Request timeout (AbortController signal)
    const hangingFetch: BrevoFetchLike = vi.fn(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
          });
        }),
    );
    await expect(
      sendViaBrevo(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        {
          brevoConfig: { ...BASE_BREVO_CONFIG, timeoutMs: 50 },
          fetchFn: hangingFetch,
        },
      ),
    ).rejects.toMatchObject({ statusCode: 504, code: 'BREVO_TIMEOUT' });

    // 6. Network failure
    const networkFetch: BrevoFetchLike = vi.fn(async () => {
      throw new Error('fetch failed');
    });
    await expect(
      sendViaBrevo(
        { to: 'candidate@gmail.com', subject: 'Hi', text: 'Body' },
        { brevoConfig: BASE_BREVO_CONFIG, fetchFn: networkFetch },
      ),
    ).rejects.toMatchObject({ statusCode: 502, code: 'BREVO_DELIVERY_FAILED' });

    // 7. Partial Brevo config fails explicitly instead of falling back
    await expect(
      sendSafeTestEmail(BASE_PARAMS, {
        brevoConfig: { ...BASE_BREVO_CONFIG, fromEmail: '' },
        resendConfig: EMPTY_RESEND_CONFIG,
        smtpConfig: EMPTY_SMTP_CONFIG,
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'BREVO_CONFIG_INCOMPLETE' });
  });
});
