import { describe, expect, it } from 'vitest';
import { DEFAULT_MATCH_WEIGHTS } from '@founderreach/shared';
import {
  extractFounderStartupFeatures,
  extractProfileFeatures,
  scoreFounderMatch,
} from '../matching.service.js';

function makeTarget(overrides: Partial<Parameters<typeof extractFounderStartupFeatures>[0]> = {}) {
  return extractFounderStartupFeatures({
    id: 'founder-1',
    fullName: 'Test Founder',
    roleTitle: 'Co-founder & CTO',
    educationSummary: 'B.Tech CSE (IIT Bombay)',
    almaMaters: ['IIT Bombay'],
    priorCompanies: ['Rubrik'],
    expertiseTags: ['Distributed Systems', 'LLM'],
    contacts: [{ email: 'test@startup.in', domain: 'startup.in' }],
    startup: {
      id: 'startup-1',
      name: 'TestAI',
      sector: 'AI & Generative AI',
      subSectors: ['Agent Infrastructure'],
      stage: 'SERIES_A',
      hqCity: 'Bengaluru',
      indiaPresence: 'Bengaluru HQ',
      techStack: ['TypeScript', 'Python', 'PostgreSQL', 'Docker'],
      hiringRoles: ['Founding Engineer', 'Backend Engineer'],
    },
    ...overrides,
  });
}

describe('Explainable Matching Engine (Unit Tests)', () => {
  it('computes exact vs related skill matches, industry, role, location, and alumni deterministically', () => {
    const profile = extractProfileFeatures({
      currentLocation: 'Bengaluru',
      college: 'IIT Bombay',
      degree: 'B.Tech CSE',
      currentRole: 'Backend Engineer',
      yearsOfExperience: 2,
      summary: 'Built TypeScript and LLM systems',
      education: [{ institution: 'IIT Bombay', degree: 'B.Tech', field: 'CSE', graduationYear: 2024 }],
      pastCompanies: [{ company: 'Rubrik', role: 'SWE Intern', duration: '2024', highlights: '' }],
      projects: [
        {
          name: 'AgentRouter',
          description: 'LLM tool router in TypeScript and PostgreSQL',
          techStack: ['TypeScript', 'PostgreSQL'],
          url: '',
        },
      ],
      interests: ['AI & LLM Applications'],
      targetRoles: ['Backend Engineer'],
      preferredSectors: ['AI & Generative AI'],
      preferredLocations: ['Bengaluru'],
      skills: [
        { name: 'TypeScript', normalizedName: 'typescript' },
        { name: 'PostgreSQL', normalizedName: 'postgresql' },
        { name: 'Kubernetes', normalizedName: 'kubernetes' }, // related to Docker
      ],
    });

    const target = makeTarget();
    const result1 = scoreFounderMatch(profile, target, DEFAULT_MATCH_WEIGHTS);
    const result2 = scoreFounderMatch(profile, target, DEFAULT_MATCH_WEIGHTS);

    expect(result1).toEqual(result2); // Reproducibility
    expect(result1.score).toBeGreaterThanOrEqual(75);
    expect(result1.category).toBe('STRONG_MATCH');
    expect(result1.confidenceLevel).toBe('HIGH');
    expect(result1.scoreBreakdown.matchedSkillsExact).toEqual(
      expect.arrayContaining(['TypeScript', 'PostgreSQL']),
    );
    expect(result1.scoreBreakdown.matchedSkillsRelated.some((s) => s.includes('Docker'))).toBe(true);
    expect(result1.scoreBreakdown.sharedBackgroundNote).toContain('Rubrik');
    expect(result1.scoreBreakdown.sharedBackgroundNote).toContain('IIT Bombay');
    expect(result1.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it('awards 0 points for missing information and classifies sparse profiles as LOW_INFORMATION', () => {
    const emptyProfile = extractProfileFeatures({
      currentLocation: null,
      college: null,
      degree: null,
      currentRole: null,
      yearsOfExperience: null,
      summary: null,
      education: [],
      pastCompanies: [],
      projects: [],
      interests: [],
      targetRoles: [],
      preferredSectors: [],
      preferredLocations: [],
      skills: [],
    });

    const target = makeTarget({
      almaMaters: [],
      educationSummary: null,
      priorCompanies: [],
    });

    const result = scoreFounderMatch(emptyProfile, target);

    expect(result.score).toBe(0);
    expect(result.category).toBe('LOW_INFORMATION');
    expect(result.confidenceLevel).toBe('LOW');
    expect(result.missingInfo.length).toBeGreaterThanOrEqual(5);
  });

  it('respects custom configurable weights', () => {
    const profile = extractProfileFeatures({
      currentLocation: 'Mumbai',
      college: null,
      degree: null,
      currentRole: null,
      yearsOfExperience: 0,
      summary: null,
      education: [],
      pastCompanies: [],
      projects: [],
      interests: [],
      targetRoles: [],
      preferredSectors: [],
      preferredLocations: ['Bengaluru'],
      skills: [{ name: 'TypeScript', normalizedName: 'typescript' }],
    });

    const target = makeTarget();
    const locationHeavy = scoreFounderMatch(profile, target, {
      skills: 0.1,
      industry: 0.1,
      role: 0.1,
      experience: 0.05,
      location: 0.6,
      education: 0.05,
    });
    const defaultScored = scoreFounderMatch(profile, target, DEFAULT_MATCH_WEIGHTS);

    expect(locationHeavy.score).toBeGreaterThan(defaultScored.score);
  });

  it('requires an actual email (not merely a startup domain) for hasContactInfo coverage', () => {
    const withEmail = makeTarget({ contacts: [{ email: 'karan@composio.dev', domain: 'composio.dev' }] });
    const withoutEmail = makeTarget({ contacts: [{ email: null, domain: 'razorpay.com' }] });

    expect(withEmail.hasContactInfo).toBe(true);
    expect(withoutEmail.hasContactInfo).toBe(false);
  });
});

