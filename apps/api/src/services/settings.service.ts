import type { SettingsDTO, UpdateSettingsInput } from '@founderreach/shared';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getBrevoRuntimeConfig, isBrevoConfigured } from './brevo.service.js';
import { getActiveEmailProvider, isSmtpConfigured } from './mailer.service.js';
import { getResendRuntimeConfig, isResendConfigured } from './resend.service.js';

async function checkOllamaReachable(): Promise<boolean> {
  if (!env.OLLAMA_BASE_URL) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/api/tags`, {
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function getSettings(userId: string): Promise<SettingsDTO> {
  const [user, profile, ollamaReachable] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        testEmail: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    }),
    prisma.candidateProfile.findUnique({
      where: { userId },
      include: { _count: { select: { skills: true } } },
    }),
    checkOllamaReachable(),
  ]);

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return {
    account: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      testEmail: user.testEmail,
      emailVerified: Boolean(user.emailVerifiedAt),
      emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    },
    profileSummary: {
      completenessScore: profile?.completenessScore ?? 0,
      skillsCount: profile?._count.skills ?? 0,
      college: profile?.college ?? null,
      currentRole: profile?.currentRole ?? null,
      currentLocation: profile?.currentLocation ?? null,
      onboardingCompleted: profile?.onboardingCompleted ?? false,
    },
    safety: {
      safeTestSendOnly: env.SAFE_TEST_SEND_ONLY,
      selfOnlyRecipient: user.email,
    },
    smtp: {
      configured: isSmtpConfigured(),
      hostSet: Boolean(env.SMTP_HOST),
      port: env.SMTP_PORT,
      fromName: env.SMTP_FROM_NAME,
    },
    emailTransport: {
      activeProvider: getActiveEmailProvider(),
      brevoConfigured: isBrevoConfigured(),
      resendConfigured: isResendConfigured(),
      smtpConfigured: isSmtpConfigured(),
      fromName: isBrevoConfigured()
        ? getBrevoRuntimeConfig().fromName
        : isResendConfigured()
          ? getResendRuntimeConfig().fromName
          : env.SMTP_FROM_NAME,
      senderConfigured: isBrevoConfigured()
        ? Boolean(getBrevoRuntimeConfig().fromEmail)
        : isResendConfigured()
          ? Boolean(getResendRuntimeConfig().fromEmail)
          : Boolean(env.SMTP_FROM_EMAIL || env.SMTP_USER),
    },
    ollama: {
      configured: Boolean(env.OLLAMA_BASE_URL),
      reachable: ollamaReachable,
      model: env.OLLAMA_MODEL,
      baseUrl: env.OLLAMA_BASE_URL,
    },
  };
}

export async function updateSettings(
  userId: string,
  input: UpdateSettingsInput,
): Promise<SettingsDTO> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.testEmail !== undefined ? { testEmail: input.testEmail } : {}),
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    },
  });

  return getSettings(userId);
}

