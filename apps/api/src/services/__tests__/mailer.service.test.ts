import net from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../middleware/errorHandler.js';
import {
  classifySmtpError,
  enforceSelfOnlyRecipient,
  sendSafeTestEmail,
  type SmtpRuntimeConfig,
} from '../mailer.service.js';

const BASE_SMTP_CONFIG: SmtpRuntimeConfig = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  user: 'sender@example.test',
  pass: 'super-secret-password-never-expose',
  fromName: 'FounderReach Test Send',
  fromEmail: 'sender@example.test',
  connectionTimeoutMs: 600,
  greetingTimeoutMs: 600,
  socketTimeoutMs: 600,
};

const BASE_PARAMS = {
  authenticatedUserEmail: 'candidate@example.test',
  founderKnownEmails: ['founder@startup.in'],
  founderName: 'Founder Name',
  startupName: 'ExampleStartup',
  subject: 'Quick note on backend engineering',
  body: 'Hello, sharing a concise note tailored to your product.',
};

describe('mailer.service safe test-send and SMTP hardening', () => {
  it('enforces self-only recipient and blocks founder or arbitrary overrides', () => {
    expect(
      enforceSelfOnlyRecipient({
        authenticatedUserEmail: 'Candidate@Example.Test',
        founderKnownEmails: ['founder@startup.in'],
      }),
    ).toBe('candidate@example.test');

    expect(() =>
      enforceSelfOnlyRecipient({
        authenticatedUserEmail: 'candidate@example.test',
        requestedRecipient: 'founder@startup.in',
        founderKnownEmails: ['founder@startup.in'],
      }),
    ).toThrow(/disabled/i);

    expect(() =>
      enforceSelfOnlyRecipient({
        authenticatedUserEmail: 'founder@startup.in',
        requestedRecipient: 'founder@startup.in',
        founderKnownEmails: ['founder@startup.in'],
      }),
    ).toThrow(/disabled/i);

    expect(() =>
      enforceSelfOnlyRecipient({
        authenticatedUserEmail: 'candidate@example.test',
        requestedRecipient: 'other@person.dev',
        founderKnownEmails: ['founder@startup.in'],
      }),
    ).toThrow(/blocked/i);
  });

  it('uses LOCAL_PREVIEW cleanly when SMTP is unconfigured and rejects partial SMTP config', async () => {
    const emptyConfig: SmtpRuntimeConfig = {
      ...BASE_SMTP_CONFIG,
      host: '',
      user: '',
      pass: '',
    };

    const previewRes = await sendSafeTestEmail(BASE_PARAMS, { smtpConfig: emptyConfig });
    expect(previewRes.transportMode).toBe('LOCAL_PREVIEW');
    expect(previewRes.delivered).toBe(false);
    expect(previewRes.previewed).toBe(true);
    expect(previewRes.recipientEmail).toBe('candidate@example.test');

    const partialConfig: SmtpRuntimeConfig = {
      ...BASE_SMTP_CONFIG,
      pass: '',
    };
    await expect(
      sendSafeTestEmail(BASE_PARAMS, { smtpConfig: partialConfig }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'SMTP_CONFIG_INCOMPLETE',
    });
  });

  it('classifies ETIMEDOUT / command: CONN without retries or leaking credentials', async () => {
    const closeSpy = vi.fn();
    const sendSpy = vi.fn().mockRejectedValue(
      Object.assign(new Error('Connection timeout'), {
        code: 'ETIMEDOUT',
        command: 'CONN',
      }),
    );

    let caught: unknown;
    try {
      await sendSafeTestEmail(BASE_PARAMS, {
        smtpConfig: BASE_SMTP_CONFIG,
        createTransport: () => ({ sendMail: sendSpy, close: closeSpy }),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).statusCode).toBe(504);
    expect((caught as AppError).code).toBe('SMTP_CONNECTION_TIMEOUT');
    expect((caught as AppError).message).toBe(
      'Unable to connect to the SMTP server. Check your SMTP configuration.',
    );
    expect((caught as AppError).message).not.toContain(BASE_SMTP_CONFIG.pass);
    expect(sendSpy).toHaveBeenCalledTimes(1); // No automatic retries
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('bounds hung SMTP sockets using real Nodemailer connectionTimeout / hard deadline', async () => {
    // Open a local TCP server that accepts connections and sends NO SMTP 220 banner
    const blackholeServer = net.createServer(() => {
      // Intentionally never respond to trigger real greeting/connection timeout
    });
    await new Promise<void>((resolve) => {
      blackholeServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = blackholeServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const start = Date.now();
      let caught: unknown;
      try {
        await sendSafeTestEmail(BASE_PARAMS, {
          smtpConfig: {
            ...BASE_SMTP_CONFIG,
            host: '127.0.0.1',
            port,
            secure: false,
            connectionTimeoutMs: 500,
            greetingTimeoutMs: 500,
            socketTimeoutMs: 500,
          },
        });
      } catch (err) {
        caught = err;
      }
      const elapsed = Date.now() - start;

      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).statusCode).toBe(504);
      expect((caught as AppError).code).toBe('SMTP_CONNECTION_TIMEOUT');
      expect(elapsed).toBeLessThan(4000);
    } finally {
      await new Promise<void>((resolve) => blackholeServer.close(() => resolve()));
    }
  });

  it('classifies invalid credentials, TLS errors, and connection refused accurately without exposing secrets', () => {
    const authErr = classifySmtpError(
      Object.assign(new Error(`535-5.7.8 Username and Password not accepted (${BASE_SMTP_CONFIG.pass})`), {
        code: 'EAUTH',
        responseCode: 535,
      }),
      BASE_SMTP_CONFIG,
    );
    expect(authErr.statusCode).toBe(502);
    expect(authErr.code).toBe('SMTP_AUTH_FAILED');
    expect(authErr.message).not.toContain(BASE_SMTP_CONFIG.pass);

    const tlsErr = classifySmtpError(
      Object.assign(new Error('wrong version number'), {
        code: 'EPROTO',
        command: 'STARTTLS',
      }),
      BASE_SMTP_CONFIG,
    );
    expect(tlsErr.statusCode).toBe(502);
    expect(tlsErr.code).toBe('SMTP_TLS_ERROR');

    // Nodemailer emits code: 'ETLS' even with command: 'CONN' during implicit TLS upgrade failure
    const etlsErr = classifySmtpError(
      Object.assign(new Error('Error initiating TLS'), {
        code: 'ETLS',
        command: 'CONN',
      }),
      BASE_SMTP_CONFIG,
    );
    expect(etlsErr.statusCode).toBe(502);
    expect(etlsErr.code).toBe('SMTP_TLS_ERROR');

    const noAuthErr = classifySmtpError(
      Object.assign(new Error('Authentication info was not provided'), {
        code: 'NoAuth',
      }),
      BASE_SMTP_CONFIG,
    );
    expect(noAuthErr.statusCode).toBe(502);
    expect(noAuthErr.code).toBe('SMTP_AUTH_FAILED');

    const dnsErr = classifySmtpError(
      Object.assign(new Error('getaddrinfo ENOTFOUND'), {
        code: 'EDNS',
        command: 'CONN',
      }),
      BASE_SMTP_CONFIG,
    );
    expect(dnsErr.statusCode).toBe(502);
    expect(dnsErr.code).toBe('SMTP_CONNECTION_FAILED');

    const refusedErr = classifySmtpError(
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:587'), {
        code: 'ECONNREFUSED',
        command: 'CONN',
      }),
      BASE_SMTP_CONFIG,
    );
    expect(refusedErr.statusCode).toBe(502);
    expect(refusedErr.code).toBe('SMTP_CONNECTION_FAILED');
  });

  it('delivers via SMTP strictly to user own testEmail when transport succeeds', async () => {
    const closeSpy = vi.fn();
    const sendSpy = vi.fn().mockResolvedValue({ messageId: '<msg-ok@example.test>' });

    const res = await sendSafeTestEmail(BASE_PARAMS, {
      smtpConfig: BASE_SMTP_CONFIG,
      createTransport: () => ({ sendMail: sendSpy, close: closeSpy }),
    });

    expect(res).toMatchObject({
      recipientEmail: 'candidate@example.test',
      transportMode: 'SMTP',
      delivered: true,
      previewed: false,
      messageId: '<msg-ok@example.test>',
    });
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'candidate@example.test',
      }),
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
