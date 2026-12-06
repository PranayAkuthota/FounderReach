import type { Prisma } from '@prisma/client';
import {
  CONTACT_CONFIDENCE_LABELS,
  type ContactConfidence,
  type DatabaseStatsDTO,
  type FounderContactDTO,
  type FounderDetailDTO,
  type FounderQueryInput,
  type FounderResearchInsightsDTO,
  type FounderSummaryDTO,
  type PaginatedResponse,
  type StartupDetailDTO,
  type StartupQueryInput,
  type StartupSummaryDTO,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

function mapContactToDTO(c: {
  id: string;
  domain: string;
  email: string | null;
  patternUsed: string | null;
  discoveryMethod: string;
  isPubliclyListed: boolean;
  sourceUrl: string | null;
  confidence: FounderContactDTO['confidence'];
  emailConfidence: FounderContactDTO['emailConfidence'];
  verificationStatus: FounderContactDTO['verificationStatus'];
  mxValid: boolean | null;
  verifiedAt: Date | null;
  isPrimary: boolean;
  verifications?: Array<{
    id: string;
    method: string;
    mxValid: boolean | null;
    mxRecords: unknown;
    mailProvider: string | null;
    isRoleAccount: boolean;
    notes: string;
    checkedAt: Date;
  }>;
}): FounderContactDTO {
  return {
    id: c.id,
    domain: c.domain,
    email: c.email,
    patternUsed: c.patternUsed,
    discoveryMethod: c.discoveryMethod,
    isPubliclyListed: c.isPubliclyListed,
    sourceUrl: c.sourceUrl,
    confidence: c.confidence,
    emailConfidence: c.emailConfidence,
    verificationStatus: c.verificationStatus,
    mxValid: c.mxValid,
    verifiedAt: c.verifiedAt ? c.verifiedAt.toISOString() : null,
    isPrimary: c.isPrimary,
    verifications: (c.verifications ?? []).map((v) => ({
      id: v.id,
      method: v.method,
      mxValid: v.mxValid,
      mxRecords: Array.isArray(v.mxRecords)
        ? (v.mxRecords as Array<{ exchange: string; priority: number }>)
        : [],
      mailProvider: v.mailProvider,
      isRoleAccount: v.isRoleAccount,
      notes: v.notes,
      checkedAt: v.checkedAt.toISOString(),
    })),
  };
}

function mapStartupSummary(s: {
  id: string;
  name: string;
  slug: string;
  domain: string;
  websiteUrl: string;
  tagline: string;
  description: string;
  sector: string;
  subSectors: string[];
  stage: StartupSummaryDTO['stage'];
  fundingInfo: string | null;
  hqCity: string;
  indiaPresence: string;
  foundedYear: number | null;
  teamSizeRange: string | null;
  techStack: string[];
  hiringRoles: string[];
  careersUrl: string | null;
  linkedinUrl: string | null;
  whyWorkHere: string;
  sourceUrl: string;
  sourceUrls: string[];
  capturedAt: Date;
  lastVerifiedAt: Date;
  confidence: StartupSummaryDTO['confidence'];
  founders: Array<{
    id: string;
    fullName: string;
    roleTitle: string;
    linkedinUrl: string | null;
    contacts: Array<{ emailConfidence: ContactConfidence; email: string | null; isPrimary: boolean }>;
  }>;
}): StartupSummaryDTO {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    domain: s.domain,
    websiteUrl: s.websiteUrl,
    tagline: s.tagline,
    description: s.description,
    sector: s.sector,
    subSectors: s.subSectors,
    stage: s.stage,
    fundingInfo: s.fundingInfo,
    hqCity: s.hqCity,
    indiaPresence: s.indiaPresence,
    foundedYear: s.foundedYear,
    teamSizeRange: s.teamSizeRange,
    techStack: s.techStack,
    hiringRoles: s.hiringRoles,
    careersUrl: s.careersUrl,
    linkedinUrl: s.linkedinUrl,
    whyWorkHere: s.whyWorkHere,
    sourceUrl: s.sourceUrl,
    sourceUrls: s.sourceUrls,
    capturedAt: s.capturedAt.toISOString(),
    lastVerifiedAt: s.lastVerifiedAt.toISOString(),
    confidence: s.confidence,
    founders: s.founders.map((f) => {
      const primary = f.contacts.find((c) => c.isPrimary) ?? f.contacts[0];
      return {
        id: f.id,
        fullName: f.fullName,
        roleTitle: f.roleTitle,
        linkedinUrl: f.linkedinUrl,
        primaryContactConfidence: primary?.emailConfidence ?? 'UNKNOWN',
        primaryEmail: primary?.email ?? null,
      };
    }),
  };
}

export async function listStartups(
  query: StartupQueryInput,
): Promise<PaginatedResponse<StartupSummaryDTO>> {
  const where: Prisma.StartupWhereInput = {};

  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: 'insensitive' } },
      { tagline: { contains: query.q, mode: 'insensitive' } },
      { description: { contains: query.q, mode: 'insensitive' } },
      { sector: { contains: query.q, mode: 'insensitive' } },
      { hqCity: { contains: query.q, mode: 'insensitive' } },
      { techStack: { has: query.q } },
      { founders: { some: { fullName: { contains: query.q, mode: 'insensitive' } } } },
    ];
  }
  if (query.sector) {
    where.sector = { equals: query.sector, mode: 'insensitive' };
  }
  if (query.location) {
    where.hqCity = { equals: query.location, mode: 'insensitive' };
  }
  if (query.stage) {
    where.stage = query.stage;
  }

  let orderBy: Prisma.StartupOrderByWithRelationInput = { name: 'asc' };
  if (query.sort === 'name_desc') orderBy = { name: 'desc' };
  else if (query.sort === 'founded_desc') orderBy = { foundedYear: 'desc' };
  else if (query.sort === 'founders_desc') orderBy = { founders: { _count: 'desc' } };

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.startup.count({ where }),
    prisma.startup.findMany({
      where,
      orderBy,
      skip,
      take: query.limit,
      include: {
        founders: {
          orderBy: { fullName: 'asc' },
          include: {
            contacts: {
              where: { isPrimary: true },
              take: 1,
              select: { emailConfidence: true, email: true, isPrimary: true },
            },
          },
        },
      },
    }),
  ]);

  return {
    items: rows.map(mapStartupSummary),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getStartupByIdOrSlug(idOrSlug: string): Promise<StartupDetailDTO> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    idOrSlug,
  );

  const startup = await prisma.startup.findFirst({
    where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
    include: {
      founders: {
        orderBy: { fullName: 'asc' },
        include: {
          contacts: {
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            include: { verifications: { orderBy: { checkedAt: 'desc' }, take: 5 } },
          },
          _count: { select: { sources: true } },
        },
      },
    },
  });

  if (!startup) {
    throw new AppError('Startup not found', 404, 'STARTUP_NOT_FOUND');
  }

  const base = mapStartupSummary(startup);
  const foundersDetailed: FounderSummaryDTO[] = startup.founders.map((f) => ({
    id: f.id,
    firstName: f.firstName,
    lastName: f.lastName,
    fullName: f.fullName,
    roleTitle: f.roleTitle,
    bioSummary: f.bioSummary,
    educationSummary: f.educationSummary,
    almaMaters: f.almaMaters,
    priorCompanies: f.priorCompanies,
    expertiseTags: f.expertiseTags,
    linkedinUrl: f.linkedinUrl,
    xUrl: f.xUrl,
    githubUrl: f.githubUrl,
    personalSiteUrl: f.personalSiteUrl,
    confidence: f.confidence,
    startup: {
      id: startup.id,
      name: startup.name,
      slug: startup.slug,
      domain: startup.domain,
      sector: startup.sector,
      stage: startup.stage,
      hqCity: startup.hqCity,
      websiteUrl: startup.websiteUrl,
    },
    primaryContact: f.contacts[0] ? mapContactToDTO(f.contacts[0]) : null,
    sourcesCount: f._count.sources,
  }));

  return {
    ...base,
    foundersDetailed,
  };
}

export async function listFounders(
  query: FounderQueryInput,
): Promise<PaginatedResponse<FounderSummaryDTO>> {
  const where: Prisma.FounderWhereInput = {};
  const startupWhere: Prisma.StartupWhereInput = {};

  if (query.sector) {
    startupWhere.sector = { equals: query.sector, mode: 'insensitive' };
  }
  if (query.location) {
    startupWhere.hqCity = { equals: query.location, mode: 'insensitive' };
  }
  if (Object.keys(startupWhere).length > 0) {
    where.startup = startupWhere;
  }

  if (query.role) {
    where.roleTitle = { contains: query.role, mode: 'insensitive' };
  }

  if (query.emailConfidence) {
    where.contacts = {
      some: { isPrimary: true, emailConfidence: query.emailConfidence },
    };
  }

  if (query.q) {
    where.OR = [
      { fullName: { contains: query.q, mode: 'insensitive' } },
      { roleTitle: { contains: query.q, mode: 'insensitive' } },
      { bioSummary: { contains: query.q, mode: 'insensitive' } },
      { startup: { name: { contains: query.q, mode: 'insensitive' } } },
      { startup: { sector: { contains: query.q, mode: 'insensitive' } } },
    ];
  }

  let orderBy: Prisma.FounderOrderByWithRelationInput = { fullName: 'asc' };
  if (query.sort === 'name_desc') orderBy = { fullName: 'desc' };
  else if (query.sort === 'startup_asc') orderBy = { startup: { name: 'asc' } };

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.founder.count({ where }),
    prisma.founder.findMany({
      where,
      orderBy,
      skip,
      take: query.limit,
      include: {
        startup: {
          select: {
            id: true,
            name: true,
            slug: true,
            domain: true,
            sector: true,
            stage: true,
            hqCity: true,
            websiteUrl: true,
          },
        },
        contacts: {
          where: { isPrimary: true },
          take: 1,
          include: { verifications: { orderBy: { checkedAt: 'desc' }, take: 3 } },
        },
        _count: { select: { sources: true } },
      },
    }),
  ]);

  const items: FounderSummaryDTO[] = rows.map((f) => ({
    id: f.id,
    firstName: f.firstName,
    lastName: f.lastName,
    fullName: f.fullName,
    roleTitle: f.roleTitle,
    bioSummary: f.bioSummary,
    educationSummary: f.educationSummary,
    almaMaters: f.almaMaters,
    priorCompanies: f.priorCompanies,
    expertiseTags: f.expertiseTags,
    linkedinUrl: f.linkedinUrl,
    xUrl: f.xUrl,
    githubUrl: f.githubUrl,
    personalSiteUrl: f.personalSiteUrl,
    confidence: f.confidence,
    startup: f.startup,
    primaryContact: f.contacts[0] ? mapContactToDTO(f.contacts[0]) : null,
    sourcesCount: f._count.sources,
  }));

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

function buildFounderResearchInsights(params: {
  founderFullName: string;
  domain: string;
  startupLastVerifiedAt: Date;
  almaMatersCount: number;
  priorCompaniesCount: number;
  linkedinUrl: string | null;
  githubUrl: string | null;
  personalSiteUrl: string | null;
  xUrl: string | null;
  sourcesCount: number;
  primaryContact: FounderContactDTO | null;
}): FounderResearchInsightsDTO {
  const c = params.primaryContact;
  const mxChecked = c?.mxValid !== null && c?.mxValid !== undefined;
  const mxNote = mxChecked
    ? c?.mxValid
      ? `Domain DNS MX routing for ${c.domain} passed (${c.verifications[0]?.mailProvider ?? 'valid MX'}).`
      : `Domain DNS MX lookup for ${c?.domain ?? params.domain} failed or returned no MX records.`
    : `Domain DNS MX records for ${c?.domain ?? params.domain} have not been checked yet.`;

  let confidenceExplanation = 'No sufficiently reliable founder email or pattern evidence has been recorded yet.';
  if (c?.emailConfidence === 'PUBLICLY_LISTED') {
    confidenceExplanation = `Classified as Publicly Listed because ${c.email} was explicitly published via ${c.discoveryMethod.toLowerCase().replace(/_/g, ' ')}${c.sourceUrl ? ` (${c.sourceUrl})` : ''}. ${mxNote}`;
  } else if (c?.emailConfidence === 'INFERRED') {
    const corroborated = c.discoveryMethod.includes('CORROBORATED')
      ? ` Pattern is corroborated by public company/package email evidence (${c.sourceUrl ?? c.domain}), not individual mailbox verification.`
      : ' Pattern is a naming hypothesis derived from the corporate domain only.';
    confidenceExplanation = `Classified as Inferred (${c.patternUsed ?? '{first}@{domain}'} hypothesis).${corroborated} ${mxNote}`;
  } else if (c?.emailConfidence === 'DOMAIN_VERIFIED') {
    confidenceExplanation = `Classified as Domain Verified (MX Only): ${c.domain} has valid mail-routing records, but no personal email is published and no individual mailbox is verified.`;
  } else if (c?.emailConfidence === 'MAILBOX_VERIFIED') {
    confidenceExplanation = `Individual mailbox verified via ${c.discoveryMethod}.`;
  } else {
    confidenceExplanation = `Classified as Unknown: no verified or publicly published personal address was found on official channels for ${params.founderFullName}. ${mxNote}`;
  }

  const missingInfo: string[] = [];
  if (!c?.email) missingInfo.push('Direct public personal email address not published');
  if (c?.emailConfidence !== 'MAILBOX_VERIFIED') {
    missingInfo.push('Individual mailbox existence has NOT been verified (SMTP probing disabled)');
  }
  if (!params.githubUrl) missingInfo.push('Public GitHub profile not linked');
  if (!params.personalSiteUrl) missingInfo.push('Personal website or technical blog not linked');
  if (!params.linkedinUrl) missingInfo.push('Direct LinkedIn profile URL not linked');
  if (!params.xUrl) missingInfo.push('Public X/Twitter profile not linked');
  if (params.sourcesCount < 2) missingInfo.push('Fewer than 2 independent public sources recorded');
  if (params.almaMatersCount === 0) missingInfo.push('Educational background not publicly sourced');
  if (params.priorCompaniesCount === 0) missingInfo.push('Prior work history before current startup not sourced');

  const researchSuggestions: string[] = [];
  if (!mxChecked) {
    researchSuggestions.push(`Run live DNS MX check to confirm ${c?.domain ?? params.domain} mail routing.`);
  }
  if (!c || !c.isPubliclyListed) {
    researchSuggestions.push(
      'Check public npm/PyPI package manifests, official GitHub commit author headers, or personal blog contact pages.',
    );
  }
  if (params.sourcesCount < 2) {
    researchSuggestions.push(
      'Cross-verify with Y Combinator directory, conference speaker bios, or official leadership press pages.',
    );
  }
  researchSuggestions.push(
    'Reference publicly verified product or role milestones cleanly in outreach; avoid guessing unverified personal traits.',
  );

  let suggestedNextAction = `Verify domain MX records for ${c?.domain ?? params.domain} before preparing a test draft.`;
  if (!c?.email) {
    suggestedNextAction = !mxChecked
      ? `Run DNS MX check for ${params.domain}, then check public podcasts, developer blogs, or company contact pages before reaching out.`
      : `Use official company contact/leadership links or verified social channels (${params.linkedinUrl || params.xUrl || params.startupLastVerifiedAt ? 'LinkedIn / X' : 'official website'}) rather than guessing an unverified inbox.`;
  } else if (c.emailConfidence === 'PUBLICLY_LISTED' && !mxChecked) {
    suggestedNextAction = `Run DNS MX check for ${c.domain} to confirm domain routing health alongside this publicly listed email.`;
  } else if (c.emailConfidence === 'PUBLICLY_LISTED') {
    suggestedNextAction = `Ready for personalized draft in Email Studio using verified public source (${c.sourceUrl ?? c.domain}).`;
  } else if (mxChecked && c.mxValid) {
    suggestedNextAction = `Domain accepts mail; corroborate ${c.email} against official company/OSS maintainer records before real-world use.`;
  }

  return {
    confidenceExplanation,
    verificationRuleSummary:
      'DNS MX confirms only that the company domain accepts email. An Inferred address never becomes Verified without explicit publication or sanctioned mailbox verification.',
    lastCheckedAt: (c?.verifiedAt ?? params.startupLastVerifiedAt.toISOString()),
    missingInfo,
    researchSuggestions,
    suggestedNextAction,
  };
}

export async function getFounderById(id: string): Promise<FounderDetailDTO> {
  const f = await prisma.founder.findUnique({
    where: { id },
    include: {
      startup: {
        include: {
          founders: {
            orderBy: { fullName: 'asc' },
            include: {
              contacts: {
                where: { isPrimary: true },
                take: 1,
                select: { emailConfidence: true, email: true, isPrimary: true },
              },
            },
          },
        },
      },
      experiences: { orderBy: [{ isCurrent: 'desc' }, { startYear: 'desc' }] },
      sources: { orderBy: { capturedAt: 'desc' } },
      contacts: {
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        include: { verifications: { orderBy: { checkedAt: 'desc' }, take: 5 } },
      },
    },
  });

  if (!f) {
    throw new AppError('Founder not found', 404, 'FOUNDER_NOT_FOUND');
  }

    const primaryContact = f.contacts[0] ? mapContactToDTO(f.contacts[0]) : null;
  const researchInsights = buildFounderResearchInsights({
    founderFullName: f.fullName,
    domain: f.startup.domain,
    startupLastVerifiedAt: f.startup.lastVerifiedAt,
    almaMatersCount: f.almaMaters.length,
    priorCompaniesCount: f.priorCompanies.length,
    linkedinUrl: f.linkedinUrl,
    githubUrl: f.githubUrl,
    personalSiteUrl: f.personalSiteUrl,
    xUrl: f.xUrl,
    sourcesCount: f.sources.length,
    primaryContact,
  });

  return {
    id: f.id,
    firstName: f.firstName,
    lastName: f.lastName,
    fullName: f.fullName,
    roleTitle: f.roleTitle,
    bioSummary: f.bioSummary,
    educationSummary: f.educationSummary,
    almaMaters: f.almaMaters,
    priorCompanies: f.priorCompanies,
    expertiseTags: f.expertiseTags,
    linkedinUrl: f.linkedinUrl,
    xUrl: f.xUrl,
    githubUrl: f.githubUrl,
    personalSiteUrl: f.personalSiteUrl,
    confidence: f.confidence,
    startup: {
      id: f.startup.id,
      name: f.startup.name,
      slug: f.startup.slug,
      domain: f.startup.domain,
      sector: f.startup.sector,
      stage: f.startup.stage,
      hqCity: f.startup.hqCity,
      websiteUrl: f.startup.websiteUrl,
    },
    primaryContact,
    sourcesCount: f.sources.length,
    experiences: f.experiences.map((exp) => ({
      id: exp.id,
      organization: exp.organization,
      title: exp.title,
      startYear: exp.startYear,
      endYear: exp.endYear,
      isCurrent: exp.isCurrent,
      highlights: exp.highlights,
      confidence: exp.confidence,
      sourceUrl: exp.sourceUrl,
    })),
    sources: f.sources.map((src) => ({
      id: src.id,
      sourceType: src.sourceType,
      label: src.label,
      url: src.url,
      capturedAt: src.capturedAt.toISOString(),
      notes: src.notes,
    })),
    contacts: f.contacts.map(mapContactToDTO),
    startupFull: mapStartupSummary(f.startup),
    researchInsights,
  };
}

export async function getDatabaseStats(): Promise<DatabaseStatsDTO> {
  const [
    totalStartups,
    totalFounders,
    totalContacts,
    latestStartup,
    sectorGroups,
    cityGroups,
    stageGroups,
    confidenceGroups,
  ] = await Promise.all([
    prisma.startup.count(),
    prisma.founder.count(),
    prisma.founderContact.count({ where: { isPrimary: true } }),
    prisma.startup.findFirst({ orderBy: { lastVerifiedAt: 'desc' }, select: { lastVerifiedAt: true } }),
    prisma.startup.groupBy({
      by: ['sector'],
      _count: { _all: true },
      orderBy: { _count: { sector: 'desc' } },
    }),
    prisma.startup.groupBy({
      by: ['hqCity'],
      _count: { _all: true },
      orderBy: { _count: { hqCity: 'desc' } },
    }),
    prisma.startup.groupBy({
      by: ['stage'],
      _count: { _all: true },
    }),
    prisma.founderContact.groupBy({
      by: ['emailConfidence'],
      where: { isPrimary: true },
      _count: { _all: true },
    }),
  ]);

  const confCounts: Record<ContactConfidence, number> = {
    PUBLICLY_LISTED: 0,
    INFERRED: 0,
    DOMAIN_VERIFIED: 0,
    MAILBOX_VERIFIED: 0,
    UNKNOWN: 0,
  };
  for (const g of confidenceGroups) {
    confCounts[g.emailConfidence] = g._count._all;
  }

  const orderedConfidences: ContactConfidence[] = [
    'PUBLICLY_LISTED',
    'DOMAIN_VERIFIED',
    'INFERRED',
    'MAILBOX_VERIFIED',
    'UNKNOWN',
  ];

  return {
    totalStartups,
    totalFounders,
    totalContacts,
    publiclyListedEmails: confCounts.PUBLICLY_LISTED,
    inferredContacts: confCounts.INFERRED,
    domainVerifiedContacts: confCounts.DOMAIN_VERIFIED,
    mailboxVerifiedContacts: confCounts.MAILBOX_VERIFIED,
    unknownContacts: confCounts.UNKNOWN,
    lastVerifiedAt: latestStartup?.lastVerifiedAt.toISOString() ?? null,
    byIndustry: sectorGroups.map((g) => ({ sector: g.sector, count: g._count._all })),
    byLocation: cityGroups.map((g) => ({ city: g.hqCity, count: g._count._all })),
    byStage: stageGroups.map((g) => ({ stage: g.stage, count: g._count._all })),
    byContactConfidence: orderedConfidences.map((c) => ({
      confidence: c,
      label: CONTACT_CONFIDENCE_LABELS[c],
      count: confCounts[c],
    })),
  };
}

