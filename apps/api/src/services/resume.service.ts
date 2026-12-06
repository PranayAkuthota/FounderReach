import { createRequire } from 'node:module';
import type {
  EducationItem,
  FieldExtractionConfidence,
  PastCompanyItem,
  ProjectItem,
  ResumeExtractionResult,
} from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateWithOllama } from './ollama.service.js';

const require = createRequire(import.meta.url);
// Import internal parser implementation directly to avoid pdf-parse's debug file read on index load
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer,
) => Promise<{ text: string; numpages: number }>;

const KNOWN_SKILLS: string[] = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Go',
  'Java',
  'C++',
  'Rust',
  'SQL',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'FastAPI',
  'Django',
  'Flask',
  'Spring Boot',
  'Tailwind CSS',
  'Prisma',
  'PostgreSQL',
  'MongoDB',
  'Redis',
  'GraphQL',
  'REST API',
  'Docker',
  'Kubernetes',
  'AWS',
  'GCP',
  'Azure',
  'Git',
  'Linux',
  'CI/CD',
  'Terraform',
  'Machine Learning',
  'Deep Learning',
  'NLP',
  'LLM',
  'RAG',
  'LangChain',
  'PyTorch',
  'TensorFlow',
  'Scikit-learn',
  'Pandas',
  'NumPy',
  'Data Engineering',
  'Spark',
  'Kafka',
  'Figma',
  'Product Management',
  'Growth',
  'Analytics',
  'System Design',
  'Microservices',
  'React Native',
  'Flutter',
  'Swift',
  'Kotlin',
  'HTML',
  'CSS',
  'Vite',
  'Vitest',
  'Jest',
  'Playwright',
];

const INDIAN_CITIES = [
  'Bengaluru',
  'Bangalore',
  'Mumbai',
  'Delhi',
  'New Delhi',
  'Gurugram',
  'Gurgaon',
  'Noida',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Chandigarh',
  'Indore',
];

const DOMAIN_INTERESTS: Array<{ keyword: RegExp; label: string }> = [
  { keyword: /\b(ai|artificial intelligence|llm|generative ai|agents?)\b/i, label: 'AI & LLM Applications' },
  { keyword: /\b(fintech|payments?|upi|lending|wealth|banking)\b/i, label: 'Fintech' },
  { keyword: /\b(devtools?|developer tools?|sdk|cli|observability|infra)\b/i, label: 'Developer Tools' },
  { keyword: /\b(saas|b2b|workflow automation|enterprise)\b/i, label: 'B2B SaaS' },
  { keyword: /\b(consumer|social|commerce|d2c|marketplace)\b/i, label: 'Consumer Tech' },
  { keyword: /\b(healthtech|healthcare|biotech|medtech)\b/i, label: 'HealthTech' },
  { keyword: /\b(edtech|learning|education|upskilling)\b/i, label: 'EdTech' },
  { keyword: /\b(climate|ev|mobility|clean ?tech|energy)\b/i, label: 'Climate & Mobility' },
];

export function validatePdfBuffer(buffer: Buffer): void {
  if (!buffer || buffer.length === 0) {
    throw new AppError('Uploaded PDF file is empty', 400, 'EMPTY_FILE');
  }
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new AppError(
      'Invalid PDF signature. The uploaded file does not appear to be a valid PDF document.',
      400,
      'INVALID_PDF_SIGNATURE',
    );
  }
}

function splitSections(rawText: string): Record<string, string[]> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const sections: Record<string, string[]> = { header: [] };
  let current = 'header';

  const headingPatterns: Array<[string, RegExp]> = [
    ['summary', /^(summary|profile|about|objective|professional summary)\s*:?$/i],
    ['education', /^(education|academic background|academics)\s*:?$/i],
    ['experience', /^(experience|work experience|employment|internships?|career history)\s*:?$/i],
    ['projects', /^(projects?|key projects?|selected projects?|academic projects?)\s*:?$/i],
    ['skills', /^(skills|technical skills|core competencies|tech stack|technologies)\s*:?$/i],
    ['interests', /^(interests|areas of interest|domain interests)\s*:?$/i],
  ];

  for (const line of lines) {
    const matched = headingPatterns.find(([, re]) => re.test(line));
    if (matched) {
      current = matched[0];
      if (!sections[current]) sections[current] = [];
      continue;
    }
    (sections[current] ??= []).push(line);
  }

  return sections;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSkills(rawText: string, skillLines: string[]): string[] {
  const found = new Map<string, string>();

  for (const skill of KNOWN_SKILLS) {
    const pattern = new RegExp(`(^|[^a-zA-Z0-9+#.])${escapeRegExp(skill)}([^a-zA-Z0-9+#.]|$)`, 'i');
    if (pattern.test(rawText)) {
      found.set(skill.toLowerCase(), skill);
    }
  }

  // Also capture comma/pipe-separated items explicitly listed in the Skills section
  for (const line of skillLines) {
    const cleaned = line.replace(/^[•\-–*]\s*/, '').replace(/^[^:]{2,30}:\s*/, '');
    for (const token of cleaned.split(/[,|•/]/)) {
      const candidate = token.trim();
      if (candidate.length >= 2 && candidate.length <= 32 && !/\d{4}/.test(candidate)) {
        const key = candidate.toLowerCase();
        if (!found.has(key) && found.size < 25) {
          found.set(key, candidate);
        }
      }
    }
  }

  return Array.from(found.values());
}

function extractEducation(rawText: string, eduLines: string[]): EducationItem[] {
  const sourceLines = eduLines.length > 0 ? eduLines : rawText.split(/\r?\n/).map((l) => l.trim());
  const institutionPattern =
    /\b(IIT|NIT|IIIT|BITS|VIT|SRM|MIT|DTU|NSUT|IIITD|IIM|University|Institute of Technology|College|School of|Academy)\b/i;
  const degreePattern =
    /\b(B\.?Tech|B\.?E\.?|B\.?Sc|B\.?C\.?A|M\.?Tech|M\.?Sc|M\.?C\.?A|MBA|Ph\.?D|Bachelor|Master)\b[^\n,|;]*/i;

  const items: EducationItem[] = [];
  for (let i = 0; i < sourceLines.length; i++) {
    const line = sourceLines[i] ?? '';
    if (!institutionPattern.test(line)) continue;

    const contextWindow = [line, sourceLines[i + 1] ?? ''].join(' ');
    const degreeMatch = contextWindow.match(degreePattern);
    const years = contextWindow.match(/\b(19\d{2}|20[0-3]\d)\b/g);
    const gradYear = years ? Number(years[years.length - 1]) : null;

    items.push({
      institution: line.replace(/^[•\-–*]\s*/, '').slice(0, 140),
      degree: degreeMatch ? degreeMatch[0].trim().slice(0, 100) : '',
      field: '',
      graduationYear: gradYear,
    });

    if (items.length >= 4) break;
  }

  return items;
}

function extractPastCompanies(expLines: string[]): PastCompanyItem[] {
  const items: PastCompanyItem[] = [];
  const dateRangeRe =
    /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|\d{4})\s*[-–to]+\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|\d{4}|Present|Current)\b/i;

  for (let i = 0; i < expLines.length; i++) {
    const line = expLines[i] ?? '';
    if (line.startsWith('•') || line.startsWith('- ') || line.length > 120) continue;

    const dateMatch = line.match(dateRangeRe);
    const sepMatch = line.split(/\s+[|@—–-]\s+/);
    if (dateMatch || sepMatch.length >= 2) {
      const cleaned = line.replace(dateRangeRe, '').trim().replace(/[|—–-]+$/, '').trim();
      const parts = cleaned.split(/\s+[|@—–-]\s+/).map((p) => p.trim()).filter(Boolean);
      const role = parts[0] ?? cleaned;
      const company = parts[1] ?? parts[0] ?? '';

      if (company && company.length <= 100) {
        const nextLine = expLines[i + 1] ?? '';
        const highlights =
          nextLine.startsWith('•') || nextLine.startsWith('-')
            ? nextLine.replace(/^[•\-–*]\s*/, '').slice(0, 300)
            : '';

        items.push({
          company,
          role: role !== company ? role : '',
          duration: dateMatch ? dateMatch[0] : '',
          highlights,
        });
      }
    }

    if (items.length >= 8) break;
  }

  return items;
}

function extractProjects(projectLines: string[]): ProjectItem[] {
  const items: ProjectItem[] = [];
  for (const line of projectLines) {
    if (line.startsWith('•') || line.startsWith('- ')) continue;
    const parts = line.split(/\s+[—–:-]\s+/);
    const name = (parts[0] ?? line).replace(/^[•\-–*]\s*/, '').trim().slice(0, 120);
    if (name.length < 3 || name.length > 100) continue;

    const description = parts.slice(1).join(' - ').trim().slice(0, 300);
    const techStack = KNOWN_SKILLS.filter((skill) =>
      new RegExp(`(^|[^a-zA-Z0-9])${escapeRegExp(skill)}([^a-zA-Z0-9]|$)`, 'i').test(line),
    );
    const urlMatch = line.match(/https?:\/\/[^\s)]+/i);

    items.push({
      name,
      description,
      techStack: techStack.slice(0, 8),
      url: urlMatch ? urlMatch[0] : '',
    });

    if (items.length >= 6) break;
  }
  return items;
}

function extractInterests(rawText: string, interestLines: string[]): string[] {
  const found = new Set<string>();

  for (const { keyword, label } of DOMAIN_INTERESTS) {
    if (keyword.test(rawText)) found.add(label);
  }

  for (const line of interestLines) {
    for (const token of line.replace(/^[•\-–*]\s*/, '').split(/[,|•]/)) {
      const cleaned = token.trim();
      if (cleaned.length >= 2 && cleaned.length <= 50) {
        found.add(cleaned);
      }
    }
  }

  return Array.from(found).slice(0, 10);
}

export function extractResumeDeterministically(rawText: string) {
  const sections = splitSections(rawText);

  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = rawText.match(
    /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+\d{1,3}[\s-]?\d{3,5}[\s-]?\d{3,6}[\s-]?\d{2,4}/,
  );
  const linkedinMatch = rawText.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);
  const githubMatch = rawText.match(/https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i);

  const otherUrls = rawText.match(/https?:\/\/[^\s)>,]+/gi) ?? [];
  const portfolioUrl =
    otherUrls.find((u) => !/linkedin\.com|github\.com/i.test(u)) ?? null;

  const cityFound = INDIAN_CITIES.find((city) =>
    new RegExp(`\\b${escapeRegExp(city)}\\b`, 'i').test(rawText),
  );
  const normalizedLocation =
    cityFound === 'Bangalore' ? 'Bengaluru' : cityFound ?? null;

  const education = extractEducation(rawText, sections.education ?? []);
  const pastCompanies = extractPastCompanies(sections.experience ?? []);
  const projects = extractProjects(sections.projects ?? []);
  const skills = extractSkills(rawText, sections.skills ?? []);
  const interests = extractInterests(rawText, sections.interests ?? []);

  const summary =
    sections.summary && sections.summary.length > 0
      ? sections.summary.join(' ').slice(0, 600)
      : null;

  const currentRole = pastCompanies[0]?.role || null;

  const fieldConfidence: Record<string, FieldExtractionConfidence> = {
    email: emailMatch ? 'HIGH' : 'LOW',
    phone: phoneMatch ? 'HIGH' : 'LOW',
    currentLocation: normalizedLocation ? 'MEDIUM' : 'LOW',
    college: education[0]?.institution ? 'HIGH' : 'LOW',
    degree: education[0]?.degree ? 'MEDIUM' : 'LOW',
    graduationYear: education[0]?.graduationYear ? 'MEDIUM' : 'LOW',
    currentRole: currentRole ? 'MEDIUM' : 'LOW',
    skills: skills.length >= 3 ? 'HIGH' : skills.length > 0 ? 'MEDIUM' : 'LOW',
    pastCompanies: pastCompanies.length > 0 ? 'MEDIUM' : 'LOW',
    projects: projects.length > 0 ? 'MEDIUM' : 'LOW',
    interests: interests.length > 0 ? 'MEDIUM' : 'LOW',
    summary: summary ? 'MEDIUM' : 'LOW',
    linkedinUrl: linkedinMatch ? 'HIGH' : 'LOW',
    githubUrl: githubMatch ? 'HIGH' : 'LOW',
  };

  const needsReviewFields = Object.entries(fieldConfidence)
    .filter(([, conf]) => conf === 'LOW')
    .map(([field]) => field);

  const warnings: string[] = [];
  if (rawText.trim().length < 100) {
    warnings.push(
      'Very little readable text was detected. If this is a scanned image PDF, please review and fill fields manually.',
    );
  }

  return {
    extracted: {
      email: emailMatch ? emailMatch[0].toLowerCase() : null,
      phone: phoneMatch ? phoneMatch[0].trim() : null,
      currentLocation: normalizedLocation,
      college: education[0]?.institution ?? null,
      degree: education[0]?.degree || null,
      graduationYear: education[0]?.graduationYear ?? null,
      currentRole,
      yearsOfExperience: null,
      summary,
      education,
      pastCompanies,
      projects,
      skills,
      interests,
      linkedinUrl: linkedinMatch ? linkedinMatch[0] : null,
      githubUrl: githubMatch ? githubMatch[0] : null,
      portfolioUrl,
    },
    fieldConfidence,
    needsReviewFields,
    warnings,
  };
}

export async function processAndStoreResume(
  userId: string,
  file: Express.Multer.File,
): Promise<ResumeExtractionResult> {
  validatePdfBuffer(file.buffer);

  let rawText = '';
  try {
    // Copy into an unpooled Uint8Array so byteOffset === 0 (pdf-parse/pdf.js ignores Node Buffer slab offsets)
    const unpooledBuffer = Uint8Array.from(file.buffer) as unknown as Buffer;
    const parsed = await pdfParse(unpooledBuffer);
    rawText = parsed.text ?? '';
  } catch (err) {
    logger.warn('Failed to parse PDF buffer', {
      userId,
      error: err instanceof Error ? err.message : 'unknown',
    });
    throw new AppError(
      'Unable to extract text from this PDF file. Please ensure it is not corrupted or password-protected.',
      400,
      'PDF_PARSE_FAILED',
    );
  }

  const baseResult = extractResumeDeterministically(rawText);
  let extractionMethod: 'DETERMINISTIC' | 'OLLAMA_HYBRID' = 'DETERMINISTIC';

  // Optional local Ollama enrichment strictly grounded in rawText
  if (rawText.trim().length >= 80) {
    const ollamaPrompt = `Extract JSON strictly from the resume text below. Do NOT invent any data.
Return ONLY valid JSON with keys: {"summary": string|null, "currentRole": string|null, "additionalSkills": string[], "interests": string[]}.
Resume text:
${rawText.slice(0, 3500)}`;

    const aiResponse = await generateWithOllama(ollamaPrompt);
    if (aiResponse) {
      try {
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsedAi = JSON.parse(jsonMatch[0]) as {
            summary?: string | null;
            currentRole?: string | null;
            additionalSkills?: string[];
            interests?: string[];
          };
          extractionMethod = 'OLLAMA_HYBRID';

          if (!baseResult.extracted.summary && typeof parsedAi.summary === 'string') {
            baseResult.extracted.summary = parsedAi.summary.slice(0, 600);
            baseResult.fieldConfidence.summary = 'MEDIUM';
          }
          if (!baseResult.extracted.currentRole && typeof parsedAi.currentRole === 'string') {
            baseResult.extracted.currentRole = parsedAi.currentRole.slice(0, 120);
            baseResult.fieldConfidence.currentRole = 'MEDIUM';
          }
          if (Array.isArray(parsedAi.additionalSkills)) {
            const existingKeys = new Set(baseResult.extracted.skills.map((s) => s.toLowerCase()));
            for (const s of parsedAi.additionalSkills) {
              if (
                typeof s === 'string' &&
                s.trim().length >= 2 &&
                rawText.toLowerCase().includes(s.trim().toLowerCase()) &&
                !existingKeys.has(s.trim().toLowerCase())
              ) {
                baseResult.extracted.skills.push(s.trim());
                existingKeys.add(s.trim().toLowerCase());
              }
            }
          }
          baseResult.needsReviewFields = Object.entries(baseResult.fieldConfidence)
            .filter(([, conf]) => conf === 'LOW')
            .map(([field]) => field);
        }
      } catch {
        // Ignore malformed LLM output and keep deterministic extraction
      }
    }
  }

  const savedResume = await prisma.resume.create({
    data: {
      userId,
      fileName: file.originalname.slice(0, 200),
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      rawText: rawText.slice(0, 50000),
      extractedJson: baseResult.extracted as unknown as object,
      extractionMethod,
    },
  });

  logger.info('Resume parsed and saved', {
    userId,
    resumeId: savedResume.id,
    extractionMethod,
    skillsFound: baseResult.extracted.skills.length,
  });

  return {
    resumeId: savedResume.id,
    fileName: savedResume.fileName,
    fileSizeBytes: savedResume.fileSizeBytes,
    extractionMethod,
    createdAt: savedResume.createdAt.toISOString(),
    ...baseResult,
  };
}

export async function getLatestResume(userId: string) {
  return prisma.resume.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      fileName: true,
      fileSizeBytes: true,
      extractionMethod: true,
      extractedJson: true,
      createdAt: true,
    },
  });
}
