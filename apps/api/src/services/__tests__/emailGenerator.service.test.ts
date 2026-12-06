import { describe, expect, it } from 'vitest';
import {
  composeDeterministicEmail,
  countWords,
  extractPersonalizationEvidence,
  type PersonalizationContext,
} from '../emailGenerator.service.js';
import { enforceSelfOnlyRecipient } from '../mailer.service.js';

function makeContext(overrides: Partial<PersonalizationContext> = {}): PersonalizationContext {
  return {
    candidate: {
      fullName: 'Ananya Verma',
      currentRole: 'Final-year CS Student',
      currentLocation: 'Bengaluru',
      college: 'IIT Madras',
      degree: 'B.Tech CSE',
      skills: ['TypeScript', 'React', 'PostgreSQL', 'Node.js'],
      interests: ['Developer Tools', 'AI & LLM Applications'],
      projects: [
        {
          name: 'TraceFlow',
          description: 'Open-source API latency profiler in TypeScript and PostgreSQL',
          techStack: ['TypeScript', 'PostgreSQL'],
          url: '',
        },
      ],
      pastCompanies: [{ company: 'Razorpay', role: 'SWE Intern', duration: '2025', highlights: '' }],
      linkedinUrl: 'https://linkedin.com/in/ananya',
      githubUrl: 'https://github.com/ananya',
      portfolioUrl: null,
    },
    founder: {
      id: 'founder-1',
      firstName: 'Karan',
      fullName: 'Karan Vaidya',
      roleTitle: 'Co-founder & CTO',
      bioSummary: 'Co-founder & CTO at Composio; ex-Google and Rubrik.',
      educationSummary: 'B.Tech CSE (IIT Bombay)',
      almaMaters: ['IIT Bombay'],
      priorCompanies: ['Google', 'Rubrik'],
      expertiseTags: ['Distributed Systems', 'TypeScript'],
      sources: [{ label: 'Composio Website', url: 'https://composio.dev' }],
      startup: {
        name: 'Composio',
        tagline: 'Tooling, auth, and integration infrastructure for AI agents',
        sector: 'AI & Generative AI',
        hqCity: 'Bengaluru',
        techStack: ['TypeScript', 'Python', 'PostgreSQL', 'Docker'],
        hiringRoles: ['Founding Engineer', 'Backend Engineer'],
        sourceUrl: 'https://composio.dev',
      },
    },
    sharedEvidence: [
      {
        type: 'EXACT_SKILL',
        label: 'Shared skill: TypeScript',
        candidateFact: 'TypeScript',
        founderFact: 'TypeScript',
        isExact: true,
      },
      {
        type: 'PROJECT',
        label: 'Relevant project: TraceFlow',
        candidateFact: 'TraceFlow',
        founderFact: 'TypeScript, PostgreSQL',
        isExact: true,
      },
    ],
    ...overrides,
  };
}

describe('Email Personalization Engine & Safety Guardrails (Unit Tests)', () => {
  it('extracts grounded evidence and explicitly logs excluded unverified details', () => {
    const ctx = makeContext({
      founder: {
        ...makeContext().founder,
        almaMaters: [],
        priorCompanies: [],
      },
    });
    const ev = extractPersonalizationEvidence(ctx);
    expect(ev.explanation.candidateFactsUsed.some((f) => f.includes('TypeScript'))).toBe(true);
    expect(ev.explanation.candidateFactsUsed.some((f) => f.includes('TraceFlow'))).toBe(true);
    expect(ev.explanation.excludedFacts.some((f) => f.includes('Founder education excluded'))).toBe(
      true,
    );
    expect(ev.explanation.isConservativeFallback).toBe(false);
  });

  it('generates natural concise emails across purposes, tones, and lengths without fluff', () => {
    const ctx = makeContext();

    const shortDirect = composeDeterministicEmail(ctx, {
      purpose: 'INTERNSHIP',
      tone: 'CONCISE_DIRECT',
      length: 'SHORT',
    });
    expect(shortDirect.subject).toContain('Composio');
    expect(shortDirect.body).toContain('Hi Karan,');
    expect(shortDirect.body).toContain('TraceFlow');
    expect(shortDirect.body).toContain('Ananya Verma');
    expect(shortDirect.body.toLowerCase()).not.toContain('esteemed organization');
    expect(countWords(shortDirect.body)).toBeGreaterThanOrEqual(65);
    expect(countWords(shortDirect.body)).toBeLessThanOrEqual(150);

    const mediumWarm = composeDeterministicEmail(ctx, {
      purpose: 'BACKEND',
      tone: 'WARM_CONVERSATIONAL',
      length: 'MEDIUM',
    });
    expect(mediumWarm.wordCount).toBeGreaterThan(shortDirect.wordCount);
    expect(mediumWarm.subject).toContain('Backend');
  });

  it('produces a conservative email when candidate and founder share minimal evidence', () => {
    const sparseCtx = makeContext({
      candidate: {
        fullName: 'Riya Sen',
        currentRole: null,
        currentLocation: null,
        college: null,
        degree: null,
        skills: [],
        interests: [],
        projects: [],
        pastCompanies: [],
        linkedinUrl: null,
        githubUrl: null,
        portfolioUrl: null,
      },
      sharedEvidence: [],
    });

    const draft = composeDeterministicEmail(sparseCtx, {
      purpose: 'GENERAL_INTRO',
      tone: 'PROFESSIONAL_NATURAL',
      length: 'SHORT',
    });

    expect(draft.explanation.isConservativeFallback).toBe(true);
    expect(draft.explanation.commonalities).toHaveLength(0);
    expect(draft.body).toContain('Riya Sen');
  });

  it('strictly blocks founder addresses and arbitrary recipient overrides', () => {
    expect(() =>
      enforceSelfOnlyRecipient({
        authenticatedUserTestEmail: 'me@example.in',
        requestedRecipient: 'karan@composio.dev',
        founderKnownEmails: ['karan@composio.dev'],
      }),
    ).toThrow(/real founders is strictly disabled/i);

    expect(() =>
      enforceSelfOnlyRecipient({
        authenticatedUserTestEmail: 'me@example.in',
        requestedRecipient: 'random-other@gmail.com',
        founderKnownEmails: ['karan@composio.dev'],
      }),
    ).toThrow(/Recipient override blocked/i);

    expect(
      enforceSelfOnlyRecipient({
        authenticatedUserTestEmail: 'me@example.in',
        requestedRecipient: 'ME@example.in',
        founderKnownEmails: ['karan@composio.dev'],
      }),
    ).toBe('me@example.in');
  });

  it('uses documented founder experience highlights cleanly in MEDIUM drafts without inventing facts', () => {
    const ctx = makeContext();
    ctx.founder.experiences = [
      {
        title: 'Co-founder & CTO',
        organization: 'Composio',
        highlights: 'Architecting deterministic tool-execution sandboxes for AI agents',
      },
    ];

    const draft = composeDeterministicEmail(ctx, {
      purpose: 'BACKEND',
      tone: 'CONCISE_DIRECT',
      length: 'MEDIUM',
    });

    expect(
      draft.explanation.founderFactsUsed.some((f) =>
        f.includes('Architecting deterministic tool-execution sandboxes'),
      ),
    ).toBe(true);
    expect(draft.body).toContain('deterministic tool-execution sandboxes');
  });
});

