import type {
  EmailExplanationDTO,
  EmailLength,
  EmailPurpose,
  EmailTone,
  PastCompanyItem,
  ProjectItem,
  SharedEvidenceItem,
} from '@founderreach/shared';
import { generateWithOllama } from './ollama.service.js';

export interface PersonalizationContext {
  candidate: {
    fullName: string;
    currentRole: string | null;
    currentLocation: string | null;
    college: string | null;
    degree: string | null;
    skills: string[];
    interests: string[];
    projects: ProjectItem[];
    pastCompanies: PastCompanyItem[];
    linkedinUrl: string | null;
    githubUrl: string | null;
    portfolioUrl: string | null;
  };
  founder: {
    id: string;
    firstName: string;
    fullName: string;
    roleTitle: string;
    bioSummary: string;
    educationSummary: string | null;
    almaMaters: string[];
    priorCompanies: string[];
    expertiseTags: string[];
    experiences?: Array<{ title: string; organization: string; highlights: string | null }>;
  sources: Array<{ label: string; url: string }>;
    startup: {
      name: string;
      tagline: string;
      sector: string;
      hqCity: string;
      techStack: string[];
      hiringRoles: string[];
      sourceUrl: string;
    };
  };
  sharedEvidence: SharedEvidenceItem[];
}

export interface GeneratedEmailOutput {
  subject: string;
  body: string;
  wordCount: number;
  evidenceUsed: SharedEvidenceItem[];
  explanation: EmailExplanationDTO;
  generationMode: 'DETERMINISTIC' | 'OLLAMA_REFINED';
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function extractPersonalizationEvidence(ctx: PersonalizationContext): {
  explanation: EmailExplanationDTO;
  evidenceUsed: SharedEvidenceItem[];
  selectedProject: ProjectItem | null;
  selectedCompany: PastCompanyItem | null;
  selectedSkills: string[];
} {
  const candidateFactsUsed: string[] = [];
  const founderFactsUsed: string[] = [];
  const excludedFacts: string[] = [];

  // Prioritize shared skills & projects first
  const exactSkillEv = ctx.sharedEvidence.filter((e) => e.type === 'EXACT_SKILL');
  const relatedSkillEv = ctx.sharedEvidence.filter((e) => e.type === 'RELATED_SKILL');
  const projectEv = ctx.sharedEvidence.filter((e) => e.type === 'PROJECT');
  const companyEv = ctx.sharedEvidence.filter((e) => e.type === 'COMPANY');
  const eduEv = ctx.sharedEvidence.filter((e) => e.type === 'EDUCATION');
  const industryEv = ctx.sharedEvidence.filter((e) => e.type === 'INDUSTRY');

  const selectedSkills = [
    ...exactSkillEv.map((e) => e.candidateFact),
    ...relatedSkillEv.map((e) => e.candidateFact),
  ];
  const fallbackSkills =
    selectedSkills.length > 0 ? Array.from(new Set(selectedSkills)).slice(0, 4) : ctx.candidate.skills.slice(0, 3);

  if (fallbackSkills.length > 0) {
    candidateFactsUsed.push(`Technical skills: ${fallbackSkills.join(', ')}`);
  } else {
    excludedFacts.push('Candidate technical skills excluded (not provided in profile)');
  }

  const matchedProjectName = projectEv[0]?.candidateFact;
  const selectedProject =
    ctx.candidate.projects.find((p) => p.name === matchedProjectName) ??
    ctx.candidate.projects[0] ??
    null;
  if (selectedProject) {
    candidateFactsUsed.push(`Project: ${selectedProject.name}`);
  } else {
    excludedFacts.push('Candidate project references excluded (no projects listed)');
  }

  const matchedCompanyName = companyEv[0]?.candidateFact;
  const selectedCompany =
    ctx.candidate.pastCompanies.find((c) => matchedCompanyName?.includes(c.company)) ??
    ctx.candidate.pastCompanies[0] ??
    null;
  if (selectedCompany) {
    candidateFactsUsed.push(
      `Experience: ${selectedCompany.role ? `${selectedCompany.role} at ` : ''}${selectedCompany.company}`,
    );
  } else {
    excludedFacts.push('Candidate prior company experience excluded (none listed)');
  }

  if (ctx.candidate.college) {
    candidateFactsUsed.push(
      `Education: ${ctx.candidate.degree ? `${ctx.candidate.degree}, ` : ''}${ctx.candidate.college}`,
    );
  } else {
    excludedFacts.push('Candidate education excluded (not provided)');
  }

  // Founder facts (strictly from DB)
  founderFactsUsed.push(
    `Role: ${ctx.founder.roleTitle} at ${ctx.founder.startup.name} (${ctx.founder.startup.sector}, ${ctx.founder.startup.hqCity})`,
  );
  founderFactsUsed.push(`Product focus: ${ctx.founder.startup.tagline}`);

  if (ctx.founder.priorCompanies.length > 0) {
    founderFactsUsed.push(`Founder background: ${ctx.founder.priorCompanies.slice(0, 3).join(', ')}`);
  } else {
    excludedFacts.push('Founder prior company history excluded (not publicly sourced)');
  }

  const documentedHighlight = ctx.founder.experiences?.find((e) => Boolean(e.highlights))?.highlights ?? null;
  if (documentedHighlight) {
    founderFactsUsed.push(`Documented founder work: ${documentedHighlight}`);
  }

  if (ctx.founder.almaMaters.length > 0) {
    founderFactsUsed.push(`Founder alma mater: ${ctx.founder.almaMaters.join(', ')}`);
  } else {
    excludedFacts.push('Founder education excluded (not publicly sourced)');
  }

  // Never invent unverified funding or open headcount claims
  excludedFacts.push('Unverified funding metrics, private email guesses, and unconfirmed headcount excluded');

  const commonalities = Array.from(
    new Set(
      [...exactSkillEv, ...projectEv, ...companyEv, ...eduEv, ...industryEv, ...relatedSkillEv].map(
        (e) => e.label,
      ),
    ),
  );

  const sourceMap = new Map<string, string>();
  sourceMap.set(`${ctx.founder.startup.name} Official`, ctx.founder.startup.sourceUrl);
  for (const s of ctx.founder.sources) {
    sourceMap.set(s.label, s.url);
  }
  const sourceReferences = Array.from(sourceMap.entries()).map(([label, url]) => ({ label, url }));

  const isConservativeFallback = commonalities.length === 0;

  return {
    explanation: {
      candidateFactsUsed,
      founderFactsUsed,
      commonalities,
      sourceReferences,
      excludedFacts,
      isConservativeFallback,
    },
    evidenceUsed: ctx.sharedEvidence,
    selectedProject,
    selectedCompany,
    selectedSkills: fallbackSkills,
  };
}

function buildPurposePhrase(purpose: EmailPurpose, startupName: string): string {
  switch (purpose) {
    case 'INTERNSHIP':
      return `an engineering internship with the ${startupName} team`;
    case 'FULLSTACK':
      return `full-stack engineering opportunities at ${startupName}`;
    case 'BACKEND':
      return `backend and systems engineering work at ${startupName}`;
    case 'AIML':
      return `AI/ML engineering work at ${startupName}`;
    case 'GENERAL_INTRO':
    default:
      return `connecting and learning whether my background could be useful to ${startupName}`;
  }
}

function buildSubject(
  ctx: PersonalizationContext,
  purpose: EmailPurpose,
  selectedSkills: string[],
): string {
  const skillHook = selectedSkills.slice(0, 2).join(' & ');
  const company = ctx.founder.startup.name;

  switch (purpose) {
    case 'INTERNSHIP':
      return skillHook
        ? `Internship inquiry — ${skillHook} builder interested in ${company}`
        : `Engineering internship inquiry — ${company}`;
    case 'FULLSTACK':
      return skillHook
        ? `Full-stack engineer (${skillHook}) — ${company}`
        : `Full-stack engineering outreach — ${company}`;
    case 'BACKEND':
      return skillHook
        ? `Backend systems (${skillHook}) — ${company}`
        : `Backend engineering outreach — ${company}`;
    case 'AIML':
      return skillHook
        ? `AI/ML builder (${skillHook}) — ${company}`
        : `AI/ML engineering outreach — ${company}`;
    case 'GENERAL_INTRO':
    default:
      return `Quick note from a ${ctx.candidate.currentLocation || 'India-based'} builder — ${company}`;
  }
}

export function composeDeterministicEmail(
  ctx: PersonalizationContext,
  options: { purpose: EmailPurpose; tone: EmailTone; length: EmailLength },
): GeneratedEmailOutput {
  const { explanation, evidenceUsed, selectedProject, selectedCompany, selectedSkills } =
    extractPersonalizationEvidence(ctx);

  const documentedHighlight = ctx.founder.experiences?.find((e) => Boolean(e.highlights))?.highlights ?? null;

  const subject = buildSubject(ctx, options.purpose, selectedSkills);
  const greeting = `Hi ${ctx.founder.firstName},`;

  const startup = ctx.founder.startup;
  const taglineClean = startup.tagline.charAt(0).toLowerCase() + startup.tagline.slice(1);

  // 1. Opening anchored in real startup / founder context
  let opening: string;
  const sharedCompany = evidenceUsed.find((e) => e.type === 'COMPANY');
  const sharedEdu = evidenceUsed.find((e) => e.type === 'EDUCATION');

  if (options.tone === 'WARM_CONVERSATIONAL') {
    opening = `I've been following ${startup.name}'s work on ${taglineClean}.`;
  } else if (options.tone === 'PROFESSIONAL_NATURAL') {
    opening = `I'm reaching out after reading about ${startup.name}'s focus on ${taglineClean}.`;
  } else {
    opening = `I came across ${startup.name}'s work on ${taglineClean} while researching ${startup.sector} teams in ${startup.hqCity}.`;
  }

  if (documentedHighlight && options.length === 'MEDIUM') {
    const cleanHighlight = documentedHighlight.replace(/\.$/, '');
    opening += ` In particular, your work as ${ctx.founder.roleTitle} on ${cleanHighlight.charAt(0).toLowerCase()}${cleanHighlight.slice(1)} stood out.`;
  }

  if (sharedCompany) {
    opening += ` Seeing that you also spent time at ${sharedCompany.candidateFact.split(' at ').pop()}, your perspective on building here stood out.`;
  } else if (sharedEdu) {
    opening += ` As a fellow ${sharedEdu.founderFact} student/alum, it's encouraging to see teams like yours building from India.`;
  }

  // 2. Concise candidate introduction strictly grounded in real facts
  const introParts: string[] = [];
  if (ctx.candidate.currentRole && ctx.candidate.college) {
    introParts.push(`I'm currently a ${ctx.candidate.currentRole} from ${ctx.candidate.college}`);
  } else if (ctx.candidate.currentRole) {
    introParts.push(`I'm a ${ctx.candidate.currentRole}`);
  } else if (ctx.candidate.college) {
    introParts.push(
      `I'm studying ${ctx.candidate.degree || 'engineering'} at ${ctx.candidate.college}`,
    );
  } else {
    introParts.push(`I'm an early-career software builder`);
  }

  if (selectedSkills.length > 0) {
    introParts.push(`working primarily with ${selectedSkills.join(', ')}`);
  }

  let candidateParagraph = `${introParts.join(', ')}.`;

  if (selectedProject) {
    const projDesc = selectedProject.description
      ? ` (${selectedProject.description.replace(/\.$/, '')})`
      : '';
    candidateParagraph += ` Recently I built ${selectedProject.name}${projDesc}.`;
  } else if (selectedCompany && !sharedCompany) {
    candidateParagraph += ` Previously I worked at ${selectedCompany.company}${selectedCompany.role ? ` as ${selectedCompany.role}` : ''}.`;
  }

  if (options.length === 'MEDIUM') {
    const exactTechOverlap = evidenceUsed
      .filter((e) => e.type === 'EXACT_SKILL')
      .map((e) => e.founderFact)
      .slice(0, 3);
    if (exactTechOverlap.length > 0) {
      candidateParagraph += ` That overlaps directly with ${startup.name}'s stack around ${exactTechOverlap.join(', ')}.`;
    } else if (ctx.founder.expertiseTags.length > 0 && !explanation.isConservativeFallback) {
      candidateParagraph += ` Your focus on ${ctx.founder.expertiseTags.slice(0, 2).join(' and ')} aligns closely with the problems I want to work on.`;
    }
  }

  // 3. Reason for reaching out + low-pressure close
  const purposePhrase = buildPurposePhrase(options.purpose, startup.name);
  const askLine =
    options.tone === 'CONCISE_DIRECT'
      ? `I'm exploring ${purposePhrase} and would value 10 minutes if you're open to a quick chat—no worries at all if bandwidth is tight.`
      : `I'm reaching out to explore ${purposePhrase}. If it's helpful, I'd be glad to send over a concise note on how I could contribute, or jump on a brief call whenever convenient.`;

  // 4. Signature
  const links = [ctx.candidate.githubUrl, ctx.candidate.linkedinUrl, ctx.candidate.portfolioUrl]
    .filter(Boolean)
    .slice(0, 2);
  const signatureLines = [
    options.tone === 'WARM_CONVERSATIONAL' ? 'Best,' : 'Regards,',
    ctx.candidate.fullName,
    ...(links.length > 0 ? [links.join(' | ')] : []),
  ];

  const body = [greeting, opening, candidateParagraph, askLine, signatureLines.join('\n')].join(
    '\n\n',
  );

  return {
    subject,
    body,
    wordCount: countWords(body),
    evidenceUsed,
    explanation,
    generationMode: 'DETERMINISTIC',
  };
}

const FORBIDDEN_FLUFF = [
  'esteemed organization',
  'i hope this email finds you well',
  'synergy',
  'dream company',
  'humble request',
];

export async function generatePersonalizedEmail(
  ctx: PersonalizationContext,
  options: {
    purpose: EmailPurpose;
    tone: EmailTone;
    length: EmailLength;
    useLocalAi?: boolean;
  },
): Promise<GeneratedEmailOutput> {
  const baseline = composeDeterministicEmail(ctx, options);

  if (!options.useLocalAi) {
    return baseline;
  }

  const targetRange = options.length === 'SHORT' ? '80-115 words' : '115-150 words';
  const prompt = `You are editing a founder cold email for clarity and natural human tone.
STRICT RULES:
- Use ONLY facts present in the verified draft and evidence list below.
- Do NOT invent any achievements, funding, hiring status, or shared background.
- Keep body between ${targetRange}.
- Tone: ${options.tone}. Purpose: ${options.purpose}.
- Return ONLY JSON: {"subject": "...", "body": "..."}.

Verified Candidate Facts: ${baseline.explanation.candidateFactsUsed.join('; ')}
Verified Founder Facts: ${baseline.explanation.founderFactsUsed.join('; ')}
Commonalities: ${baseline.explanation.commonalities.join('; ') || 'None — keep conservative'}

Draft Subject: ${baseline.subject}
Draft Body:
${baseline.body}`;

  const aiRaw = await generateWithOllama(prompt, 4500);
  if (!aiRaw) {
    return baseline;
  }

  try {
    const match = aiRaw.match(/\{[\s\S]*\}/);
    if (!match) return baseline;
    const parsed = JSON.parse(match[0]) as { subject?: string; body?: string };
    if (
      typeof parsed.subject === 'string' &&
      typeof parsed.body === 'string' &&
      parsed.subject.trim().length >= 5 &&
      parsed.body.trim().length >= 80
    ) {
      const wc = countWords(parsed.body);
      const lower = parsed.body.toLowerCase();
      const hasFluff = FORBIDDEN_FLUFF.some((phrase) => lower.includes(phrase));
      if (!hasFluff && wc >= 55 && wc <= 185) {
        return {
          ...baseline,
          subject: parsed.subject.trim().slice(0, 200),
          body: parsed.body.trim(),
          wordCount: wc,
          generationMode: 'OLLAMA_REFINED',
        };
      }
    }
  } catch {
    // Malformed LLM output falls back cleanly to deterministic draft
  }

  return baseline;
}

