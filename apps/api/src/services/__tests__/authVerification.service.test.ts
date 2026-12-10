import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { prisma } from '../../config/prisma.js';
import {
  hashVerificationToken,
  resolveAppBaseUrl,
  sendVerificationEmail,
  verifyEmailByToken,
} from '../auth.service.js';
import { seedStartupDatabase } from '../seed.service.js';

const USER_A_EMAIL = 'verify-flow-a@example.test';
const USER_B_EMAIL = 'verify-flow-b@example.test';
const FOUNDER_EMAIL = 'pranay@signoz.io';

describe('Account email ownership verification flow & test-send protection', () => {
  const app = createApp();
  let tokenA = '';
  let userAId = '';
  let tokenB = '';
  let userBId = '';
  let draftAId = '';
  let founderId = '';

  beforeAll(async () => {
    await prisma.$connect();
    await seedStartupDatabase(prisma);

    await prisma.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL, FOUNDER_EMAIL] } },
    });

    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Verification User A',
      email: USER_A_EMAIL,
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    expect(regA.body.user.emailVerified).toBe(false);
    expect(regA.body.user.emailVerifiedAt).toBeNull();
    tokenA = regA.body.token as string;
    userAId = regA.body.user.id as string;

    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Verification User B',
      email: USER_B_EMAIL,
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    expect(regB.body.user.emailVerified).toBe(false);
    tokenB = regB.body.token as string;
    userBId = regB.body.user.id as string;

    const signozFounder = await prisma.founder.findFirstOrThrow({
      where: { startup: { slug: 'signoz' }, firstName: 'Pranay' },
      include: { contacts: { where: { isPrimary: true } } },
    });
    founderId = signozFounder.id;

    const draftRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        founderId,
        purpose: 'INTERNSHIP',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });
    expect(draftRes.status).toBe(201);
    draftAId = draftRes.body.draft.id as string;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL, FOUNDER_EMAIL] } },
    });
    await prisma.$disconnect();
  });

  it('rejects unverified test sends, stores only SHA-256 hash on send-verification, sends strictly via Resend when configured, and never leaks raw token', async () => {
    const blockedRes = await request(app)
      .post(`/api/emails/${draftAId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    // HTTP endpoint never returns raw token in JSON response
    const httpSendRes = await request(app)
      .post('/api/auth/send-verification')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(httpSendRes.status).toBe(200);
    expect(httpSendRes.body.sent).toBe(true);
    expect(httpSendRes.body.email).toBe(USER_A_EMAIL);
    expect(httpSendRes.body.rawToken).toBeUndefined();
    expect(httpSendRes.body.token).toBeUndefined();
    expect(httpSendRes.body.verificationUrl).toBeUndefined();

    // Service call sends verification link strictly to authenticated user email via Resend when configured
    let sentPayload: { to?: string[]; subject?: string; text?: string } | undefined;
    const resendSendSpy = vi.fn().mockImplementation(async (payload) => {
      sentPayload = payload;
      return { data: { id: 're_verify_12345' }, error: null, headers: null };
    });

    const serviceRes = await sendVerificationEmail(userAId, {
      appBaseUrl: 'https://founderreach.vercel.app',
      resendOptions: {
        resendConfig: {
          apiKey: 're_test_key_only_for_mock_1234',
          fromEmail: 'verify@founderreach.test',
          fromName: 'FounderReach',
          timeoutMs: 3000,
        },
        createClient: () => ({ emails: { send: resendSendSpy } }),
      },
    });

    expect(resendSendSpy).toHaveBeenCalledTimes(1);
    expect(serviceRes.transportMode).toBe('RESEND');
    expect(serviceRes.messageId).toBe('re_verify_12345');
    expect(sentPayload?.to).toEqual([USER_A_EMAIL]);
    const match = sentPayload?.text?.match(/https:\/\/founderreach\.vercel\.app\/verify-email\?token=([a-f0-9]+)/);
    expect(match?.[1]).toBeTruthy();
    const capturedRawToken = match![1]!;

    // DB stores only SHA-256 hash + ~30-minute expiry, never the raw token
    const dbUser = await prisma.user.findUniqueOrThrow({
      where: { id: userAId },
      select: { emailVerifiedAt: true, emailVerifyTokenHash: true, emailVerifyExpiresAt: true },
    });
    expect(dbUser.emailVerifiedAt).toBeNull();
    expect(dbUser.emailVerifyTokenHash).toBe(hashVerificationToken(capturedRawToken));
    expect(dbUser.emailVerifyTokenHash).not.toBe(capturedRawToken);
    expect(dbUser.emailVerifyExpiresAt).not.toBeNull();
    const ttlMinutes = (dbUser.emailVerifyExpiresAt!.getTime() - Date.now()) / 60000;
    expect(ttlMinutes).toBeGreaterThan(25);
    expect(ttlMinutes).toBeLessThanOrEqual(30.5);

    // Verify invalid token rejection first without disturbing valid token
    const invalidRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: '00000000000000000000000000000000' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');

    // Consume valid token -> verifies user, clears token hash & expiry
    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: capturedRawToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user.email).toBe(USER_A_EMAIL);
    expect(verifyRes.body.user.emailVerified).toBe(true);
    expect(verifyRes.body.user.emailVerifiedAt).not.toBeNull();

    const dbVerifiedUser = await prisma.user.findUniqueOrThrow({
      where: { id: userAId },
      select: { emailVerifiedAt: true, emailVerifyTokenHash: true, emailVerifyExpiresAt: true },
    });
    expect(dbVerifiedUser.emailVerifiedAt).not.toBeNull();
    expect(dbVerifiedUser.emailVerifyTokenHash).toBeNull();
    expect(dbVerifiedUser.emailVerifyExpiresAt).toBeNull();

    // Token reuse is rejected cleanly
    const reuseRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: capturedRawToken });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');

    // Now verified user A can run safe self-only test send, strictly to USER_A_EMAIL
    const selfSendRes = await request(app)
      .post(`/api/emails/${draftAId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(selfSendRes.status).toBe(200);
    expect(selfSendRes.body.testSend.recipientEmail).toBe(USER_A_EMAIL);
  });

  it('rejects expired verification tokens and clears stale hashes while preserving user isolation', async () => {
    let previewToken = '';
    await sendVerificationEmail(userBId, {
      onPreviewToken: ({ rawToken }) => {
        previewToken = rawToken;
      },
    });
    expect(previewToken.length).toBeGreaterThanOrEqual(32);

    // Expire User B's token manually in DB
    await prisma.user.update({
      where: { id: userBId },
      data: { emailVerifyExpiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: previewToken });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe('VERIFICATION_TOKEN_EXPIRED');

    const dbUserB = await prisma.user.findUniqueOrThrow({
      where: { id: userBId },
      select: { emailVerifiedAt: true, emailVerifyTokenHash: true, emailVerifyExpiresAt: true },
    });
    expect(dbUserB.emailVerifiedAt).toBeNull();
    expect(dbUserB.emailVerifyTokenHash).toBeNull();
    expect(dbUserB.emailVerifyExpiresAt).toBeNull();

    // Re-issue and verify User B cleanly, confirming User B test sends still route strictly to User B
    let freshTokenB = '';
    await sendVerificationEmail(userBId, {
      onPreviewToken: ({ rawToken }) => {
        freshTokenB = rawToken;
      },
    });
    const verifiedUserB = await verifyEmailByToken(freshTokenB);
    expect(verifiedUserB.emailVerified).toBe(true);

    const draftBRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        founderId,
        purpose: 'GENERAL_INTRO',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });
    const draftBId = draftBRes.body.draft.id as string;

    const sendBRes = await request(app)
      .post(`/api/emails/${draftBId}/test-send`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    expect(sendBRes.status).toBe(200);
    expect(sendBRes.body.testSend.recipientEmail).toBe(USER_B_EMAIL);
  });

  it('explicitly blocks known founder contact emails even when matching the authenticated & verified account email', async () => {
    const regFounderAccount = await request(app).post('/api/auth/register').send({
      fullName: 'Founder Email Collision Test',
      email: FOUNDER_EMAIL,
      password: 'Password123!',
    });
    expect(regFounderAccount.status).toBe(201);
    const founderAccountToken = regFounderAccount.body.token as string;
    const founderAccountId = regFounderAccount.body.user.id as string;

    // Even sending verification to a known founder email is blocked
    const verifyReq = await request(app)
      .post('/api/auth/send-verification')
      .set('Authorization', `Bearer ${founderAccountToken}`)
      .send({});
    expect(verifyReq.status).toBe(403);
    expect(verifyReq.body.error.code).toBe('FOUNDER_RECIPIENT_BLOCKED');

    // Even if emailVerifiedAt were manually set in DB, test-send STILL blocks founder addresses unconditionally
    await prisma.user.update({
      where: { id: founderAccountId },
      data: { emailVerifiedAt: new Date() },
    });

    const otherFounder = await prisma.founder.findFirstOrThrow({
      where: { id: { not: founderId } },
    });

    const draftRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${founderAccountToken}`)
      .send({
        founderId: otherFounder.id,
        purpose: 'GENERAL_INTRO',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });
    expect(draftRes.status).toBe(201);

    const blockedTestSend = await request(app)
      .post(`/api/emails/${draftRes.body.draft.id}/test-send`)
      .set('Authorization', `Bearer ${founderAccountToken}`)
      .send({});
    expect(blockedTestSend.status).toBe(403);
    expect(blockedTestSend.body.error.code).toBe('FOUNDER_RECIPIENT_BLOCKED');
  });

  it('resolves verification link base URL from APP_BASE_URL, allowlisted CORS origin, or HTTPS origin in production without trusting unallowlisted origins', () => {
    expect(
      resolveAppBaseUrl({
        appBaseUrlEnv: 'https://founderreach.vercel.app/',
        corsOriginEnv: 'http://localhost:5173',
        requestOrigin: 'https://evil.example.com',
        nodeEnv: 'production',
      }),
    ).toBe('https://founderreach.vercel.app');

    expect(
      resolveAppBaseUrl({
        appBaseUrlEnv: '',
        corsOriginEnv: 'http://localhost:5173,https://founder-reach.vercel.app',
        requestOrigin: 'https://evil.example.com',
        nodeEnv: 'production',
      }),
    ).toBe('https://founder-reach.vercel.app');

    expect(
      resolveAppBaseUrl({
        appBaseUrlEnv: '',
        corsOriginEnv: 'http://localhost:5173,https://founder-reach.vercel.app',
        requestOrigin: 'https://founder-reach.vercel.app',
        nodeEnv: 'production',
      }),
    ).toBe('https://founder-reach.vercel.app');
  });

  it('sends account verification emails via Brevo without Resend and cleans up pending token on provider error', async () => {
    const brevoUserEmail = 'verify-brevo@example.test';
    await prisma.user.deleteMany({ where: { email: brevoUserEmail } });

    try {
      const reg = await request(app).post('/api/auth/register').send({
        fullName: 'Brevo Verification User',
        email: brevoUserEmail,
        password: 'Password123!',
      });
      expect(reg.status).toBe(201);
      const userId = reg.body.user.id as string;

      const failingFetch = vi.fn(async () => {
        return new Response(
          JSON.stringify({ code: 'unauthorized', message: 'Invalid Brevo key' }),
          { status: 401 },
        );
      });

      await expect(
        sendVerificationEmail(userId, {
          appBaseUrl: 'https://founderreach.vercel.app',
          brevoOptions: {
            brevoConfig: {
              apiKey: 'xkeysib-invalid-key-123456',
              fromEmail: 'akuthotapranaykumar@gmail.com',
              fromName: 'FounderReach Test Send',
              timeoutMs: 2000,
            },
            fetchFn: failingFetch,
          },
        }),
      ).rejects.toMatchObject({ statusCode: 502, code: 'BREVO_AUTH_FAILED' });

      const afterFailUser = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { emailVerifyTokenHash: true, emailVerifyExpiresAt: true, emailVerifiedAt: true },
      });
      expect(afterFailUser.emailVerifyTokenHash).toBeNull();
      expect(afterFailUser.emailVerifyExpiresAt).toBeNull();
      expect(afterFailUser.emailVerifiedAt).toBeNull();

      let sentPayload: {
        sender?: { email: string; name: string };
        to?: Array<{ email: string }>;
        textContent?: string;
      } = {};
      const okFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        sentPayload = JSON.parse(String(init?.body)) as typeof sentPayload;
        return new Response(JSON.stringify({ messageId: '<brevo-verify-msg-1>' }), { status: 201 });
      });

      const sendRes = await sendVerificationEmail(userId, {
        appBaseUrl: 'https://founderreach.vercel.app',
        brevoOptions: {
          brevoConfig: {
            apiKey: 'xkeysib-valid-mock-key-123456',
            fromEmail: 'akuthotapranaykumar@gmail.com',
            fromName: 'FounderReach Test Send',
            timeoutMs: 2000,
          },
          fetchFn: okFetch,
        },
      });

      expect(okFetch).toHaveBeenCalledTimes(1);
      expect(sendRes.transportMode).toBe('BREVO');
      expect(sendRes.messageId).toBe('<brevo-verify-msg-1>');
      expect(sentPayload.sender?.email).toBe('akuthotapranaykumar@gmail.com');
      expect(sentPayload.to).toEqual([{ email: brevoUserEmail }]);

      const match = sentPayload.textContent?.match(
        /https:\/\/founderreach\.vercel\.app\/verify-email\?token=([a-f0-9]+)/,
      );
      expect(match?.[1]).toBeTruthy();

      const verified = await verifyEmailByToken(match![1]!);
      expect(verified.email).toBe(brevoUserEmail);
      expect(verified.emailVerified).toBe(true);
    } finally {
      await prisma.user.deleteMany({ where: { email: brevoUserEmail } });
    }
  });
});
