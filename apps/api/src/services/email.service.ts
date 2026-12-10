import type { Prisma } from '@prisma/client';
import {
  EmailToneSchema,
  type EmailActivityDTO,
  type EmailDraftDTO,
  type EmailExplanationDTO,
  type EmailTone,
  type GenerateEmailInput,
  type PastCompanyItem,
  type ProjectItem,
  type RegenerateEmailInput,
  type SharedEvidenceItem,
  type TestSendEmailInput,
  type UpdateEmailDraftInput,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { countWords, generatePersonalizedEmail, type PersonalizationContext } from './emailGenerator.service.js';
import { sendSafeTestEmail } from './mailer.service.js';

const inFlightTestSends = new Set<string>();
import {
  extractFounderStartupFeatures,
  extractProfileFeatures,
  scoreFounderMatch,
} from './matching.service.js';

function mapActivityToDTO(a: {
  id: string;
  draftId: string | null;
  founderId: string;
  type: string;
  recipientEmail: string | null;
  transportMode: string;
  metadata: unknown;
  createdAt: Date;
}): EmailActivityDTO {
  return {
    id: a.id,
    draftId: a.draftId,
    founderId: a.founderId,
    type: a.type,
    recipientEmail: a.recipientEmail,
    transportMode: a.transportMode,
    metadata: (a.metadata && typeof a.metadata === 'object' ? a.metadata : {}) as Record<
      string,
      unknown
    >,
    createdAt: a.createdAt.toISOString(),
  };
}

function normalizeTone(tone: string): EmailTone {
  const parsed = EmailToneSchema.safeParse(tone);
  return parsed.success ? parsed.data : 'CONCISE_DIRECT';
}

function mapDraftToDTO(row: {
  id: string;
  founderId: string;
  matchId: string | null;
  purpose: EmailDraftDTO['purpose'];
  tone: string;
  length: EmailDraftDTO['length'];
  subject: string;
  body: string;
  wordCount: number;
  evidenceUsed: unknown;
  explanationJson: unknown;
  generationMode: string;
  isEdited: boolean;
  lastTestSentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  founder: {
    id: string;
    fullName: string;
    firstName: string;
    roleTitle: string;
    startup: {
      id: string;
      name: string;
      slug: string;
      domain: string;
      sector: string;
      hqCity: string;
    };
    contacts: Array<{
      email: string | null;
      emailConfidence: NonNullable<EmailDraftDTO['founder']['primaryContact']>['emailConfidence'];
    }>;
  };
  match: {
    id: string;
    score: number;
    category: NonNullable<EmailDraftDTO['matchSummary']>['category'];
    reasons: string[];
  } | null;
  activities: Array<{
    id: string;
    draftId: string | null;
    founderId: string;
    type: string;
    recipientEmail: string | null;
    transportMode: string;
    metadata: unknown;
    createdAt: Date;
  }>;
}): EmailDraftDTO {
  const defaultExplanation: EmailExplanationDTO = {
    candidateFactsUsed: [],
    founderFactsUsed: [],
    commonalities: [],
    sourceReferences: [],
    excludedFacts: [],
    isConservativeFallback: false,
  };
  const exp =
    row.explanationJson && typeof row.explanationJson === 'object'
      ? { ...defaultExplanation, ...(row.explanationJson as Partial<EmailExplanationDTO>) }
      : defaultExplanation;

  return {
    id: row.id,
    founderId: row.founderId,
    matchId: row.matchId,
    purpose: row.purpose,
    tone: normalizeTone(row.tone),
    length: row.length,
    subject: row.subject,
    body: row.body,
    wordCount: row.wordCount || countWords(row.body),
    evidenceUsed: Array.isArray(row.evidenceUsed) ? (row.evidenceUsed as SharedEvidenceItem[]) : [],
    explanation: exp,
    generationMode: row.generationMode,
    isEdited: row.isEdited,
    lastTestSentAt: row.lastTestSentAt ? row.lastTestSentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    founder: {
      id: row.founder.id,
      fullName: row.founder.fullName,
      firstName: row.founder.firstName,
      roleTitle: row.founder.roleTitle,
      startup: row.founder.startup,
      primaryContact: row.founder.contacts[0]
        ? {
            email: row.founder.contacts[0].email,
            emailConfidence: row.founder.contacts[0].emailConfidence,
          }
        : null,
    },
    matchSummary: row.match
      ? {
          id: row.match.id,
          score: row.match.score,
          category: row.match.category,
          reasons: row.match.reasons,
        }
      : null,
    activities: row.activities.map(mapActivityToDTO),
  };
}

const DRAFT_INCLUDE = {
  founder: {
    select: {
      id: true,
      fullName: true,
      firstName: true,
      roleTitle: true,
      startup: {
        select: {
          id: true,
          name: true,
          slug: true,
          domain: true,
          sector: true,
          hqCity: true,
        },
      },
      contacts: {
        where: { isPrimary: true },
        take: 1,
        select: { email: true, emailConfidence: true },
      },
    },
  },
  match: {
    select: { id: true, score: true, category: true, reasons: true },
  },
  activities: {
    orderBy: { createdAt: 'desc' as const },
    take: 20,
  },
};

async function loadPersonalizationContext(
  userId: string,
  founderId: string,
  requestedMatchId?: string,
): Promise<{ context: PersonalizationContext; matchId: string | null }> {
  const [user, profile, founder, match] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true },
    }),
    prisma.candidateProfile.findUnique({
      where: { userId },
      include: { skills: true },
    }),
    prisma.founder.findUnique({
      where: { id: founderId },
      include: {
        startup: true,
        sources: { select: { label: true, url: true } },
        experiences: {
          orderBy: [{ isCurrent: 'desc' }, { startYear: 'desc' }],
          select: { title: true, organization: true, highlights: true },
        },
        contacts: { where: { isPrimary: true }, select: { email: true, domain: true } },
      },
    }),
    requestedMatchId
      ? prisma.match.findFirst({ where: { id: requestedMatchId, userId } })
      : prisma.match.findUnique({ where: { userId_founderId: { userId, founderId } } }),
  ]);

  if (!user || !profile) {
    throw new AppError('Candidate profile not found', 404, 'PROFILE_NOT_FOUND');
  }
  if (!founder) {
    throw new AppError('Founder not found', 404, 'FOUNDER_NOT_FOUND');
  }

  let sharedEvidence: SharedEvidenceItem[] = [];
  if (match && Array.isArray(match.sharedEvidence)) {
    sharedEvidence = match.sharedEvidence as unknown as SharedEvidenceItem[];
  } else {
    const pf = extractProfileFeatures(profile);
    const ff = extractFounderStartupFeatures(founder);
    sharedEvidence = scoreFounderMatch(pf, ff).sharedEvidence;
  }

  const projects = Array.isArray(profile.projects) ? (profile.projects as ProjectItem[]) : [];
  const pastCompanies = Array.isArray(profile.pastCompanies)
    ? (profile.pastCompanies as PastCompanyItem[])
    : [];

  return {
    matchId: match?.id ?? null,
    context: {
      candidate: {
        fullName: user.fullName,
        currentRole: profile.currentRole,
        currentLocation: profile.currentLocation,
        college: profile.college,
        degree: profile.degree,
        skills: profile.skills.map((s) => s.name),
        interests: profile.interests,
        projects,
        pastCompanies,
        linkedinUrl: profile.linkedinUrl,
        githubUrl: profile.githubUrl,
        portfolioUrl: profile.portfolioUrl,
      },
      founder: {
        id: founder.id,
        firstName: founder.firstName,
        fullName: founder.fullName,
        roleTitle: founder.roleTitle,
        bioSummary: founder.bioSummary,
        educationSummary: founder.educationSummary,
        almaMaters: founder.almaMaters,
        priorCompanies: founder.priorCompanies,
        expertiseTags: founder.expertiseTags,
        experiences: founder.experiences,
        sources: founder.sources,
        startup: {
          name: founder.startup.name,
          tagline: founder.startup.tagline,
          sector: founder.startup.sector,
          hqCity: founder.startup.hqCity,
          techStack: founder.startup.techStack,
          hiringRoles: founder.startup.hiringRoles,
          sourceUrl: founder.startup.sourceUrl,
        },
      },
      sharedEvidence,
    },
  };
}

export async function generateEmailDraft(
  userId: string,
  input: GenerateEmailInput,
): Promise<EmailDraftDTO> {
  const { context, matchId } = await loadPersonalizationContext(
    userId,
    input.founderId,
    input.matchId,
  );

  const generated = await generatePersonalizedEmail(context, {
    purpose: input.purpose,
    tone: input.tone,
    length: input.length,
    useLocalAi: input.useLocalAi,
  });

  const created = await prisma.$transaction(async (tx) => {
    const draft = await tx.emailDraft.create({
      data: {
        userId,
        founderId: input.founderId,
        matchId,
        purpose: input.purpose,
        tone: input.tone,
        length: input.length,
        subject: generated.subject,
        body: generated.body,
        wordCount: generated.wordCount,
        evidenceUsed: generated.evidenceUsed as unknown as object,
        explanationJson: generated.explanation as unknown as object,
        generationMode: generated.generationMode,
        isEdited: false,
      },
    });

    let campaign = await tx.outreachCampaign.findFirst({
      where: { userId, isDefault: true },
    });
    if (!campaign) {
      campaign = await tx.outreachCampaign.create({
        data: { userId, name: 'Primary Founder Outreach', isDefault: true },
      });
    }

    const existingOutreach = await tx.outreachStatus.findUnique({
      where: { userId_founderId: { userId, founderId: input.founderId } },
    });

    const outreach = existingOutreach
      ? await tx.outreachStatus.update({
          where: { id: existingOutreach.id },
          data: {
            lastActionAt: new Date(),
            ...(existingOutreach.stage === 'SAVED' ? { stage: 'DRAFTED' } : {}),
          },
        })
      : await tx.outreachStatus.create({
          data: {
            userId,
            campaignId: campaign.id,
            founderId: input.founderId,
            stage: 'DRAFTED',
            lastActionAt: new Date(),
          },
        });

    await tx.emailActivity.create({
      data: {
        userId,
        draftId: draft.id,
        outreachStatusId: outreach.id,
        founderId: input.founderId,
        type: 'DRAFT_CREATED',
        transportMode: 'NONE',
        metadata: {
          purpose: input.purpose,
          tone: input.tone,
          length: input.length,
          generationMode: generated.generationMode,
        },
      },
    });

    return tx.emailDraft.findUniqueOrThrow({
      where: { id: draft.id },
      include: DRAFT_INCLUDE,
    });
  });

  logger.info('Generated personalized email draft', {
    userId,
    draftId: created.id,
    founderId: input.founderId,
    generationMode: generated.generationMode,
  });

  return mapDraftToDTO(created);
}

export async function listEmailDrafts(
  userId: string,
  query: { q?: string; status?: 'ALL' | 'DRAFT' | 'TEST_SENT'; founderId?: string },
): Promise<EmailDraftDTO[]> {
  const where: Prisma.EmailDraftWhereInput = { userId };

  if (query.founderId) where.founderId = query.founderId;
  if (query.status === 'DRAFT') where.lastTestSentAt = null;
  if (query.status === 'TEST_SENT') where.lastTestSentAt = { not: null };

  if (query.q) {
    where.OR = [
      { subject: { contains: query.q, mode: 'insensitive' } },
      { founder: { fullName: { contains: query.q, mode: 'insensitive' } } },
      { founder: { startup: { name: { contains: query.q, mode: 'insensitive' } } } },
    ];
  }

  const rows = await prisma.emailDraft.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    take: 50,
    include: DRAFT_INCLUDE,
  });

  return rows.map(mapDraftToDTO);
}

export async function getEmailDraftById(userId: string, draftId: string): Promise<EmailDraftDTO> {
  const row = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
    include: DRAFT_INCLUDE,
  });

  if (!row) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  return mapDraftToDTO(row);
}

export async function updateEmailDraft(
  userId: string,
  draftId: string,
  input: UpdateEmailDraftInput,
): Promise<EmailDraftDTO> {
  const existing = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
  });
  if (!existing) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  const nextBody = input.body ?? existing.body;
  const textEdited =
    (input.subject !== undefined && input.subject !== existing.subject) ||
    (input.body !== undefined && input.body !== existing.body);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.emailDraft.update({
      where: { id: existing.id },
      data: {
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.purpose !== undefined ? { purpose: input.purpose } : {}),
        ...(input.tone !== undefined ? { tone: input.tone } : {}),
        ...(input.length !== undefined ? { length: input.length } : {}),
        wordCount: countWords(nextBody),
        isEdited: existing.isEdited || textEdited,
      },
    });

    if (textEdited) {
      await tx.emailActivity.create({
        data: {
          userId,
          draftId: existing.id,
          founderId: existing.founderId,
          type: 'DRAFT_EDITED',
          transportMode: 'NONE',
          metadata: { wordCount: countWords(nextBody) },
        },
      });
    }

    return tx.emailDraft.findUniqueOrThrow({
      where: { id: existing.id },
      include: DRAFT_INCLUDE,
    });
  });

  return mapDraftToDTO(updated);
}

export async function regenerateEmailDraft(
  userId: string,
  draftId: string,
  input: RegenerateEmailInput,
): Promise<EmailDraftDTO> {
  const existing = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
  });
  if (!existing) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  if (existing.isEdited && !input.confirmOverwrite) {
    throw new AppError(
      'This draft has manual edits. Confirm overwrite before regenerating.',
      409,
      'CONFIRM_OVERWRITE_REQUIRED',
    );
  }

  const nextPurpose = input.purpose ?? existing.purpose;
  const nextTone = input.tone ?? normalizeTone(existing.tone);
  const nextLength = input.length ?? existing.length;

  const { context, matchId } = await loadPersonalizationContext(
    userId,
    existing.founderId,
    existing.matchId ?? undefined,
  );

  const generated = await generatePersonalizedEmail(context, {
    purpose: nextPurpose,
    tone: nextTone,
    length: nextLength,
    useLocalAi: input.useLocalAi,
  });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.emailDraft.update({
      where: { id: existing.id },
      data: {
        matchId,
        purpose: nextPurpose,
        tone: nextTone,
        length: nextLength,
        subject: generated.subject,
        body: generated.body,
        wordCount: generated.wordCount,
        evidenceUsed: generated.evidenceUsed as unknown as object,
        explanationJson: generated.explanation as unknown as object,
        generationMode: generated.generationMode,
        isEdited: false,
      },
    });

    await tx.emailActivity.create({
      data: {
        userId,
        draftId: existing.id,
        founderId: existing.founderId,
        type: 'DRAFT_CREATED',
        transportMode: 'NONE',
        metadata: {
          regenerated: true,
          purpose: nextPurpose,
          tone: nextTone,
          length: nextLength,
          generationMode: generated.generationMode,
        },
      },
    });

    return tx.emailDraft.findUniqueOrThrow({
      where: { id: existing.id },
      include: DRAFT_INCLUDE,
    });
  });

  return mapDraftToDTO(updated);
}

export async function deleteEmailDraft(userId: string, draftId: string): Promise<void> {
  const existing = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  await prisma.emailDraft.delete({ where: { id: existing.id } });
}

export async function testSendEmailDraft(
  userId: string,
  draftId: string,
  input: TestSendEmailInput,
) {
  const lockKey = `${userId}:${draftId}`;
  if (inFlightTestSends.has(lockKey)) {
    throw new AppError(
      'A test-send request for this draft is already in progress. Please wait for it to finish.',
      409,
      'TEST_SEND_IN_PROGRESS',
    );
  }
  inFlightTestSends.add(lockKey);

  try {
    const [user, draft] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, emailVerifiedAt: true },
      }),
      prisma.emailDraft.findFirst({
        where: { id: draftId, userId },
        include: {
          founder: {
            include: {
              startup: { select: { name: true } },
              contacts: { select: { email: true } },
            },
          },
        },
      }),
    ]);

    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    if (!draft) throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');

    const candidateEmailsToCheck = Array.from(
      new Set(
        [user.email, input.recipientEmail]
          .filter((value): value is string => Boolean(value && value.trim()))
          .map((value) => value.trim()),
      ),
    );

    const matchingFounderContacts =
      candidateEmailsToCheck.length > 0
        ? await prisma.founderContact.findMany({
            where: {
              OR: candidateEmailsToCheck.map((email) => ({
                email: { equals: email, mode: 'insensitive' },
              })),
            },
            select: { email: true },
          })
        : [];

    const founderEmails = Array.from(
      new Set(
        [
          ...draft.founder.contacts.map((c) => c.email),
          ...matchingFounderContacts.map((c) => c.email),
        ].filter((e): e is string => Boolean(e)),
      ),
    );

    const normalizedUserEmail = user.email.trim().toLowerCase();
    if (founderEmails.some((fe) => fe.trim().toLowerCase() === normalizedUserEmail)) {
      throw new AppError(
        'Sending emails to real founders is strictly disabled during this assignment. Accounts matching known founder contact addresses cannot receive test emails.',
        403,
        'FOUNDER_RECIPIENT_BLOCKED',
      );
    }

    if (!user.emailVerifiedAt) {
      throw new AppError(
        'Verify ownership of your account email before sending test emails. Use "Verify Email" in Email Studio or Settings first.',
        403,
        'EMAIL_NOT_VERIFIED',
      );
    }

    const idempotencyKey =
      input.idempotencyKey ??
      `test-send-${draft.id}-${draft.updatedAt.getTime()}-${Math.floor(Date.now() / 60000)}`;

    // Prevent reusing an already-consumed client idempotencyKey to trigger duplicate deliveries
    if (input.idempotencyKey) {
      const existingWithKey = await prisma.emailActivity.findFirst({
        where: {
          userId,
          type: 'TEST_SENT',
          metadata: {
            path: ['idempotencyKey'],
            equals: input.idempotencyKey,
          },
        },
        select: { id: true },
      });
      if (existingWithKey) {
        throw new AppError(
          'This test-send idempotency key has already been processed. Please trigger a new test send.',
          409,
          'DUPLICATE_IDEMPOTENCY_KEY',
        );
      }
    }

    const sendResult = await sendSafeTestEmail({
      authenticatedUserEmail: user.email,
      requestedRecipient: input.recipientEmail,
      founderKnownEmails: founderEmails,
      founderName: draft.founder.fullName,
      startupName: draft.founder.startup.name,
      subject: draft.subject,
      body: draft.body,
      idempotencyKey,
    });

    const now = new Date();

    const updatedDraft = await prisma.$transaction(async (tx) => {
      await tx.emailDraft.update({
        where: { id: draft.id },
        data: { lastTestSentAt: now },
      });

      // Ensure default campaign & OutreachStatus record reflect test-send stage cleanly
      let campaign = await tx.outreachCampaign.findFirst({
        where: { userId, isDefault: true },
      });
      if (!campaign) {
        campaign = await tx.outreachCampaign.create({
          data: { userId, name: 'Primary Founder Outreach', isDefault: true },
        });
      }

      const outreach = await tx.outreachStatus.upsert({
        where: { userId_founderId: { userId, founderId: draft.founderId } },
        update: {
          stage: 'TEST_SENT',
          lastActionAt: now,
          targetEmailPreview: founderEmails[0] ?? null,
        },
        create: {
          userId,
          campaignId: campaign.id,
          founderId: draft.founderId,
          stage: 'TEST_SENT',
          targetEmailPreview: founderEmails[0] ?? null,
          lastActionAt: now,
        },
      });

      await tx.emailActivity.create({
        data: {
          userId,
          draftId: draft.id,
          outreachStatusId: outreach.id,
          founderId: draft.founderId,
          type: 'TEST_SENT',
          recipientEmail: sendResult.recipientEmail,
          transportMode: sendResult.transportMode,
          metadata: {
            delivered: sendResult.delivered,
            previewed: sendResult.previewed,
            deliveryStatus: sendResult.deliveryStatus,
            messageId: sendResult.messageId,
            providerMessageId: sendResult.messageId,
            idempotencyKey,
            subject: draft.subject,
            summary: sendResult.summary,
          },
        },
      });

      return tx.emailDraft.findUniqueOrThrow({
        where: { id: draft.id },
        include: DRAFT_INCLUDE,
      });
    });

    return {
      draft: mapDraftToDTO(updatedDraft),
      testSend: sendResult,
    };
  } finally {
    inFlightTestSends.delete(lockKey);
  }
}
