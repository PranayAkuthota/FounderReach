import type { Prisma } from '@prisma/client';
import {
  DEFAULT_MATCH_THRESHOLDS,
  DEFAULT_MATCH_WEIGHTS,
  MATCH_CATEGORY_LABELS,
  type DimensionBreakdown,
  type EducationItem,
  type FounderSummaryDTO,
  type MatchCategory,
  type MatchDTO,
  type MatchQueryInput,
  type MatchScoreBreakdownDTO,
  type MatchStatsDTO,
  type MatchWeights,
  type PaginatedResponse,
  type PastCompanyItem,
  type ProjectItem,
  type SharedEvidenceItem,
  type StartupStage,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

// Canonical skill normalization aliases
const SKILL_ALIASES: Record<string, string> = {
  ts: 'typescript',
  js: 'javascript',
  node: 'node.js',
  nodejs: 'node.js',
  reactjs: 'react',
  nextjs: 'next.js',
  postgres: 'postgresql',
  golang: 'go',
  py: 'python',
  k8s: 'kubernetes',
  ml: 'machine learning',
  dl: 'deep learning',
  ai: 'llm',
  genai: 'llm',
  'generative ai': 'llm',
  tailwindcss: 'tailwind css',
  tailwind: 'tailwind css',
  rails: 'ruby on rails',
};

// Directed/symmetric related-skill clusters (scored at 0.5x vs 1.0x for exact)
const RELATED_SKILLS: Record<string, string[]> = {
  typescript: ['javascript', 'node.js', 'react', 'next.js'],
  javascript: ['typescript', 'node.js', 'react', 'next.js'],
  'node.js': ['typescript', 'javascript', 'express', 'postgresql', 'microservices'],
  react: ['typescript', 'javascript', 'next.js', 'tailwind css', 'react native'],
  'next.js': ['react', 'typescript', 'node.js'],
  python: ['fastapi', 'django', 'pytorch', 'machine learning', 'llm', 'nlp', 'deep learning'],
  pytorch: ['python', 'deep learning', 'machine learning', 'llm', 'computer vision'],
  llm: ['python', 'rag', 'nlp', 'pytorch', 'machine learning'],
  rag: ['llm', 'python', 'postgresql'],
  'machine learning': ['python', 'deep learning', 'pytorch', 'nlp'],
  'deep learning': ['python', 'pytorch', 'machine learning', 'computer vision'],
  go: ['microservices', 'distributed systems', 'kubernetes', 'docker', 'kafka', 'postgresql'],
  java: ['spring boot', 'microservices', 'kafka', 'postgresql'],
  'spring boot': ['java', 'microservices', 'postgresql'],
  postgresql: ['sql', 'prisma', 'mongodb', 'redis'],
  mongodb: ['postgresql', 'node.js', 'redis'],
  docker: ['kubernetes', 'aws', 'linux', 'terraform'],
  kubernetes: ['docker', 'aws', 'linux', 'go', 'terraform'],
  aws: ['docker', 'kubernetes', 'terraform', 'linux'],
  kafka: ['distributed systems', 'microservices', 'go', 'java'],
};

const SECTOR_ALIASES: Record<string, string[]> = {
  'ai & generative ai': ['ai/ml', 'ai', 'generative ai', 'llm', 'mlops', 'machine learning'],
  'saas & developer tools': ['devtools', 'developer tools', 'saas', 'b2b saas', 'open source', 'api'],
  fintech: ['fintech', 'payments', 'wealthtech', 'upi', 'banking'],
  'enterprise software': ['enterprise', 'saas', 'b2b saas', 'hrtech', 'security compliance'],
  'consumer technology': ['consumer', 'consumer tech', 'e-commerce', 'marketplace', 'quick commerce', 'wearables'],
  healthtech: ['healthtech', 'healthcare', 'medtech', 'clinical'],
  edtech: ['edtech', 'education', 'upskilling'],
  climatetech: ['climatetech', 'climate', 'ev', 'mobility', 'clean tech', 'sustainability'],
};

type RoleFamily =
  | 'BACKEND'
  | 'FULLSTACK'
  | 'FRONTEND'
  | 'AI_ML'
  | 'SYSTEMS_INFRA'
  | 'PRODUCT'
  | 'FOUNDING_GENERALIST';

function normalizeToken(value: string): string {
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return SKILL_ALIASES[cleaned] ?? cleaned;
}

function classifyRoleFamily(role: string): RoleFamily[] {
  const r = role.toLowerCase();
  const families = new Set<RoleFamily>();
  if (/(backend|back-end|api|server|distributed)/.test(r)) families.add('BACKEND');
  if (/(full[- ]?stack|sde|software engineer|software developer|product engineer)/.test(r)) {
    families.add('FULLSTACK');
  }
  if (/(frontend|front-end|ui|react)/.test(r)) families.add('FRONTEND');
  if (/(ai|ml|machine learning|deep learning|nlp|research|data scientist)/.test(r)) {
    families.add('AI_ML');
  }
  if (/(platform|infra|infrastructure|systems|devops|sre|cloud|kubernetes|embedded|iot)/.test(r)) {
    families.add('SYSTEMS_INFRA');
  }
  if (/(product|pm|founder'?s office|growth)/.test(r)) families.add('PRODUCT');
  if (/(founding|intern|generalist)/.test(r)) families.add('FOUNDING_GENERALIST');
  if (families.size === 0 && /(engineer|developer)/.test(r)) families.add('FULLSTACK');
  return Array.from(families);
}

function normalizeCity(city: string): string {
  const c = city.trim().toLowerCase();
  if (c === 'bangalore' || c === 'bengaluru') return 'bengaluru';
  if (c === 'gurgaon' || c === 'gurugram' || c === 'delhi ncr' || c === 'delhi' || c === 'new delhi' || c === 'noida') {
    return c === 'noida' ? 'noida' : c === 'gurugram' || c === 'gurgaon' ? 'gurugram' : 'delhi ncr';
  }
  return c;
}

function isNcrCity(normalizedCity: string): boolean {
  return ['gurugram', 'noida', 'delhi ncr', 'delhi', 'new delhi'].includes(normalizedCity);
}

function normalizeInstitution(name: string): string {
  return name
    .toLowerCase()
    .replace(/indian institute of technology/g, 'iit')
    .replace(/national institute of technology/g, 'nit')
    .replace(/birla institute of technology and science/g, 'bits')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ProfileFeatures {
  skills: Map<string, string>; // normalized -> display
  projectSkills: Set<string>;
  projects: ProjectItem[];
  interests: string[];
  preferredSectors: string[];
  targetRoles: string[];
  roleFamilies: Set<RoleFamily>;
  preferredLocations: string[];
  currentLocation: string | null;
  pastCompanies: PastCompanyItem[];
  yearsOfExperience: number | null;
  institutions: string[];
  degree: string | null;
  summary: string | null;
}

export interface FounderStartupFeatures {
  founderId: string;
  founderName: string;
  roleTitle: string;
  startupId: string;
  startupName: string;
  sector: string;
  subSectors: string[];
  stage: StartupStage;
  hqCity: string;
  indiaPresence: string;
  techStack: Map<string, string>;
  expertiseTags: Map<string, string>;
  hiringRoles: string[];
  startupRoleFamilies: Set<RoleFamily>;
  priorCompanies: string[];
  almaMaters: string[];
  educationSummary: string | null;
  hasContactInfo: boolean;
  sourcesCount: number;
  documentedText: string;
}

export function extractProfileFeatures(profile: {
  currentLocation: string | null;
  college: string | null;
  degree: string | null;
  currentRole: string | null;
  yearsOfExperience: number | null;
  summary: string | null;
  education: unknown;
  pastCompanies: unknown;
  projects: unknown;
  interests: string[];
  targetRoles: string[];
  preferredSectors: string[];
  preferredLocations: string[];
  skills: Array<{ name: string; normalizedName: string }>;
}): ProfileFeatures {
  const skills = new Map<string, string>();
  for (const s of profile.skills) {
    skills.set(normalizeToken(s.name), s.name);
  }

  const projects = Array.isArray(profile.projects) ? (profile.projects as ProjectItem[]) : [];
  const projectSkills = new Set<string>();
  for (const p of projects) {
    for (const t of p.techStack ?? []) {
      const norm = normalizeToken(t);
      projectSkills.add(norm);
      if (!skills.has(norm)) skills.set(norm, t);
    }
  }

  const pastCompanies = Array.isArray(profile.pastCompanies)
    ? (profile.pastCompanies as PastCompanyItem[])
    : [];

  const roleFamilies = new Set<RoleFamily>();
  for (const r of profile.targetRoles) {
    for (const fam of classifyRoleFamily(r)) roleFamilies.add(fam);
  }
  if (profile.currentRole) {
    for (const fam of classifyRoleFamily(profile.currentRole)) roleFamilies.add(fam);
  }

  const educationItems = Array.isArray(profile.education)
    ? (profile.education as EducationItem[])
    : [];
  const institutions = new Set<string>();
  if (profile.college) institutions.add(profile.college);
  for (const ed of educationItems) {
    if (ed.institution) institutions.add(ed.institution);
  }

  return {
    skills,
    projectSkills,
    projects,
    interests: profile.interests,
    preferredSectors: profile.preferredSectors,
    targetRoles: profile.targetRoles,
    roleFamilies,
    preferredLocations: profile.preferredLocations,
    currentLocation: profile.currentLocation,
    pastCompanies,
    yearsOfExperience: profile.yearsOfExperience,
    institutions: Array.from(institutions),
    degree: profile.degree,
    summary: profile.summary,
  };
}

export function extractFounderStartupFeatures(founder: {
  id: string;
  fullName: string;
  roleTitle: string;
  bioSummary?: string;
  educationSummary: string | null;
  almaMaters: string[];
  priorCompanies: string[];
  expertiseTags: string[];
  experiences?: Array<{ highlights: string | null }>;
  _count?: { sources: number };
  contacts: Array<{ email: string | null; domain: string }>;
  startup: {
    id: string;
    name: string;
    sector: string;
    subSectors: string[];
    stage: StartupStage;
    hqCity: string;
    indiaPresence: string;
    techStack: string[];
    hiringRoles: string[];
  };
}): FounderStartupFeatures {
  const techStack = new Map<string, string>();
  for (const t of founder.startup.techStack) {
    techStack.set(normalizeToken(t), t);
  }
  const expertiseTags = new Map<string, string>();
  for (const tag of founder.expertiseTags) {
    expertiseTags.set(normalizeToken(tag), tag);
  }

  const startupRoleFamilies = new Set<RoleFamily>();
  for (const hr of founder.startup.hiringRoles) {
    for (const fam of classifyRoleFamily(hr)) startupRoleFamilies.add(fam);
  }
  const founderRoleLower = founder.roleTitle.toLowerCase();
  if (founderRoleLower.includes('cto') || founderRoleLower.includes('engineering')) {
    startupRoleFamilies.add('BACKEND');
    startupRoleFamilies.add('FULLSTACK');
    startupRoleFamilies.add('SYSTEMS_INFRA');
  }
  if (founderRoleLower.includes('cpo') || founderRoleLower.includes('product')) {
    startupRoleFamilies.add('PRODUCT');
  }

  const experienceHighlights = (founder.experiences ?? [])
    .map((e) => e.highlights)
    .filter((h): h is string => Boolean(h))
    .join(' ');
  const documentedText = `${founder.bioSummary ?? ''} ${experienceHighlights}`.toLowerCase().trim();

  return {
    founderId: founder.id,
    founderName: founder.fullName,
    roleTitle: founder.roleTitle,
    startupId: founder.startup.id,
    startupName: founder.startup.name,
    sector: founder.startup.sector,
    subSectors: founder.startup.subSectors,
    stage: founder.startup.stage,
    hqCity: founder.startup.hqCity,
    indiaPresence: founder.startup.indiaPresence,
    techStack,
    expertiseTags,
    hiringRoles: founder.startup.hiringRoles,
    startupRoleFamilies,
    priorCompanies: founder.priorCompanies,
    almaMaters: founder.almaMaters,
    educationSummary: founder.educationSummary,
    hasContactInfo: founder.contacts.some((c) => Boolean(c.email)),
    sourcesCount: founder._count?.sources ?? 1,
    documentedText,
  };
}

export interface ComputedMatchResult {
  score: number;
  confidenceScore: number;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  category: MatchCategory;
  scoreBreakdown: MatchScoreBreakdownDTO;
  reasons: string[];
  sharedEvidence: SharedEvidenceItem[];
  missingInfo: string[];
}

export function scoreFounderMatch(
  profile: ProfileFeatures,
  target: FounderStartupFeatures,
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS,
): ComputedMatchResult {
  const evidence: SharedEvidenceItem[] = [];
  const missingInfo: string[] = [];

  // ---------------------------------------------------
  // 1. Technical Skill Alignment (default 30%)
  // ---------------------------------------------------
  const exactSkills: string[] = [];
  const relatedSkills: string[] = [];
  const skillMissing: string[] = [];

  const targetSkills = new Map<string, string>([...target.techStack, ...target.expertiseTags]);

  if (profile.skills.size === 0) {
    skillMissing.push('Candidate technical skills not provided');
  }
  if (targetSkills.size === 0) {
    skillMissing.push('Startup technical stack not publicly sourced');
  }

  let skillRaw = 0;
  if (profile.skills.size > 0 && targetSkills.size > 0) {
    const matchedNorms = new Set<string>();
    for (const [norm, display] of targetSkills.entries()) {
      if (profile.skills.has(norm)) {
        exactSkills.push(display);
        matchedNorms.add(norm);
        evidence.push({
          type: 'EXACT_SKILL',
          label: `Shared skill: ${display}`,
          candidateFact: profile.skills.get(norm) ?? display,
          founderFact: display,
          isExact: true,
        });
      }
    }

    for (const [norm, display] of targetSkills.entries()) {
      if (matchedNorms.has(norm)) continue;
      const relatedCandidates = RELATED_SKILLS[norm] ?? [];
      const hit = relatedCandidates.find((rel) => profile.skills.has(rel));
      if (hit) {
        const candidateDisplay = profile.skills.get(hit) ?? hit;
        relatedSkills.push(`${display} (via ${candidateDisplay})`);
        evidence.push({
          type: 'RELATED_SKILL',
          label: `Related stack: ${candidateDisplay} → ${display}`,
          candidateFact: candidateDisplay,
          founderFact: display,
          isExact: false,
        });
      }
    }

    const denominator = Math.max(2, Math.min(5, target.techStack.size || targetSkills.size));
    skillRaw = Math.min(1, (exactSkills.length * 1.0 + relatedSkills.length * 0.5) / denominator);
  }

  // ---------------------------------------------------
  // 2. Industry & Domain Interest (default 20%)
  // ---------------------------------------------------
  const matchedIndustries: string[] = [];
  const industryMissing: string[] = [];
  let industryRaw = 0;

  const candidateDomainTokens = [
    ...profile.preferredSectors.map((s) => s.toLowerCase()),
    ...profile.interests.map((i) => i.toLowerCase()),
  ];

  if (candidateDomainTokens.length === 0) {
    industryMissing.push('Candidate industry & domain interests not set');
  } else {
    const sectorKey = target.sector.toLowerCase();
    const aliases = SECTOR_ALIASES[sectorKey] ?? [sectorKey];
    const subLower = target.subSectors.map((s) => s.toLowerCase());
    const expLower = Array.from(target.expertiseTags.keys());

    const exactSectorHit = profile.preferredSectors.find((ps) => {
      const p = ps.toLowerCase();
      return p === sectorKey || aliases.some((a) => p.includes(a) || a.includes(p));
    });

    if (exactSectorHit) {
      industryRaw = 1.0;
      matchedIndustries.push(target.sector);
      evidence.push({
        type: 'INDUSTRY',
        label: `Target industry: ${target.sector}`,
        candidateFact: exactSectorHit,
        founderFact: target.sector,
        isExact: true,
      });
    } else {
      const interestHit = profile.interests.find((interest) => {
        const intr = interest.toLowerCase();
        return (
          aliases.some((a) => intr.includes(a) || a.includes(intr)) ||
          subLower.some((sub) => intr.includes(sub) || sub.includes(intr)) ||
          expLower.some((ex) => intr.includes(ex) || ex.includes(intr))
        );
      });
      if (interestHit) {
        industryRaw = 0.75;
        matchedIndustries.push(`${target.sector} (via ${interestHit})`);
        evidence.push({
          type: 'INDUSTRY',
          label: `Domain alignment: ${interestHit}`,
          candidateFact: interestHit,
          founderFact: `${target.sector}${target.subSectors[0] ? ` / ${target.subSectors[0]}` : ''}`,
          isExact: false,
        });
      }
    }
  }

  // ---------------------------------------------------
  // 3. Role Alignment (default 20%)
  // ---------------------------------------------------
  const roleMissing: string[] = [];
  let roleRaw = 0;
  let roleAlignmentNote: string | null = null;
  const matchedRoles: string[] = [];

  if (profile.roleFamilies.size === 0) {
    roleMissing.push('Candidate target roles not specified');
  } else if (target.hiringRoles.length === 0 && target.startupRoleFamilies.size === 0) {
    roleMissing.push('Startup hiring roles not publicly listed');
  } else {
    const exactRoleMatch = profile.targetRoles.find((tr) =>
      target.hiringRoles.some(
        (hr) =>
          hr.toLowerCase().includes(tr.toLowerCase()) ||
          tr.toLowerCase().includes(hr.toLowerCase()),
      ),
    );

    if (exactRoleMatch) {
      roleRaw = 1.0;
      roleAlignmentNote = `Matches target role "${exactRoleMatch}"`;
      matchedRoles.push(exactRoleMatch);
      evidence.push({
        type: 'ROLE',
        label: `Role match: ${exactRoleMatch}`,
        candidateFact: exactRoleMatch,
        founderFact: `${target.roleTitle} hiring ${target.hiringRoles.join(', ')}`,
        isExact: true,
      });
    } else {
      const familyOverlap = Array.from(profile.roleFamilies).filter((fam) =>
        target.startupRoleFamilies.has(fam),
      );
      if (familyOverlap.length > 0) {
        roleRaw = 0.8;
        roleAlignmentNote = `Aligned engineering/role track (${familyOverlap[0]}) with ${target.roleTitle}`;
        matchedRoles.push(...familyOverlap);
        evidence.push({
          type: 'ROLE',
          label: `Role track fit (${familyOverlap[0]})`,
          candidateFact: profile.targetRoles[0] ?? familyOverlap[0] ?? 'Engineering',
          founderFact: target.hiringRoles[0] ?? target.roleTitle,
          isExact: false,
        });
      } else if (
        profile.roleFamilies.has('FOUNDING_GENERALIST') &&
        (target.stage === 'PRE_SEED' || target.stage === 'SEED' || target.stage === 'SERIES_A')
      ) {
        roleRaw = 0.65;
        roleAlignmentNote = `Early-stage (${target.stage}) fit for founding/intern track`;
        matchedRoles.push('Early-stage fit');
      }
    }
  }

  // ---------------------------------------------------
  // 4. Experience & Background Alignment (default 15%)
  // ---------------------------------------------------
  const expMissing: string[] = [];
  let expRaw = 0;
  const relevantProjects: string[] = [];
  let sharedBackgroundNote: string | null = null;

  if (profile.projects.length === 0 && profile.pastCompanies.length === 0) {
    expMissing.push('No candidate projects or prior companies added');
  } else {
    // Check relevant projects overlapping startup tech stack or subSectors
    const keywords = new Set<string>([
      ...target.techStack.keys(),
      ...target.expertiseTags.keys(),
      ...target.subSectors.map((s) => s.toLowerCase()),
    ]);

    for (const proj of profile.projects) {
      const projText = `${proj.name} ${proj.description} ${(proj.techStack ?? []).join(' ')}`.toLowerCase();
      const hits = Array.from(keywords).filter(
        (kw) => kw.length >= 2 && projText.includes(kw),
      );
      const bioKeywords = (proj.techStack ?? [])
        .map((t) => normalizeToken(t))
        .filter((kw) => kw.length >= 2 && target.documentedText.includes(kw));
      const allHits = Array.from(new Set([...hits, ...bioKeywords]));
      if (allHits.length > 0) {
        relevantProjects.push(proj.name);
        evidence.push({
          type: 'PROJECT',
          label: `Relevant project: ${proj.name}`,
          candidateFact: proj.name,
          founderFact: allHits.slice(0, 2).join(', '),
          isExact: true,
        });
      }
    }

    // Check shared prior company with founder (never fabricated)
    const sharedCompany = profile.pastCompanies.find((pc) =>
      target.priorCompanies.some(
        (fc) => fc.toLowerCase() === pc.company.trim().toLowerCase(),
      ),
    );
    if (sharedCompany) {
      sharedBackgroundNote = `Shared prior company: ${sharedCompany.company}`;
      evidence.push({
        type: 'COMPANY',
        label: `Shared company: ${sharedCompany.company}`,
        candidateFact: `${sharedCompany.role || 'Worked'} at ${sharedCompany.company}`,
        founderFact: `Previously at ${sharedCompany.company}`,
        isExact: true,
      });
    }

    const projectScore = Math.min(0.65, relevantProjects.length * 0.35);
    const companyScore = sharedCompany ? 0.5 : profile.pastCompanies.length > 0 ? 0.25 : 0;
    const expBonus =
      profile.yearsOfExperience !== null && profile.yearsOfExperience >= 1 ? 0.15 : 0;
    expRaw = Math.min(1, projectScore + companyScore + expBonus);
  }

  // ---------------------------------------------------
  // 5. Geographic Preference (default 10%)
  // ---------------------------------------------------
  const locMissing: string[] = [];
  let locRaw = 0;
  let locationMatchNote: string | null = null;
  const matchedLocations: string[] = [];

  const targetCityNorm = normalizeCity(target.hqCity);

  if (profile.preferredLocations.length === 0 && !profile.currentLocation) {
    locMissing.push('Candidate location preference not specified');
  } else {
    const prefNorms = profile.preferredLocations.map(normalizeCity);
    const exactLocHit = prefNorms.find(
      (loc) =>
        loc === targetCityNorm || (isNcrCity(loc) && isNcrCity(targetCityNorm)),
    );

    if (exactLocHit) {
      locRaw = 1.0;
      locationMatchNote = `Matches preferred city (${target.hqCity})`;
      matchedLocations.push(target.hqCity);
      evidence.push({
        type: 'LOCATION',
        label: `Preferred hub: ${target.hqCity}`,
        candidateFact: target.hqCity,
        founderFact: target.indiaPresence,
        isExact: true,
      });
    } else if (prefNorms.includes('remote')) {
      locRaw = 0.45;
      locationMatchNote = `Open to Remote (${target.hqCity} HQ)`;
      matchedLocations.push('Remote-flexible');
    } else if (
      profile.preferredLocations.length === 0 &&
      profile.currentLocation &&
      (normalizeCity(profile.currentLocation) === targetCityNorm ||
        (isNcrCity(normalizeCity(profile.currentLocation)) && isNcrCity(targetCityNorm)))
    ) {
      locRaw = 0.6;
      locationMatchNote = `Current city matches (${target.hqCity})`;
      matchedLocations.push(target.hqCity);
    }
  }

  // ---------------------------------------------------
  // 6. Education & Institutional Connection (default 5%)
  // ---------------------------------------------------
  const eduMissing: string[] = [];
  let eduRaw = 0;
  const matchedEdu: string[] = [];

  if (profile.institutions.length === 0 && !profile.degree) {
    eduMissing.push('Candidate education not added');
  }
  if (target.almaMaters.length === 0 && !target.educationSummary) {
    eduMissing.push('Founder education not publicly sourced');
  }

  if (profile.institutions.length > 0 && target.almaMaters.length > 0) {
    const candInstNorms = profile.institutions.map(normalizeInstitution);
    const alumniHit = target.almaMaters.find((am) => {
      const amNorm = normalizeInstitution(am);
      return candInstNorms.some((ci) => ci.includes(amNorm) || amNorm.includes(ci));
    });

    if (alumniHit) {
      eduRaw = 1.0;
      matchedEdu.push(`Alumni overlap: ${alumniHit}`);
      sharedBackgroundNote = sharedBackgroundNote
        ? `${sharedBackgroundNote}; ${alumniHit} alumni`
        : `Shared alma mater: ${alumniHit}`;
      evidence.push({
        type: 'EDUCATION',
        label: `Alumni network: ${alumniHit}`,
        candidateFact: profile.institutions[0] ?? alumniHit,
        founderFact: alumniHit,
        isExact: true,
      });
    } else if (
      profile.degree &&
      target.educationSummary &&
      /(b\.?tech|b\.?e|computer|engineering|cs)/i.test(profile.degree) &&
      /(b\.?tech|b\.?e|computer|engineering|cs)/i.test(target.educationSummary)
    ) {
      eduRaw = 0.35;
      matchedEdu.push('Technical engineering academic background');
    }
  }

  // Combine missing info
  missingInfo.push(
    ...skillMissing,
    ...industryMissing,
    ...roleMissing,
    ...expMissing,
    ...locMissing,
    ...eduMissing,
  );

  // Build Dimensions Breakdown
  const dimensions: DimensionBreakdown[] = [
    {
      key: 'skills',
      label: 'Technical Skill Alignment',
      weightPercent: Math.round(weights.skills * 100),
      rawScore: Number(skillRaw.toFixed(2)),
      weightedPoints: Number((skillRaw * weights.skills * 100).toFixed(1)),
      maxPoints: Math.round(weights.skills * 100),
      matchedItems: exactSkills,
      relatedItems: relatedSkills,
      missingNotes: skillMissing,
    },
    {
      key: 'industry',
      label: 'Industry & Domain Interest',
      weightPercent: Math.round(weights.industry * 100),
      rawScore: Number(industryRaw.toFixed(2)),
      weightedPoints: Number((industryRaw * weights.industry * 100).toFixed(1)),
      maxPoints: Math.round(weights.industry * 100),
      matchedItems: matchedIndustries,
      relatedItems: [],
      missingNotes: industryMissing,
    },
    {
      key: 'role',
      label: 'Role Alignment',
      weightPercent: Math.round(weights.role * 100),
      rawScore: Number(roleRaw.toFixed(2)),
      weightedPoints: Number((roleRaw * weights.role * 100).toFixed(1)),
      maxPoints: Math.round(weights.role * 100),
      matchedItems: matchedRoles,
      relatedItems: [],
      missingNotes: roleMissing,
    },
    {
      key: 'experience',
      label: 'Experience & Background',
      weightPercent: Math.round(weights.experience * 100),
      rawScore: Number(expRaw.toFixed(2)),
      weightedPoints: Number((expRaw * weights.experience * 100).toFixed(1)),
      maxPoints: Math.round(weights.experience * 100),
      matchedItems: relevantProjects,
      relatedItems: sharedBackgroundNote ? [sharedBackgroundNote] : [],
      missingNotes: expMissing,
    },
    {
      key: 'location',
      label: 'Geographic Preference',
      weightPercent: Math.round(weights.location * 100),
      rawScore: Number(locRaw.toFixed(2)),
      weightedPoints: Number((locRaw * weights.location * 100).toFixed(1)),
      maxPoints: Math.round(weights.location * 100),
      matchedItems: matchedLocations,
      relatedItems: [],
      missingNotes: locMissing,
    },
    {
      key: 'education',
      label: 'Education & Connections',
      weightPercent: Math.round(weights.education * 100),
      rawScore: Number(eduRaw.toFixed(2)),
      weightedPoints: Number((eduRaw * weights.education * 100).toFixed(1)),
      maxPoints: Math.round(weights.education * 100),
      matchedItems: matchedEdu,
      relatedItems: [],
      missingNotes: eduMissing,
    },
  ];

  const totalRawPoints = dimensions.reduce((sum, d) => sum + d.weightedPoints, 0);
  const score = Math.max(0, Math.min(100, Math.round(totalRawPoints)));

  // ---------------------------------------------------
  // Confidence / Coverage Calculation (0–100)
  // ---------------------------------------------------
  let candidateCoverage = 0;
  if (profile.skills.size >= 3) candidateCoverage += 15;
  else if (profile.skills.size > 0) candidateCoverage += 8;
  if (profile.preferredSectors.length > 0 || profile.interests.length > 0) candidateCoverage += 10;
  if (profile.targetRoles.length > 0) candidateCoverage += 10;
  if (profile.preferredLocations.length > 0 || profile.currentLocation) candidateCoverage += 8;
  if (profile.projects.length > 0 || profile.pastCompanies.length > 0 || profile.institutions.length > 0) {
    candidateCoverage += 7;
  }

  let targetCoverage = 0;
  if (target.techStack.size > 0 && target.hiringRoles.length > 0) targetCoverage += 14;
  else if (target.techStack.size > 0 || target.hiringRoles.length > 0) targetCoverage += 8;
  if (target.expertiseTags.size > 0) targetCoverage += 9;
  if (target.priorCompanies.length > 0) targetCoverage += 9;
  if (target.almaMaters.length > 0 || target.educationSummary) targetCoverage += 7;
  if (target.hasContactInfo) targetCoverage += 6;
  if (target.sourcesCount >= 2) targetCoverage += 5;

  const confidenceScore = Math.min(100, candidateCoverage + targetCoverage);
  const confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' =
    confidenceScore >= 75 ? 'HIGH' : confidenceScore >= 50 ? 'MEDIUM' : 'LOW';

  // Recommendation Tier
  let category: MatchCategory;
  if (
    confidenceScore < DEFAULT_MATCH_THRESHOLDS.minConfidenceForHighTier ||
    (profile.skills.size < 2 &&
      profile.interests.length === 0 &&
      profile.preferredSectors.length === 0 &&
      profile.targetRoles.length === 0)
  ) {
    category = 'LOW_INFORMATION';
  } else if (score >= DEFAULT_MATCH_THRESHOLDS.strongMatchMinScore) {
    category = 'STRONG_MATCH';
  } else if (score >= DEFAULT_MATCH_THRESHOLDS.goodMatchMinScore) {
    category = 'GOOD_MATCH';
  } else {
    category = 'POTENTIAL_MATCH';
  }

  // Generate Grounded Human-Readable Reasons (never invented!)
  const reasons: string[] = [];
  if (exactSkills.length > 0) {
    reasons.push(`Exact stack overlap: ${exactSkills.slice(0, 4).join(', ')} at ${target.startupName}`);
  } else if (relatedSkills.length > 0) {
    reasons.push(`Related technical stack: ${relatedSkills.slice(0, 2).join(', ')}`);
  }
  if (matchedIndustries.length > 0) {
    reasons.push(`Matches your interest in ${matchedIndustries[0]}`);
  }
  if (roleAlignmentNote) {
    reasons.push(roleAlignmentNote);
  }
  if (relevantProjects.length > 0) {
    reasons.push(`Your project "${relevantProjects[0]}" aligns with ${target.startupName}'s stack`);
  }
  if (sharedBackgroundNote) {
    reasons.push(sharedBackgroundNote);
  }
  if (locationMatchNote) {
    reasons.push(locationMatchNote);
  }
  if (reasons.length === 0) {
    reasons.push(
      category === 'LOW_INFORMATION'
        ? 'Add more skills, interests, and target roles to compute stronger personalized reasons'
        : `Active ${target.sector} startup in ${target.hqCity} (${target.roleTitle})`,
    );
  }

  return {
    score,
    confidenceScore,
    confidenceLevel,
    category,
    scoreBreakdown: {
      dimensions,
      matchedSkillsExact: exactSkills,
      matchedSkillsRelated: relatedSkills,
      matchedIndustries,
      relevantProjects,
      roleAlignmentNote,
      locationMatchNote,
      sharedBackgroundNote,
    },
    reasons: reasons.slice(0, 5),
    sharedEvidence: evidence,
    missingInfo,
  };
}

export async function recomputeMatchesForUser(
  userId: string,
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS,
): Promise<number> {
  const [profile, founders, existingMatches] = await Promise.all([
    prisma.candidateProfile.findUnique({
      where: { userId },
      include: { skills: true },
    }),
    prisma.founder.findMany({
      include: {
        startup: true,
        experiences: { select: { highlights: true } },
        _count: { select: { sources: true } },
        contacts: { where: { isPrimary: true }, select: { email: true, domain: true } },
      },
    }),
    prisma.match.findMany({
      where: { userId },
      select: { founderId: true, isSaved: true, savedAt: true },
    }),
  ]);

  if (!profile) {
    throw new AppError('Candidate profile not found', 404, 'PROFILE_NOT_FOUND');
  }

  const savedMap = new Map(
    existingMatches.map((m) => [m.founderId, { isSaved: m.isSaved, savedAt: m.savedAt }]),
  );

  const profileFeatures = extractProfileFeatures(profile);
  const now = new Date();

  const operations = founders.map((founder) => {
    const founderFeatures = extractFounderStartupFeatures(founder);
    const result = scoreFounderMatch(profileFeatures, founderFeatures, weights);
    const savedState = savedMap.get(founder.id);

    return prisma.match.upsert({
      where: {
        userId_founderId: { userId, founderId: founder.id },
      },
      update: {
        score: result.score,
        confidenceScore: result.confidenceScore,
        confidenceLevel: result.confidenceLevel,
        category: result.category,
        scoreBreakdown: result.scoreBreakdown as unknown as object,
        reasons: result.reasons,
        sharedEvidence: result.sharedEvidence as unknown as object,
        missingInfo: result.missingInfo,
        computedAt: now,
      },
      create: {
        userId,
        founderId: founder.id,
        score: result.score,
        confidenceScore: result.confidenceScore,
        confidenceLevel: result.confidenceLevel,
        category: result.category,
        scoreBreakdown: result.scoreBreakdown as unknown as object,
        reasons: result.reasons,
        sharedEvidence: result.sharedEvidence as unknown as object,
        missingInfo: result.missingInfo,
        isSaved: savedState?.isSaved ?? false,
        savedAt: savedState?.savedAt ?? null,
        computedAt: now,
      },
    });
  });

  await prisma.$transaction(operations);

  logger.info('Recomputed user matches', { userId, totalMatches: operations.length });
  return operations.length;
}

function mapMatchRowToDTO(row: {
  id: string;
  founderId: string;
  score: number;
  confidenceScore: number;
  confidenceLevel: string;
  category: MatchCategory;
  scoreBreakdown: unknown;
  reasons: string[];
  sharedEvidence: unknown;
  missingInfo: string[];
  isSaved: boolean;
  savedAt: Date | null;
  computedAt: Date;
  founder: {
    id: string;
    firstName: string;
    lastName: string;
    fullName: string;
    roleTitle: string;
    bioSummary: string;
    educationSummary: string | null;
    almaMaters: string[];
    priorCompanies: string[];
    expertiseTags: string[];
    linkedinUrl: string | null;
    xUrl: string | null;
    githubUrl: string | null;
    personalSiteUrl: string | null;
    confidence: FounderSummaryDTO['confidence'];
    startup: {
      id: string;
      name: string;
      slug: string;
      domain: string;
      sector: string;
      stage: StartupStage;
      hqCity: string;
      websiteUrl: string;
    };
    contacts: Array<{
      id: string;
      domain: string;
      email: string | null;
      patternUsed: string | null;
      discoveryMethod: string;
      isPubliclyListed: boolean;
      sourceUrl: string | null;
      confidence: FounderSummaryDTO['confidence'];
      emailConfidence: NonNullable<FounderSummaryDTO['primaryContact']>['emailConfidence'];
      verificationStatus: NonNullable<FounderSummaryDTO['primaryContact']>['verificationStatus'];
      mxValid: boolean | null;
      verifiedAt: Date | null;
      isPrimary: boolean;
    }>;
    _count: { sources: number };
  };
}): MatchDTO {
  const c = row.founder.contacts[0];
  return {
    id: row.id,
    founderId: row.founderId,
    score: row.score,
    confidenceScore: row.confidenceScore,
    confidenceLevel: (row.confidenceLevel as 'HIGH' | 'MEDIUM' | 'LOW') || 'LOW',
    category: row.category,
    reasons: row.reasons,
    scoreBreakdown: row.scoreBreakdown as MatchScoreBreakdownDTO,
    sharedEvidence: Array.isArray(row.sharedEvidence)
      ? (row.sharedEvidence as SharedEvidenceItem[])
      : [],
    missingInfo: row.missingInfo,
    isSaved: row.isSaved,
    savedAt: row.savedAt ? row.savedAt.toISOString() : null,
    computedAt: row.computedAt.toISOString(),
    founder: {
      id: row.founder.id,
      firstName: row.founder.firstName,
      lastName: row.founder.lastName,
      fullName: row.founder.fullName,
      roleTitle: row.founder.roleTitle,
      bioSummary: row.founder.bioSummary,
      educationSummary: row.founder.educationSummary,
      almaMaters: row.founder.almaMaters,
      priorCompanies: row.founder.priorCompanies,
      expertiseTags: row.founder.expertiseTags,
      linkedinUrl: row.founder.linkedinUrl,
      xUrl: row.founder.xUrl,
      githubUrl: row.founder.githubUrl,
      personalSiteUrl: row.founder.personalSiteUrl,
      confidence: row.founder.confidence,
      startup: row.founder.startup,
      primaryContact: c
        ? {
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
            verifications: [],
          }
        : null,
      sourcesCount: row.founder._count.sources,
    },
  };
}

export async function listUserMatches(
  userId: string,
  query: MatchQueryInput,
): Promise<PaginatedResponse<MatchDTO>> {
  const existingCount = await prisma.match.count({ where: { userId } });
  if (existingCount === 0) {
    const foundersCount = await prisma.founder.count();
    if (foundersCount > 0) {
      await recomputeMatchesForUser(userId);
    }
  }

  const where: Prisma.MatchWhereInput = { userId };
  const founderWhere: Prisma.FounderWhereInput = {};
  const startupWhere: Prisma.StartupWhereInput = {};

  if (query.sector) startupWhere.sector = { equals: query.sector, mode: 'insensitive' };
  if (query.location) startupWhere.hqCity = { equals: query.location, mode: 'insensitive' };
  if (query.stage) startupWhere.stage = query.stage;
  if (Object.keys(startupWhere).length > 0) founderWhere.startup = startupWhere;

  if (query.role) founderWhere.roleTitle = { contains: query.role, mode: 'insensitive' };

  if (query.q) {
    founderWhere.OR = [
      { fullName: { contains: query.q, mode: 'insensitive' } },
      { roleTitle: { contains: query.q, mode: 'insensitive' } },
      { startup: { name: { contains: query.q, mode: 'insensitive' } } },
      { startup: { sector: { contains: query.q, mode: 'insensitive' } } },
    ];
  }

  if (Object.keys(founderWhere).length > 0) where.founder = founderWhere;
  if (query.category) where.category = query.category;
  if (query.savedOnly) where.isSaved = true;

  let orderBy: Prisma.MatchOrderByWithRelationInput[] = [
    { score: 'desc' },
    { confidenceScore: 'desc' },
  ];
  if (query.sort === 'confidence_desc') {
    orderBy = [{ confidenceScore: 'desc' }, { score: 'desc' }];
  } else if (query.sort === 'startup_asc') {
    orderBy = [{ founder: { startup: { name: 'asc' } } }, { score: 'desc' }];
  }

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.match.count({ where }),
    prisma.match.findMany({
      where,
      orderBy,
      skip,
      take: query.limit,
      include: {
        founder: {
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
            },
            _count: { select: { sources: true } },
          },
        },
      },
    }),
  ]);

  return {
    items: rows.map(mapMatchRowToDTO),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getUserMatchById(userId: string, matchId: string): Promise<MatchDTO> {
  const row = await prisma.match.findFirst({
    where: { id: matchId, userId },
    include: {
      founder: {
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
          contacts: { where: { isPrimary: true }, take: 1 },
          _count: { select: { sources: true } },
        },
      },
    },
  });

  if (!row) {
    throw new AppError('Match recommendation not found', 404, 'MATCH_NOT_FOUND');
  }

  return mapMatchRowToDTO(row);
}

export async function toggleMatchSaved(
  userId: string,
  matchId: string,
  isSaved: boolean,
): Promise<MatchDTO> {
  const existing = await prisma.match.findFirst({
    where: { id: matchId, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError('Match recommendation not found', 404, 'MATCH_NOT_FOUND');
  }

  await prisma.match.update({
    where: { id: existing.id },
    data: {
      isSaved,
      savedAt: isSaved ? new Date() : null,
    },
  });

  return getUserMatchById(userId, existing.id);
}

export async function getUserMatchStats(userId: string): Promise<MatchStatsDTO> {
  const existingCount = await prisma.match.count({ where: { userId } });
  if (existingCount === 0) {
    const foundersCount = await prisma.founder.count();
    if (foundersCount > 0) {
      await recomputeMatchesForUser(userId);
    }
  }

  const [profile, matches] = await Promise.all([
    prisma.candidateProfile.findUnique({
      where: { userId },
      select: { completenessScore: true },
    }),
    prisma.match.findMany({
      where: { userId },
      select: {
        score: true,
        confidenceScore: true,
        category: true,
        isSaved: true,
        founder: { select: { startup: { select: { sector: true } } } },
      },
    }),
  ]);

  const totalMatches = matches.length;
  const savedCount = matches.filter((m) => m.isSaved).length;
  const averageScore =
    totalMatches > 0
      ? Math.round(matches.reduce((sum, m) => sum + m.score, 0) / totalMatches)
      : 0;
  const averageConfidence =
    totalMatches > 0
      ? Math.round(matches.reduce((sum, m) => sum + m.confidenceScore, 0) / totalMatches)
      : 0;

  const catCounts: Record<MatchCategory, number> = {
    STRONG_MATCH: 0,
    GOOD_MATCH: 0,
    POTENTIAL_MATCH: 0,
    LOW_INFORMATION: 0,
  };
  const sectorStats = new Map<string, { count: number; totalScore: number }>();

  for (const m of matches) {
    catCounts[m.category]++;
    const sec = m.founder.startup.sector;
    const prev = sectorStats.get(sec) ?? { count: 0, totalScore: 0 };
    sectorStats.set(sec, { count: prev.count + 1, totalScore: prev.totalScore + m.score });
  }

  const orderedCategories: MatchCategory[] = [
    'STRONG_MATCH',
    'GOOD_MATCH',
    'POTENTIAL_MATCH',
    'LOW_INFORMATION',
  ];

  return {
    totalMatches,
    savedCount,
    averageScore,
    averageConfidence,
    profileCompleteness: profile?.completenessScore ?? 0,
    byCategory: orderedCategories.map((category) => ({
      category,
      label: MATCH_CATEGORY_LABELS[category],
      count: catCounts[category],
    })),
    topSectors: Array.from(sectorStats.entries())
      .map(([sector, s]) => ({
        sector,
        count: s.count,
        avgScore: Math.round(s.totalScore / s.count),
      }))
      .sort((a, b) => b.avgScore - a.avgScore),
  };
}

