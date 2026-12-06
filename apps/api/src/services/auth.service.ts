import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { AuthUser, LoginInput, RegisterInput } from '@founderreach/shared';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

const BCRYPT_ROUNDS = 10;

function toAuthUser(user: {
  id: string;
  email: string;
  fullName: string;
  testEmail: string;
  createdAt: Date;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    testEmail: user.testEmail,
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
        createdAt: true,
      },
    });

    await tx.candidateProfile.create({
      data: {
        userId: user.id,
        completenessScore: 15,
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
      createdAt: true,
    },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return toAuthUser(user);
}

