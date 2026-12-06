import dns from 'node:dns/promises';
import type { ContactConfidence, EmailVerificationStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

export interface MxLookupResult {
  mxValid: boolean;
  records: Array<{ exchange: string; priority: number }>;
  mailProvider: string | null;
  notes: string;
}

const ROLE_ACCOUNT_PREFIXES = new Set([
  'info',
  'hello',
  'support',
  'contact',
  'sales',
  'team',
  'admin',
  'careers',
  'jobs',
  'noreply',
]);

export function extractDomainFromWebsite(websiteUrl: string): string {
  try {
    const parsed = new URL(websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function isRoleAccountEmail(email: string | null): boolean {
  if (!email) return false;
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  return ROLE_ACCOUNT_PREFIXES.has(local);
}

export function detectMailProvider(records: Array<{ exchange: string }>): string | null {
  const joined = records.map((r) => r.exchange.toLowerCase()).join(' ');
  if (!joined) return null;
  if (joined.includes('google.com') || joined.includes('googlemail.com')) return 'Google Workspace';
  if (joined.includes('outlook.com') || joined.includes('protection.outlook.com')) {
    return 'Microsoft 365';
  }
  if (joined.includes('zoho.com') || joined.includes('zoho.in')) return 'Zoho Mail';
  if (joined.includes('amazonses.com')) return 'Amazon SES';
  if (joined.includes('protonmail.ch') || joined.includes('proton.ch')) return 'Proton Mail';
  if (joined.includes('mimecast.com')) return 'Mimecast';
  if (joined.includes('pphosted.com')) return 'Proofpoint';
  return 'Custom / Other MX';
}

export function classifyPostMxConfidence(params: {
  currentConfidence: ContactConfidence;
  isPubliclyListed: boolean;
  email: string | null;
  mxValid: boolean;
}): {
  emailConfidence: ContactConfidence;
  verificationStatus: EmailVerificationStatus;
} {
  if (!params.email) {
    return {
      emailConfidence: params.mxValid ? 'DOMAIN_VERIFIED' : 'UNKNOWN',
      verificationStatus: params.mxValid ? 'MX_VALID' : 'MX_INVALID',
    };
  }

  if (params.currentConfidence === 'MAILBOX_VERIFIED') {
    return {
      emailConfidence: 'MAILBOX_VERIFIED',
      verificationStatus: 'VERIFIED',
    };
  }

  if (params.isPubliclyListed || params.currentConfidence === 'PUBLICLY_LISTED') {
    return {
      emailConfidence: 'PUBLICLY_LISTED',
      verificationStatus: params.mxValid ? 'MX_VALID' : 'MX_INVALID',
    };
  }

  // Pattern hypothesis: never turn an inferred email into a "verified" confidence level
  // merely because the domain has valid DNS MX records.
  return {
    emailConfidence: 'INFERRED',
    verificationStatus: params.mxValid ? 'MX_VALID' : 'MX_INVALID',
  };
}

export async function lookupDomainMx(domain: string): Promise<MxLookupResult> {
  if (!domain) {
    return {
      mxValid: false,
      records: [],
      mailProvider: null,
      notes: 'No domain available to check DNS MX records.',
    };
  }

  try {
    const rawRecords = await dns.resolveMx(domain);
    const records = [...rawRecords]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => ({ exchange: r.exchange, priority: r.priority }));

    if (records.length === 0) {
      return {
        mxValid: false,
        records: [],
        mailProvider: null,
        notes: `DNS lookup succeeded for ${domain} but returned 0 MX records.`,
      };
    }

    const mailProvider = detectMailProvider(records);
    return {
      mxValid: true,
      records,
      mailProvider,
      notes: `Found ${records.length} MX record(s) for ${domain} (${mailProvider ?? 'Custom MX'}). Domain accepts email; individual mailbox is NOT probed.`,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code ?? 'DNS_ERROR';
    return {
      mxValid: false,
      records: [],
      mailProvider: null,
      notes: `DNS MX lookup failed for ${domain} (${code}).`,
    };
  }
}

export async function verifyFounderContactDomain(
  founderId: string,
  mxResolver: (domain: string) => Promise<MxLookupResult> = lookupDomainMx,
) {
  const founder = await prisma.founder.findUnique({
    where: { id: founderId },
    include: {
      startup: { select: { domain: true, websiteUrl: true } },
      contacts: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
    },
  });

  if (!founder) {
    throw new AppError('Founder not found', 404, 'FOUNDER_NOT_FOUND');
  }

  const domain =
    founder.contacts[0]?.domain ||
    founder.startup.domain ||
    extractDomainFromWebsite(founder.startup.websiteUrl);

  let contact = founder.contacts[0];
  if (!contact) {
    contact = await prisma.founderContact.create({
      data: {
        founderId: founder.id,
        domain,
        email: null,
        discoveryMethod: 'DOMAIN_EXTRACTION',
        isPubliclyListed: false,
        confidence: 'UNKNOWN',
        emailConfidence: 'UNKNOWN',
        verificationStatus: 'UNCHECKED',
        isPrimary: true,
      },
    });
  }

  const mxResult = await mxResolver(domain);
  const classified = classifyPostMxConfidence({
    currentConfidence: contact.emailConfidence,
    isPubliclyListed: contact.isPubliclyListed,
    email: contact.email,
    mxValid: mxResult.mxValid,
  });

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    await tx.contactVerification.create({
      data: {
        contactId: contact.id,
        method: 'DNS_MX',
        mxValid: mxResult.mxValid,
        mxRecords: mxResult.records as unknown as object,
        mailProvider: mxResult.mailProvider,
        isRoleAccount: isRoleAccountEmail(contact.email),
        notes: mxResult.notes,
        checkedAt: now,
      },
    });

    return tx.founderContact.update({
      where: { id: contact.id },
      data: {
        domain,
        mxValid: mxResult.mxValid,
        verifiedAt: now,
        emailConfidence: classified.emailConfidence,
        verificationStatus: classified.verificationStatus,
      },
      include: {
        verifications: { orderBy: { checkedAt: 'desc' }, take: 5 },
      },
    });
  });

  logger.info('Founder contact domain MX verified', {
    founderId,
    domain,
    mxValid: mxResult.mxValid,
    emailConfidence: updated.emailConfidence,
  });

  return updated;
}

