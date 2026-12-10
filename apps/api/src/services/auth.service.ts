import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type {
  AuthUser,
  LoginInput,
  RegisterInput,
  SendVerificationResponse,
} from '@founderreach/shared';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  hasPartialBrevoConfig,
  isBrevoConfigured,
  sendViaBrevo,
  type SendViaBrevoOptions,
} from './brevo.service.js';
import {
  hasPartialResendConfig,
  isResendConfigured,
  sendViaResend,
  type SendViaResendOptions,
} from './resend.service.js';

const BCRYPT_ROUNDS = 10;
const VERIFICATION_TOKEN_TTL_MS = 30 * 60 * 1000;

export function hashVerificationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function resolveAppBaseUrl(params?: {
  requestOrigin?: string;
  appBaseUrlEnv?: string;
  corsOriginEnv?: string;
  nodeEnv?: string;
}): string {
  const explicit = (params?.appBaseUrlEnv ?? env.APP_BASE_URL).trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }

  const allowedOrigins = (params?.corsOriginEnv ?? env.CORS_ORIGIN)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const reqOrigin = params?.requestOrigin?.trim().replace(/\/+$/, '');
  if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
    return reqOrigin;
  }

  const activeNodeEnv = params?.nodeEnv ?? env.NODE_ENV;
  if (activeNodeEnv === 'production') {
    const deployedOrigin = allowedOrigins.find(
      (origin) =>
        origin.startsWith('https://') &&
        !origin.includes('localhost') &&
        !origin.includes('127.0.0.1'),
    );
    if (deployedOrigin) {
      return deployedOrigin;
    }
  }

  return allowedOrigins[0] || 'http://localhost:5173';
}

function toAuthUser(user: {
  id: string;
  email: string;
  fullName: string;
  testEmail: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    testEmail: user.testEmail,
    emailVerified: Boolean(user.emailVerifiedAt),
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

function signToken(userId: string, email: string): string {
  const options: SignOptions = {
    subject: userId,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ email }, env.JWT_SECRET, options);
}

export async function registerUser(input: RegisterInput): Promise<{ token: string; user: AuthUser }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        fullName: input.fullName,
        testEmail: input.email,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        testEmail: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });

    await tx.candidateProfile.create({
      data: {
        userId: user.id,
        completenessScore: 10,
      },
    });

    await tx.outreachCampaign.create({
      data: {
        userId: user.id,
        name: 'Primary Founder Outreach',
        description: 'Default outreach pipeline for Indian startup founders',
        isDefault: true,
      },
    });

    return user;
  });

  logger.info('User registered', { userId: created.id });
  const token = signToken(created.id, created.email);
  return { token, user: toAuthUser(created) };
}

export async function loginUser(input: LoginInput): Promise<{ token: string; user: AuthUser }> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      fullName: true,
      testEmail: true,
      emailVerifiedAt: true,
      passwordHash: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  logger.info('User logged in', { userId: user.id });
  const token = signToken(user.id, user.email);
  return { token, user: toAuthUser(user) };
}

export async function getCurrentUser(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      testEmail: true,
      emailVerifiedAt: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return toAuthUser(user);
}

export interface SendVerificationOptions {
  brevoOptions?: SendViaBrevoOptions;
  resendOptions?: SendViaResendOptions;
  appBaseUrl?: string;
  requestOrigin?: string;
  onPreviewToken?: (payload: { rawToken: string; verificationUrl: string }) => void;
}

export async function sendVerificationEmail(
  userId: string,
  options: SendVerificationOptions = {},
): Promise<SendVerificationResponse> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      emailVerifiedAt: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (user.emailVerifiedAt) {
    return {
      sent: false,
      alreadyVerified: true,
      transportMode: 'NONE',
      email: user.email,
      expiresAt: null,
      summary: 'Your account email is already verified.',
    };
  }

  const matchingFounderContact = await prisma.founderContact.findFirst({
    where: {
      email: {
        equals: user.email,
        mode: 'insensitive',
      },
    },
    select: { id: true },
  });

  if (matchingFounderContact) {
    throw new AppError(
      'Sending emails to real founders is strictly disabled during this assignment. Accounts matching known founder contact addresses cannot receive verification or test emails.',
      403,
      'FOUNDER_RECIPIENT_BLOCKED',
    );
  }

  const brevoConfig = options.brevoOptions?.brevoConfig;
  if (hasPartialBrevoConfig(brevoConfig)) {
    throw new AppError(
      'Brevo email delivery is partially configured. Set both BREVO_API_KEY and BREVO_FROM_EMAIL before sending verification emails.',
      503,
      'BREVO_CONFIG_INCOMPLETE',
    );
  }

  const brevoConfigured = isBrevoConfigured(brevoConfig);
  const resendConfig = options.resendOptions?.resendConfig;
  if (!brevoConfigured && hasPartialResendConfig(resendConfig)) {
    throw new AppError(
      'Resend email delivery is partially configured. Set both RESEND_API_KEY and RESEND_FROM_EMAIL before sending verification emails.',
      503,
      'RESEND_CONFIG_INCOMPLETE',
    );
  }

  const resendConfigured = !brevoConfigured && isResendConfigured(resendConfig);
  if (!brevoConfigured && !resendConfigured && env.NODE_ENV === 'production') {
    throw new AppError(
      'An external transactional email provider must be configured in production to send account verification links. Configure BREVO_API_KEY and BREVO_FROM_EMAIL (or optional RESEND_API_KEY and RESEND_FROM_EMAIL).',
      503,
      'EMAIL_PROVIDER_NOT_CONFIGURED',
    );
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifyTokenHash: tokenHash,
      emailVerifyExpiresAt: expiresAt,
    },
  });

  const baseUrl = (
    options.appBaseUrl ?? resolveAppBaseUrl({ requestOrigin: options.requestOrigin })
  ).replace(/\/+$/, '');
  const verificationUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;

  if (brevoConfigured || resendConfigured) {
    const subject = 'Verify your FounderReach account email';
    const text = [
      `Hi ${user.fullName},`,
      '',
      'Please verify ownership of this email address before sending FounderReach test emails to yourself.',
      '',
      `Verification link (expires in 30 minutes):`,
      verificationUrl,
      '',
      `This link unlocks safe self-only test emails strictly for ${user.email}.`,
      'If you did not request this verification email, you can safely ignore it.',
    ].join('\n');

    try {
      if (brevoConfigured) {
        const result = await sendViaBrevo(
          {
            to: user.email,
            subject,
            text,
            idempotencyKey: `verify-${user.id}-${tokenHash.slice(0, 16)}`,
          },
          options.brevoOptions,
        );

        logger.info('Account verification email accepted by Brevo', {
          userId: user.id,
          email: user.email,
          messageId: result.messageId,
        });

        return {
          sent: true,
          alreadyVerified: false,
          transportMode: 'BREVO',
          email: user.email,
          expiresAt: expiresAt.toISOString(),
          messageId: result.messageId,
          deliveryStatus: result.deliveryStatus,
          summary: `Verification link sent via Brevo to ${user.email} (provider message ID ${result.messageId}). Click the link within 30 minutes to verify your account.`,
        };
      }

      const result = await sendViaResend(
        {
          to: user.email,
          subject,
          text,
          idempotencyKey: `verify-${user.id}-${tokenHash.slice(0, 16)}`,
        },
        options.resendOptions,
      );

      logger.info('Account verification email accepted by Resend', {
        userId: user.id,
        email: user.email,
        messageId: result.messageId,
      });

      return {
        sent: true,
        alreadyVerified: false,
        transportMode: 'RESEND',
        email: user.email,
        expiresAt: expiresAt.toISOString(),
        messageId: result.messageId,
        deliveryStatus: result.deliveryStatus,
        summary: `Verification link sent via Resend to ${user.email} (provider message ID ${result.messageId}). Click the link within 30 minutes to verify your account.`,
      };
    } catch (err) {
      await prisma.user
        .update({
          where: { id: user.id },
          data: { emailVerifyTokenHash: null, emailVerifyExpiresAt: null },
        })
        .catch(() => {});
      throw err;
    }
  }

  options.onPreviewToken?.({ rawToken, verificationUrl });
  logger.info('Account verification token generated in local preview mode (Resend not configured)', {
    userId: user.id,
    email: user.email,
    expiresAt: expiresAt.toISOString(),
  });
  if (env.NODE_ENV === 'development') {
    logger.info(`[LOCAL DEV ONLY] Verify email URL for ${user.email}: ${verificationUrl}`);
  }

  return {
    sent: true,
    alreadyVerified: false,
    transportMode: 'LOCAL_PREVIEW',
    email: user.email,
    expiresAt: expiresAt.toISOString(),
    messageId: null,
    deliveryStatus: 'LOCAL_PREVIEW_ONLY',
    summary: `Verification token generated for ${user.email} in local preview mode (no Resend API configured in ${env.NODE_ENV}). Check server logs in local development or configure RESEND_API_KEY and RESEND_FROM_EMAIL to deliver the link by email.`,
  };
}

export async function verifyEmailByToken(rawToken: string): Promise<AuthUser> {
  const cleanToken = rawToken.trim();
  if (cleanToken.length < 16) {
    throw new AppError(
      'Invalid or malformed verification link. Request a new verification email.',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }

  const tokenHash = hashVerificationToken(cleanToken);
  const candidate = await prisma.user.findFirst({
    where: { emailVerifyTokenHash: tokenHash },
    select: {
      id: true,
      emailVerifyExpiresAt: true,
    },
  });

  if (!candidate) {
    throw new AppError(
      'This verification link is invalid or has already been used.',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }

  const now = new Date();
  if (!candidate.emailVerifyExpiresAt || candidate.emailVerifyExpiresAt.getTime() <= now.getTime()) {
    await prisma.user.update({
      where: { id: candidate.id },
      data: {
        emailVerifyTokenHash: null,
        emailVerifyExpiresAt: null,
      },
    });
    throw new AppError(
      'This verification link has expired. Please request a new verification email.',
      400,
      'VERIFICATION_TOKEN_EXPIRED',
    );
  }

  const updated = await prisma.user.updateMany({
    where: {
      id: candidate.id,
      emailVerifyTokenHash: tokenHash,
      emailVerifyExpiresAt: { gt: now },
    },
    data: {
      emailVerifiedAt: now,
      emailVerifyTokenHash: null,
      emailVerifyExpiresAt: null,
    },
  });

  if (updated.count !== 1) {
    throw new AppError(
      'This verification link is invalid or has already been used.',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }

  const verifiedUser = await prisma.user.findUnique({
    where: { id: candidate.id },
    select: {
      id: true,
      email: true,
      fullName: true,
      testEmail: true,
      emailVerifiedAt: true,
      createdAt: true,
    },
  });

  if (!verifiedUser) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  logger.info('Account email verified', { userId: verifiedUser.id });
  return toAuthUser(verifiedUser);
}

