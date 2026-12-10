import type { Prisma } from '@prisma/client';
import {
  OUTREACH_STAGE_LABELS,
  PIPELINE_STAGES,
  type CreateOutreachInput,
  type OutreachItemDTO,
  type OutreachListResponse,
  type OutreachQueryInput,
  type OutreachStage,
  type UpdateOutreachInput,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

const OUTREACH_INCLUDE = {
  founder: {
    select: {
      id: true,
      fullName: true,
      roleTitle: true,
      startup: {
        select: {
          id: true,
          name: true,
          slug: true,
          sector: true,
          hqCity: true,
        },
      },
      contacts: {
        where: { isPrimary: true },
        take: 1,
        select: { email: true, emailConfidence: true },
      },
      drafts: {
        take: 1,
        orderBy: { updatedAt: 'desc' as const },
        select: {
          id: true,
          userId: true,
          subject: true,
          wordCount: true,
          lastTestSentAt: true,
          updatedAt: true,
        },
      },
    },
  },
  activities: {
    orderBy: { createdAt: 'desc' as const },
    take: 25,
  },
};

async function mapOutreachRowsToDTOs(
  userId: string,
  rows: Array<{
    id: string;
    founderId: string;
    stage: OutreachStage;
    notes: string | null;
    lastActionAt: Date;
    nextFollowUpAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    founder: {
      id: string;
      fullName: string;
      roleTitle: string;
      startup: { id: string; name: string; slug: string; sector: string; hqCity: string };
      contacts: Array<{
        email: string | null;
        emailConfidence: NonNullable<OutreachItemDTO['founder']['primaryContact']>['emailConfidence'];
      }>;
    };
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
  }>,
): Promise<OutreachItemDTO[]> {
  const founderIds = rows.map((r) => r.founderId);
  const latestDrafts =
    founderIds.length > 0
      ? await prisma.emailDraft.findMany({
          where: { userId, founderId: { in: founderIds } },
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true,
            founderId: true,
            subject: true,
            wordCount: true,
            lastTestSentAt: true,
            updatedAt: true,
          },
        })
      : [];

  const draftByFounder = new Map<string, (typeof latestDrafts)[number]>();
  for (const d of latestDrafts) {
    if (!draftByFounder.has(d.founderId)) {
      draftByFounder.set(d.founderId, d);
    }
  }

  return rows.map((row) => {
    const draft = draftByFounder.get(row.founderId) ?? null;
    const latestTest = row.activities.find((a) => a.type === 'TEST_SENT');
    const transport: OutreachItemDTO['latestTestTransport'] =
      latestTest?.transportMode === 'BREVO'
        ? 'BREVO'
        : latestTest?.transportMode === 'RESEND'
          ? 'RESEND'
          : latestTest?.transportMode === 'SMTP'
            ? 'SMTP'
            : latestTest?.transportMode === 'LOCAL_PREVIEW'
              ? 'LOCAL_PREVIEW'
              : 'NONE';

    return {
      id: row.id,
      founderId: row.founderId,
      stage: row.stage,
      notes: row.notes,
      lastActionAt: row.lastActionAt.toISOString(),
      nextFollowUpAt: row.nextFollowUpAt ? row.nextFollowUpAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      latestDraft: draft
        ? {
            id: draft.id,
            subject: draft.subject,
            wordCount: draft.wordCount,
            lastTestSentAt: draft.lastTestSentAt ? draft.lastTestSentAt.toISOString() : null,
            updatedAt: draft.updatedAt.toISOString(),
          }
        : null,
      latestTestTransport: transport,
      founder: {
        id: row.founder.id,
        fullName: row.founder.fullName,
        roleTitle: row.founder.roleTitle,
        startup: row.founder.startup,
        primaryContact: row.founder.contacts[0]
          ? {
              email: row.founder.contacts[0].email,
              emailConfidence: row.founder.contacts[0].emailConfidence,
            }
          : null,
      },
      activities: row.activities.map((a) => ({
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
      })),
    };
  });
}

export async function listOutreachItems(
  userId: string,
  query: OutreachQueryInput,
): Promise<OutreachListResponse> {
  const where: Prisma.OutreachStatusWhereInput = { userId };

  if (query.stage) {
    where.stage = query.stage;
  }

  if (query.q) {
    where.OR = [
      { notes: { contains: query.q, mode: 'insensitive' } },
      { founder: { fullName: { contains: query.q, mode: 'insensitive' } } },
      { founder: { startup: { name: { contains: query.q, mode: 'insensitive' } } } },
    ];
  }

  let orderBy: Prisma.OutreachStatusOrderByWithRelationInput[] = [{ lastActionAt: 'desc' }];
  if (query.sort === 'followUp_asc') {
    orderBy = [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { lastActionAt: 'desc' }];
  } else if (query.sort === 'founder_asc') {
    orderBy = [{ founder: { fullName: 'asc' } }];
  }

  const [rows, stageGroups] = await Promise.all([
    prisma.outreachStatus.findMany({
      where,
      orderBy,
      include: {
        founder: OUTREACH_INCLUDE.founder,
        activities: OUTREACH_INCLUDE.activities,
      },
    }),
    prisma.outreachStatus.groupBy({
      by: ['stage'],
      where: { userId },
      _count: { _all: true },
    }),
  ]);

  const countMap = new Map<OutreachStage, number>();
  for (const g of stageGroups) {
    countMap.set(g.stage, g._count._all);
  }

  const items = await mapOutreachRowsToDTOs(userId, rows);

  return {
    items,
    stageCounts: PIPELINE_STAGES.map((stage) => ({
      stage,
      label: OUTREACH_STAGE_LABELS[stage],
      count: countMap.get(stage) ?? 0,
    })),
    total: items.length,
  };
}

export async function getOutreachItem(userId: string, founderId: string): Promise<OutreachItemDTO> {
  const row = await prisma.outreachStatus.findUnique({
    where: { userId_founderId: { userId, founderId } },
    include: {
      founder: OUTREACH_INCLUDE.founder,
      activities: { orderBy: { createdAt: 'desc' }, take: 50 },
    },
  });

  if (!row) {
    throw new AppError('Outreach record not found', 404, 'OUTREACH_NOT_FOUND');
  }

  const mapped = await mapOutreachRowsToDTOs(userId, [row]);
  return mapped[0]!;
}

export async function upsertOutreachItem(
  userId: string,
  input: CreateOutreachInput,
): Promise<OutreachItemDTO> {
  const founder = await prisma.founder.findUnique({
    where: { id: input.founderId },
    select: { id: true },
  });
  if (!founder) {
    throw new AppError('Founder not found', 404, 'FOUNDER_NOT_FOUND');
  }

  await prisma.$transaction(async (tx) => {
    let campaign = await tx.outreachCampaign.findFirst({
      where: { userId, isDefault: true },
    });
    if (!campaign) {
      campaign = await tx.outreachCampaign.create({
        data: { userId, name: 'Primary Founder Outreach', isDefault: true },
      });
    }

    const now = new Date();
    const record = await tx.outreachStatus.upsert({
      where: { userId_founderId: { userId, founderId: input.founderId } },
      update: {
        stage: input.stage,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.nextFollowUpAt !== undefined
          ? { nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null }
          : {}),
        lastActionAt: now,
      },
      create: {
        userId,
        campaignId: campaign.id,
        founderId: input.founderId,
        stage: input.stage,
        notes: input.notes ?? null,
        nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null,
        lastActionAt: now,
      },
    });

    await tx.emailActivity.create({
      data: {
        userId,
        outreachStatusId: record.id,
        founderId: input.founderId,
        type: 'STATUS_UPDATED',
        transportMode: 'NONE',
        metadata: { stage: input.stage },
      },
    });
  });

  return getOutreachItem(userId, input.founderId);
}

export async function updateOutreachItem(
  userId: string,
  founderId: string,
  input: UpdateOutreachInput,
): Promise<OutreachItemDTO> {
  const existing = await prisma.outreachStatus.findUnique({
    where: { userId_founderId: { userId, founderId } },
  });

  if (!existing) {
    throw new AppError('Outreach record not found', 404, 'OUTREACH_NOT_FOUND');
  }

  const now = new Date();
  const stageChanged = input.stage !== undefined && input.stage !== existing.stage;
  const notesChanged = input.notes !== undefined && input.notes !== existing.notes;

  await prisma.$transaction(async (tx) => {
    await tx.outreachStatus.update({
      where: { id: existing.id },
      data: {
        ...(input.stage !== undefined ? { stage: input.stage } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.nextFollowUpAt !== undefined
          ? { nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null }
          : {}),
        lastActionAt: now,
      },
    });

    if (stageChanged) {
      await tx.emailActivity.create({
        data: {
          userId,
          outreachStatusId: existing.id,
          founderId,
          type: 'STATUS_UPDATED',
          transportMode: 'NONE',
          metadata: { from: existing.stage, to: input.stage },
        },
      });
    }

    if (notesChanged) {
      await tx.emailActivity.create({
        data: {
          userId,
          outreachStatusId: existing.id,
          founderId,
          type: 'NOTE_ADDED',
          transportMode: 'NONE',
          metadata: { noteLength: input.notes?.length ?? 0 },
        },
      });
    }
  });

  logger.info('Outreach status updated', { userId, founderId, stage: input.stage });
  return getOutreachItem(userId, founderId);
}

