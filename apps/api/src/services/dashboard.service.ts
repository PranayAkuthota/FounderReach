import {
  CONTACT_CONFIDENCE_LABELS,
  OUTREACH_STAGE_LABELS,
  PIPELINE_STAGES,
  type ContactConfidence,
  type DashboardSummaryDTO,
  type OutreachStage,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';

export async function getDashboardSummary(userId: string): Promise<DashboardSummaryDTO> {
  const [
    totalStartups,
    totalFounders,
    savedMatchesCount,
    draftsCount,
    testSentActivities,
    profile,
    outreachGroups,
    confidenceGroups,
    topMatchRows,
    recentDraftRows,
    recentActivityRows,
  ] = await Promise.all([
    prisma.startup.count(),
    prisma.founder.count(),
    prisma.match.count({ where: { userId, isSaved: true } }),
    prisma.emailDraft.count({ where: { userId } }),
    prisma.emailActivity.findMany({
      where: { userId, type: 'TEST_SENT' },
      select: { transportMode: true },
    }),
    prisma.candidateProfile.findUnique({
      where: { userId },
      select: { completenessScore: true },
    }),
    prisma.outreachStatus.groupBy({
      by: ['stage'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.founderContact.groupBy({
      by: ['emailConfidence'],
      where: { isPrimary: true },
      _count: { _all: true },
    }),
    prisma.match.findMany({
      where: { userId },
      orderBy: [{ score: 'desc' }, { confidenceScore: 'desc' }],
      take: 5,
      include: {
        founder: {
          select: {
            id: true,
            fullName: true,
            roleTitle: true,
            startup: { select: { name: true, slug: true, sector: true } },
            contacts: {
              where: { isPrimary: true },
              take: 1,
              select: { emailConfidence: true },
            },
          },
        },
      },
    }),
    prisma.emailDraft.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      include: {
        founder: {
          select: {
            fullName: true,
            startup: { select: { name: true } },
          },
        },
      },
    }),
    prisma.emailActivity.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        founder: {
          select: {
            fullName: true,
            startup: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const brevoAcceptedCount = testSentActivities.filter(
    (a) => a.transportMode === 'BREVO',
  ).length;
  const resendAcceptedCount = testSentActivities.filter(
    (a) => a.transportMode === 'RESEND',
  ).length;
  const smtpSentCount = testSentActivities.filter((a) => a.transportMode === 'SMTP').length;
  const smtpDeliveredCount = brevoAcceptedCount + resendAcceptedCount + smtpSentCount;
  const localPreviewCount = testSentActivities.filter(
    (a) => a.transportMode === 'LOCAL_PREVIEW',
  ).length;

  const stageCounts = new Map<OutreachStage, number>();
  for (const g of outreachGroups) {
    stageCounts.set(g.stage, g._count._all);
  }

  const confCounts = new Map<ContactConfidence, number>();
  for (const g of confidenceGroups) {
    confCounts.set(g.emailConfidence, g._count._all);
  }

  const orderedConfidences: ContactConfidence[] = [
    'PUBLICLY_LISTED',
    'DOMAIN_VERIFIED',
    'INFERRED',
    'MAILBOX_VERIFIED',
    'UNKNOWN',
  ];

  return {
    totals: {
      totalStartups,
      totalFounders,
      savedMatchesCount,
      draftsCount,
      selfTestEmailsCount: testSentActivities.length,
      smtpDeliveredCount,
      brevoAcceptedCount,
      resendAcceptedCount,
      smtpSentCount,
      localPreviewCount,
      profileCompleteness: profile?.completenessScore ?? 0,
    },
    outreachDistribution: PIPELINE_STAGES.map((stage) => ({
      stage,
      label: OUTREACH_STAGE_LABELS[stage],
      count: stageCounts.get(stage) ?? 0,
    })),
    emailConfidenceDistribution: orderedConfidences.map((confidence) => ({
      confidence,
      label: CONTACT_CONFIDENCE_LABELS[confidence],
      count: confCounts.get(confidence) ?? 0,
    })),
    topMatches: topMatchRows.map((m) => ({
      id: m.id,
      founderId: m.founderId,
      score: m.score,
      category: m.category,
      founderName: m.founder.fullName,
      roleTitle: m.founder.roleTitle,
      startupName: m.founder.startup.name,
      startupSlug: m.founder.startup.slug,
      sector: m.founder.startup.sector,
      emailConfidence: m.founder.contacts[0]?.emailConfidence ?? 'UNKNOWN',
    })),
    recentDrafts: recentDraftRows.map((d) => ({
      id: d.id,
      founderId: d.founderId,
      subject: d.subject,
      wordCount: d.wordCount,
      founderName: d.founder.fullName,
      startupName: d.founder.startup.name,
      lastTestSentAt: d.lastTestSentAt ? d.lastTestSentAt.toISOString() : null,
      updatedAt: d.updatedAt.toISOString(),
    })),
    recentActivity: recentActivityRows.map((a) => ({
      id: a.id,
      type: a.type,
      founderId: a.founderId,
      founderName: a.founder.fullName,
      startupName: a.founder.startup.name,
      recipientEmail: a.recipientEmail,
      transportMode: a.transportMode,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

