import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const DEV_JWT_FALLBACK = 'local-dev-secret-change-in-prod';
const DEV_DB_FALLBACK = 'postgresql://postgres:postgres@localhost:5432/founderreach?schema=public';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  APP_BASE_URL: z.string().optional().default(''),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(8, 'JWT_SECRET must be at least 8 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  SAFE_TEST_SEND_ONLY: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v?.trim().toLowerCase() === 'true'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM_NAME: z.string().default('FounderReach Test Send'),
  SMTP_FROM_EMAIL: z.string().optional().default(''),
  SMTP_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(8000),
  SMTP_GREETING_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(8000),
  SMTP_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(12000),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM_EMAIL: z.string().optional().default(''),
  RESEND_FROM_NAME: z.string().optional().default('FounderReach Test Send'),
  RESEND_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(12000),
  BREVO_API_KEY: z.string().optional().default(''),
  BREVO_FROM_EMAIL: z.string().optional().default(''),
  BREVO_FROM_NAME: z.string().optional().default('FounderReach Test Send'),
  BREVO_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(12000),
  OLLAMA_BASE_URL: z.string().optional().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().optional().default('llama3.2:3b'),
});

export type ValidatedEnv = z.infer<typeof EnvSchema>;

function loadValidatedEnv(): ValidatedEnv {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const rawInput = {
    ...process.env,
    NODE_ENV: nodeEnv,
    DATABASE_URL: isProd ? process.env.DATABASE_URL : (process.env.DATABASE_URL ?? DEV_DB_FALLBACK),
    JWT_SECRET: isProd ? process.env.JWT_SECRET : (process.env.JWT_SECRET ?? DEV_JWT_FALLBACK),
  };

  const parsed = EnvSchema.safeParse(rawInput);
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    console.error('Invalid environment configuration:', errors);
    throw new Error(`Invalid environment configuration: ${JSON.stringify(errors)}`);
  }

  if (isProd && parsed.data.JWT_SECRET === DEV_JWT_FALLBACK) {
    console.error('Invalid environment configuration: JWT_SECRET cannot use the local development default in production.');
    throw new Error('JWT_SECRET must be explicitly set to a strong secret in production.');
  }

  return parsed.data;
}

export const env: ValidatedEnv = loadValidatedEnv();

