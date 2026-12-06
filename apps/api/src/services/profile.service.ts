import type {
  CandidateProfileDTO,
  EducationItem,
  PastCompanyItem,
  ProjectItem,
  UpdateCandidateProfileInput,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { recomputeMatchesForUser } from './matching.service.js';

function normalizeSkillKey(skill: string): string {
  return skill.trim().toLowerCase().replace(/\s+/g, ' ');
}

function classifySkillCategory(skill: string): string {
  const s = skill.toLowerCase();
  if (
    ['typescript', 'javascript', 'python', 'go', 'golang', 'java', 'c++', 'rust', 'sql', 'ruby', 'kotlin', 'swift'].includes(s)
  ) {
    return 'LANGUAGE';
  }
  if (
    ['react', 'next.js', 'nextjs', 'node.js', 'nodejs', 'express', 'fastapi', 'django', 'spring', 'tailwind', 'prisma', 'graphql', 'vite'].includes(s)
  ) {
    return 'FRAMEWORK';
  }
  if (
    ['postgresql', 'postgres', 'mongodb', 'redis', 'docker', 'kubernetes', 'aws', 'gcp', 'git', 'terraform', 'linux'].includes(s)
  ) {
    return 'TOOL';
  }
  if (
    ['llm', 'ai', 'machine learning', 'ml', 'nlp', 'rag', 'fintech', 'payments', 'saas', 'devtools', 'product management', 'growth'].includes(s)
  ) {
    return 'DOMAIN';
  }
  return 'GENERAL';
}

export function computeCompletenessScore(data: {
  fullName?: string | null;
  currentLocation?: string | null;
  college?: string | null;
  degree?: string | null;
  currentRole?: string | null;
  summary?: string | null;
  skillsCount: number;
  interestsCount: number;
  targetRolesCount: number;
  preferredSectorsCount: number;
  pastCompaniesCount: number;
  projectsCount: number;
}): number {
  let score = 0;
  if (data.fullName) score += 10;
  if (data.currentLocation) score += 8;
  if (data.college || data.degree) score += 12;
  if (data.currentRole) score += 8;
  if (data.summary && data.summary.trim().length >= 20) score += 12;
  if (data.skillsCount >= 3) score += 16;
  else if (data.skillsCount > 0) score += 8;
  if (data.interestsCount > 0) score += 10;
  if (data.targetRolesCount > 0) score += 8;
  if (data.preferredSectorsCount > 0) score += 8;
  if (data.pastCompaniesCount > 0 || data.projectsCount > 0) score += 8;
  return Math.min(100, score);
}

function mapProfileToDTO(
  user: { id: string; fullName: string; email: string; testEmail: string },
  profile: {
    id: string;
    userId: string;
    phone: string | null;
    currentLocation: string | null;
    college: string | null;
    degree: string | null;
    graduationYear: number | null;
    currentRole: string | null;
    yearsOfExperience: number | null;
    headline: string | null;
    summary: string | null;
    education: unknown;
    pastCompanies: unknown;
    projects: unknown;
    interests: string[];
    targetRoles: string[];
    preferredSectors: string[];
    preferredStages: string[];
    preferredLocations: string[];
    linkedinUrl: string | null;
    githubUrl: string | null;
    portfolioUrl: string | null;
    completenessScore: number;
    onboardingCompleted: boolean;
    updatedAt: Date;
    skills: Array<{ id: string; name: string; category: string; source: string }>;
  },
): CandidateProfileDTO {
  return {
    id: profile.id,
    userId: profile.userId,
    fullName: user.fullName,
    email: user.email,
    testEmail: user.testEmail,
    phone: profile.phone,
    currentLocation: profile.currentLocation,
    college: profile.college,
    degree: profile.degree,
    graduationYear: profile.graduationYear,
    currentRole: profile.currentRole,
    yearsOfExperience: profile.yearsOfExperience,
    headline: profile.headline,
    summary: profile.summary,
    education: Array.isArray(profile.education) ? (profile.education as EducationItem[]) : [],
    pastCompanies: Array.isArray(profile.pastCompanies)
      ? (profile.pastCompanies as PastCompanyItem[])
      : [],
    projects: Array.isArray(profile.projects) ? (profile.projects as ProjectItem[]) : [],
    skills: profile.skills,
    interests: profile.interests,
    targetRoles: profile.targetRoles,
    preferredSectors: profile.preferredSectors,
    preferredStages: profile.preferredStages,
    preferredLocations: profile.preferredLocations,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
    completenessScore: profile.completenessScore,
    onboardingCompleted: profile.onboardingCompleted,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export async function getCandidateProfile(userId: string): Promise<CandidateProfileDTO> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true, testEmail: true },
  });
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  let profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    include: { skills: { orderBy: { name: 'asc' } } },
  });

  if (!profile) {
    profile = await prisma.candidateProfile.create({
      data: { userId, completenessScore: 10 },
      include: { skills: { orderBy: { name: 'asc' } } },
    });
  }

  return mapProfileToDTO(user, profile);
}

export async function updateCandidateProfile(
  userId: string,
  input: UpdateCandidateProfileInput,
): Promise<CandidateProfileDTO> {
  const existingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true, testEmail: true },
  });
  if (!existingUser) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.testEmail !== undefined ? { testEmail: input.testEmail } : {}),
      },
      select: { id: true, fullName: true, email: true, testEmail: true },
    });

    let profile = await tx.candidateProfile.findUnique({
      where: { userId },
      include: { skills: true },
    });

    if (!profile) {
      profile = await tx.candidateProfile.create({
        data: { userId },
        include: { skills: true },
      });
    }

    // Sync top-level college/degree/graduationYear with education array cleanly
    let nextEducation = Array.isArray(profile.education)
      ? (profile.education as EducationItem[])
      : [];
    if (input.education !== undefined) {
      nextEducation = input.education;
    }

    const nextCollege =
      input.college !== undefined
        ? input.college
        : (nextEducation[0]?.institution ?? profile.college);
    const nextDegree =
      input.degree !== undefined ? input.degree : (nextEducation[0]?.degree ?? profile.degree);
    const nextGradYear =
      input.graduationYear !== undefined
        ? input.graduationYear
        : (nextEducation[0]?.graduationYear ?? profile.graduationYear);

    if (
      (input.college !== undefined ||
        input.degree !== undefined ||
        input.graduationYear !== undefined) &&
      input.education === undefined &&
      nextCollege
    ) {
      const rest = nextEducation.slice(1);
      nextEducation = [
        {
          institution: nextCollege,
          degree: nextDegree ?? '',
          field: nextEducation[0]?.field ?? '',
          graduationYear: nextGradYear ?? null,
        },
        ...rest,
      ];
    }

    if (input.skills !== undefined) {
      await tx.candidateSkill.deleteMany({ where: { profileId: profile.id } });
      const deduped = new Map<string, string>();
      for (const rawSkill of input.skills) {
        const trimmed = rawSkill.trim();
        if (!trimmed) continue;
        const key = normalizeSkillKey(trimmed);
        if (!deduped.has(key)) deduped.set(key, trimmed);
      }

      if (deduped.size > 0) {
        await tx.candidateSkill.createMany({
          data: Array.from(deduped.entries()).map(([normalizedName, name]) => ({
            profileId: profile!.id,
            name,
            normalizedName,
            category: classifySkillCategory(name),
            source: 'MANUAL',
          })),
        });
      }
    }

    const skillsCount =
      input.skills !== undefined ? new Set(input.skills.map(normalizeSkillKey)).size : profile.skills.length;
    const nextPastCompanies =
      input.pastCompanies !== undefined
        ? input.pastCompanies
        : ((profile.pastCompanies as PastCompanyItem[]) ?? []);
    const nextProjects =
      input.projects !== undefined ? input.projects : ((profile.projects as ProjectItem[]) ?? []);
    const nextInterests = input.interests ?? profile.interests;
    const nextTargetRoles = input.targetRoles ?? profile.targetRoles;
    const nextPreferredSectors = input.preferredSectors ?? profile.preferredSectors;

    const completenessScore = computeCompletenessScore({
      fullName: user.fullName,
      currentLocation:
        input.currentLocation !== undefined ? input.currentLocation : profile.currentLocation,
      college: nextCollege,
      degree: nextDegree,
      currentRole: input.currentRole !== undefined ? input.currentRole : profile.currentRole,
      summary: input.summary !== undefined ? input.summary : profile.summary,
      skillsCount,
      interestsCount: nextInterests.length,
      targetRolesCount: nextTargetRoles.length,
      preferredSectorsCount: nextPreferredSectors.length,
      pastCompaniesCount: nextPastCompanies.length,
      projectsCount: nextProjects.length,
    });

    const savedProfile = await tx.candidateProfile.update({
      where: { id: profile.id },
      data: {
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.currentLocation !== undefined
          ? { currentLocation: input.currentLocation || null }
          : {}),
        college: nextCollege || null,
        degree: nextDegree || null,
        graduationYear: nextGradYear ?? null,
        ...(input.currentRole !== undefined ? { currentRole: input.currentRole || null } : {}),
        ...(input.yearsOfExperience !== undefined
          ? { yearsOfExperience: input.yearsOfExperience }
          : {}),
        ...(input.headline !== undefined ? { headline: input.headline || null } : {}),
        ...(input.summary !== undefined ? { summary: input.summary || null } : {}),
        education: nextEducation as unknown as object,
        ...(input.pastCompanies !== undefined
          ? { pastCompanies: input.pastCompanies as unknown as object }
          : {}),
        ...(input.projects !== undefined ? { projects: input.projects as unknown as object } : {}),
        ...(input.interests !== undefined ? { interests: input.interests } : {}),
        ...(input.targetRoles !== undefined ? { targetRoles: input.targetRoles } : {}),
        ...(input.preferredSectors !== undefined
          ? { preferredSectors: input.preferredSectors }
          : {}),
        ...(input.preferredStages !== undefined ? { preferredStages: input.preferredStages } : {}),
        ...(input.preferredLocations !== undefined
          ? { preferredLocations: input.preferredLocations }
          : {}),
        ...(input.linkedinUrl !== undefined ? { linkedinUrl: input.linkedinUrl || null } : {}),
        ...(input.githubUrl !== undefined ? { githubUrl: input.githubUrl || null } : {}),
        ...(input.portfolioUrl !== undefined ? { portfolioUrl: input.portfolioUrl || null } : {}),
        ...(input.onboardingCompleted !== undefined
          ? { onboardingCompleted: input.onboardingCompleted }
          : {}),
        completenessScore,
      },
      include: { skills: { orderBy: { name: 'asc' } } },
    });

    return { user, savedProfile };
  });

  logger.info('Candidate profile updated', {
    userId,
    completenessScore: updated.savedProfile.completenessScore,
  });

  // Refresh personalized founder matches whenever candidate background changes
  await recomputeMatchesForUser(userId);

  return mapProfileToDTO(updated.user, updated.savedProfile);
}

