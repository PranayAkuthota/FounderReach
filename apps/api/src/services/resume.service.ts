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
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer,
  options?: { pagerender?: (pageData: PdfPageData) => Promise<string> },
) => Promise<{ text: string; numpages: number }>;

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

interface PdfAnnotation {
  url?: string;
  unsafeUrl?: string;
  rect?: number[];
}

interface PdfPageData {
  getTextContent: (opts?: { normalizeWhitespace?: boolean }) => Promise<{ items: PdfTextItem[] }>;
  getAnnotations: () => Promise<PdfAnnotation[]>;
}

export interface ParsedPdfLine {
  text: string;
  rightColumn?: string;
  urls: string[];
  precededByGap?: boolean;
}

interface PositionedSpan {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const KNOWN_SKILLS: string[] = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Go',
  'Java',
  'C++',
  'C',
  'Rust',
  'SQL',
  'React',
  'React.js',
  'Next.js',
  'Node.js',
  'Express.js',
  'Express',
  'FastAPI',
  'Django',
  'Flask',
  'Spring Boot',
  'Tailwind CSS',
  'Bootstrap',
  'Prisma',
  'PostgreSQL',
  'MongoDB',
  'MySQL',
  'Redis',
  'GraphQL',
  'RESTful APIs',
  'REST APIs',
  'REST API',
  'JWT',
  'Docker',
  'Kubernetes',
  'AWS',
  'GCP',
  'Azure',
  'Git',
  'Postman',
  'VS Code',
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
  'Distributed Systems',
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

const SKILL_CANONICAL_ALIASES: Record<string, string> = {
  'react.js': 'React',
  reactjs: 'React',
  'node.js': 'Node.js',
  nodejs: 'Node.js',
  'next.js': 'Next.js',
  nextjs: 'Next.js',
  express: 'Express.js',
  expressjs: 'Express.js',
  'restful api': 'REST APIs',
  'restful apis': 'REST APIs',
  'rest api': 'REST APIs',
  postgres: 'PostgreSQL',
  mongo: 'MongoDB',
  tailwind: 'Tailwind CSS',
  tailwindcss: 'Tailwind CSS',
  k8s: 'Kubernetes',
  sklearn: 'Scikit-learn',
  scikit: 'Scikit-learn',
  numpy: 'NumPy',
  golang: 'Go',
};

/**
 * Deterministically maps well-known lexical skill aliases to one canonical display label
 * without merging genuinely different technologies (e.g., React vs React Native, REST vs GraphQL).
 */
export function canonicalizeSkillName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const alias = SKILL_CANONICAL_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;
  const known = KNOWN_SKILLS.find((k) => k.toLowerCase() === trimmed.toLowerCase());
  if (!known) return trimmed;
  return SKILL_CANONICAL_ALIASES[known.toLowerCase()] ?? known;
}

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
  'Nagpur',
];

const DOMAIN_INTERESTS: Array<{ keyword: RegExp; label: string }> = [
  { keyword: /\b(ai|artificial intelligence|llm|generative ai|agents?)\b/i, label: 'AI & LLM Applications' },
  { keyword: /\b(fintech|payments?|upi|lending|wealth|banking)\b/i, label: 'Fintech' },
  { keyword: /\b(devtools?|developer tools?|sdk|cli|observability|infra)\b/i, label: 'Developer Tools' },
  { keyword: /\b(saas|b2b|workflow automation|enterprise|multi-tenant)\b/i, label: 'B2B SaaS' },
  { keyword: /\b(consumer|social|commerce|d2c|marketplace|e-?commerce)\b/i, label: 'Consumer Tech' },
  { keyword: /\b(healthtech|healthcare|biotech|medtech)\b/i, label: 'HealthTech' },
  { keyword: /\b(edtech|learning|education|upskilling)\b/i, label: 'EdTech' },
  { keyword: /\b(climate|ev|mobility|clean ?tech|energy)\b/i, label: 'Climate & Mobility' },
];

const MONTH_EXPANSIONS: Record<string, string> = {
  jan: 'January',
  feb: 'February',
  mar: 'March',
  apr: 'April',
  may: 'May',
  jun: 'June',
  jul: 'July',
  aug: 'August',
  sep: 'September',
  sept: 'September',
  oct: 'October',
  nov: 'November',
  dec: 'December',
};

const DATE_RANGE_RE =
  /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}|\d{4})\s*[-–—to]+\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}|\d{4}|Present|Current|Ongoing)\b/i;

const TECH_STACK_PREFIX_RE =
  /^(?:tech(?:nology|nologies)?\s*(?:stack|used)?|tools(?:\s*(?:&|and)\s*technologies)?|stack|built\s+with|made\s+with|frameworks?(?:\s*(?:&|and)\s*tools)?|skills\s+used|environment)\s*(?::|—|–|-|\|)\s*/i;
const BULLET_PREFIX_RE = /^(?:[•◦▪▫‣▸▹●○◆◇■□➤➢➣✓✔]|-\s+|\*\s+)/;
const NUMBERED_PROJECT_PREFIX_RE = /^(?:(?:project\s*)?\d{1,2}[.)]\s+|project\s+\d{1,2}\s*[:-]\s*)/i;
const LINK_SUBLINE_RE =
  /^(?:github(?:\s+link|\s+repo(?:sitory)?)?|repo(?:sitory)?|source(?:\s+code)?|live(?:\s+demo|\s+link|\s+url)?|demo|deployed(?:\s+link|\s+url)?|deployment|website|url|link)\s*(?::|—|–|-|\|)?\s*(?:https?:\/\/\S+)?$/i;

const ROLE_HINT_RE =
  /\b(intern|developer|engineer|architect|lead|manager|analyst|consultant|scientist|fellow|researcher|associate|designer|sde|swe)\b/i;
const COMPANY_HINT_RE =
  /\b(pvt|ltd|limited|inc|llc|llp|corp|corporation|technologies|systems|solutions|labs|software|private|studio|services)\b/i;

const INSTITUTION_RE =
  /\b(Indian Institute of Information Technology|National Institute of Technology|Indian Institute of Technology|Indian Institute of Science|Institute of Information Technology|Institute of Technology|IIIT|IIT|NIT|BITS|VIT|SRM|MIT|DTU|NSUT|IIITD|IIM|University|Institute|College|School of|Academy)\b/i;

const DEGREE_RE =
  /\b(Bachelor of Technology(?:\s*\([^)]+\))?|Bachelor of Engineering(?:\s*\([^)]+\))?|Master of Technology(?:\s*\([^)]+\))?|B\.?\s*Tech|B\.?\s*E\.?|B\.?\s*Sc|B\.?\s*C\.?A|M\.?\s*Tech|M\.?\s*Sc|M\.?\s*C\.?A|MBA|Ph\.?\s*D|Bachelor(?:\s+of\s+[A-Za-z &]+)?|Master(?:\s+of\s+[A-Za-z &]+)?)(?:\s*\([A-Za-z.]+\))?/i;

const SECTION_HEADINGS: Array<[string, RegExp]> = [
  ['summary', /^(summary|profile|about|objective|professional summary|executive summary)\s*:?$/i],
  ['education', /^(education|academic background|academics|educational qualifications?)\s*:?$/i],
  ['experience', /^(experience|work experience|professional experience|employment|internships?|career history)\s*:?$/i],
  [
    'projects',
    /^(?:technical\s+projects?|engineering\s+projects?|notable\s+projects?|open[\s-]+source(?:\s+projects?)?|capstone\s+projects?|course\s+projects?|major\s+projects?|projects?\s*(?:&|and)\s*(?:open[\s-]+source|research|work)|key\s+projects?|selected\s+projects?|academic\s+projects?|personal\s+projects?|projects?)\s*:?$/i,
  ],
  ['skills', /^(skills|technical skills|core competencies|tech stack|technologies|skills\s*&\s*tools)\s*:?$/i],
  ['achievements', /^(achievements|honors|awards|accomplishments|extracurriculars?)\s*:?$/i],
  ['interests', /^(interests|areas of interest|domain interests)\s*:?$/i],
  [
    'other',
    /^(?:certifications?|licenses?(?:\s*(?:&|and)\s*certifications?)?|publications?|research\s+publications?|relevant\s+coursework|coursework|positions?\s+of\s+responsibility|leadership(?:\s*(?:&|and)\s*activities)?|co-curriculars?|volunteer(?:ing)?(?:\s+experience)?|activities|references|languages?(?:\s+known)?|hackathons?(?:\s*(?:&|and)\s*competitions?)?)\s*:?$/i,
  ],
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

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesSkillToken(text: string, skill: string): boolean {
  const pattern = new RegExp(
    `(^|[^a-zA-Z0-9+#.])${escapeRegExp(skill)}(?=$|[^a-zA-Z0-9+#.]|\\.(?:\\s|$))`,
    'i',
  );
  return pattern.test(text);
}

function normalizeUrlList(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    const clean = raw.trim().replace(/[),.;]+$/, '');
    if (!clean) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizeMonthString(duration: string): string {
  return duration
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\b/gi, (match) => {
      const lower = match.toLowerCase();
      return MONTH_EXPANSIONS[lower] ?? match;
    })
    .replace(/\s*[-–—]+\s*/g, ' – ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeHyphenatedWrap(prev: string, next: string): string {
  if (/[a-z]{2,}-$/.test(prev) && /^[a-z]/.test(next)) {
    return `${prev.slice(0, -1)}${next}`;
  }
  return `${prev} ${next}`;
}

function detectSidebarGutter(spans: PositionedSpan[]): number | null {
  if (spans.length < 12) return null;
  const minY = Math.min(...spans.map((s) => s.y));
  const maxY = Math.max(...spans.map((s) => s.y));
  const maxX = Math.max(...spans.map((s) => s.x + s.w));
  const headerCutY = maxY - Math.min(72, (maxY - minY) * 0.14);
  const bodySpans = spans.filter((s) => s.y <= headerCutY);
  if (bodySpans.length < 10 || maxX < 300) return null;

  let bestGutter: number | null = null;
  let bestScore = -1;

  for (let gx = Math.round(maxX * 0.28); gx <= Math.round(maxX * 0.56); gx += 12) {
    let crossing = 0;
    const leftRows = new Set<number>();
    const rightRows = new Set<number>();

    for (const s of bodySpans) {
      if (s.x < gx - 12 && s.x + s.w > gx + 12) {
        crossing++;
      } else if (s.x + s.w <= gx + 4) {
        leftRows.add(Math.round(s.y / 6));
      } else if (s.x >= gx - 4) {
        rightRows.add(Math.round(s.y / 6));
      }
    }

    if (crossing <= 1 && leftRows.size >= 4 && rightRows.size >= 4) {
      const score = Math.min(leftRows.size, rightRows.size) * 10 - crossing * 20;
      if (score > bestScore) {
        bestScore = score;
        bestGutter = gx;
      }
    }
  }

  return bestGutter;
}

function groupSpansIntoRows(spans: PositionedSpan[]): PositionedSpan[][] {
  const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<{ y: number; items: PositionedSpan[] }> = [];

  for (const span of sorted) {
    const existing = rows.find((r) => Math.abs(r.y - span.y) <= 3.5);
    if (existing) {
      existing.items.push(span);
    } else {
      rows.push({ y: span.y, items: [span] });
    }
  }

  return rows.map((r) => r.items.sort((a, b) => a.x - b.x));
}

function buildParsedLine(rowItems: PositionedSpan[], annotations: Array<{ rect: number[]; url: string }>): ParsedPdfLine | null {
  if (rowItems.length === 0) return null;

  const rowMinY = Math.min(...rowItems.map((i) => i.y));
  const rowMaxY = Math.max(...rowItems.map((i) => i.y + Math.max(i.h, 8)));

  let splitIdx = -1;
  for (let i = 1; i < rowItems.length; i++) {
    const prev = rowItems[i - 1]!;
    const curr = rowItems[i]!;
    const gap = curr.x - (prev.x + prev.w);
    const leftSoFar = rowItems
      .slice(0, i)
      .map((s) => s.str)
      .join('')
      .trim();
    // Large horizontal gap after meaningful left text indicates right-aligned date or link label
    if (gap >= 18 && leftSoFar.length >= 4 && !BULLET_PREFIX_RE.test(leftSoFar)) {
      splitIdx = i;
      break;
    }
  }

  const joinSlice = (items: PositionedSpan[]): string => {
    let acc = '';
    let prevEnd = -1;
    for (const item of items) {
      const txt = item.str;
      if (!txt.trim()) {
        if (acc && !acc.endsWith(' ')) acc += ' ';
        prevEnd = Math.max(prevEnd, item.x + item.w);
        continue;
      }
      if (!acc) {
        acc = txt.trimStart();
      } else {
        const gap = item.x - prevEnd;
        const needsSpace =
          gap > 1.2 &&
          !acc.endsWith(' ') &&
          !txt.startsWith(' ') &&
          !/^[,.;:)%\]]/.test(txt.trimStart()) &&
          !acc.endsWith('(');
        acc += `${needsSpace ? ' ' : ''}${txt}`;
      }
      prevEnd = item.x + item.w;
    }
    return acc.replace(/\s+/g, ' ').trim();
  };

  const leftItems = splitIdx === -1 ? rowItems : rowItems.slice(0, splitIdx);
  const rightItems = splitIdx === -1 ? [] : rowItems.slice(splitIdx);

  const leftText = joinSlice(leftItems);
  const rightText = joinSlice(rightItems);
  if (!leftText && !rightText) return null;

  const rowLeftX = Math.min(...rowItems.map((i) => i.x));
  const rowRightX = Math.max(...rowItems.map((i) => i.x + i.w));

  const matchedUrls = annotations
    .filter((a) => {
      const [ax1 = 0, ay1 = 0, ax2 = 0, ay2 = 0] = a.rect;
      const yOverlap = ay2 >= rowMinY - 4 && ay1 <= rowMaxY + 4;
      const xOverlap = ax2 >= rowLeftX - 8 && ax1 <= rowRightX + 8;
      return yOverlap && xOverlap;
    })
    .map((a) => a.url);

  const inlineUrls = `${leftText} ${rightText}`.match(/https?:\/\/[^\s)>,]+/gi) ?? [];

  return {
    text: leftText || rightText,
    ...(leftText && rightText ? { rightColumn: rightText } : {}),
    urls: normalizeUrlList([...matchedUrls, ...inlineUrls]),
  };
}

/**
 * Extracts coordinate-ordered lines and hyperlink annotations from a PDF buffer
 * using PDF.js text content and annotations embedded in pdf-parse.
 */
export async function extractPdfLayout(buffer: Buffer): Promise<{
  lines: ParsedPdfLine[];
  rawText: string;
}> {
  validatePdfBuffer(buffer);
  const unpooled = Uint8Array.from(buffer) as unknown as Buffer;
  const pageLines: ParsedPdfLine[] = [];

  const parsed = await pdfParse(unpooled, {
    pagerender: async (pageData) => {
      const tc = await pageData.getTextContent({ normalizeWhitespace: false });
      const rawAnnots = await pageData.getAnnotations();
      const annotations = rawAnnots
        .map((a) => ({
          rect: a.rect ?? [],
          url: (a.url || a.unsafeUrl || '').trim(),
        }))
        .filter((a) => Boolean(a.url) && a.rect.length === 4);

      const spans: PositionedSpan[] = tc.items
        .filter((item) => typeof item.str === 'string' && item.str.trim().length > 0)
        .map((item) => ({
          str: item.str,
          x: item.transform[4] ?? 0,
          y: item.transform[5] ?? 0,
          w: item.width ?? 0,
          h: item.height ?? 10,
        }));

      if (spans.length === 0) return '';

      const gutterX = detectSidebarGutter(spans);
      let columnGroups: PositionedSpan[][][] = [];

      if (gutterX !== null) {
        const rightCandidates = spans.filter((s) => s.x >= gutterX - 4);
        const rightTopY =
          rightCandidates.length > 0 ? Math.max(...rightCandidates.map((s) => s.y)) : -Infinity;
        const headerSet = new Set(
          spans.filter(
            (s) => s.y > rightTopY + 4 || (s.x < gutterX - 12 && s.x + s.w > gutterX + 12),
          ),
        );
        const headerSpans = spans.filter((s) => headerSet.has(s));
        const leftSpans = spans.filter((s) => !headerSet.has(s) && s.x + s.w <= gutterX + 4);
        const rightSpans = spans.filter((s) => !headerSet.has(s) && s.x >= gutterX - 4);
        columnGroups = [
          groupSpansIntoRows(headerSpans),
          groupSpansIntoRows(leftSpans),
          groupSpansIntoRows(rightSpans),
        ];
      } else {
        columnGroups = [groupSpansIntoRows(spans)];
      }

      const renderedLines: string[] = [];
      for (const rows of columnGroups) {
        let prevY: number | null = null;
        for (const row of rows) {
          const line = buildParsedLine(row, annotations);
          if (!line) continue;
          const rowY = row.reduce((sum, s) => sum + s.y, 0) / row.length;
          const rowH = Math.max(...row.map((s) => s.h || 10), 10);
          const precededByGap = prevY !== null && prevY - rowY > rowH * 1.45;
          pageLines.push(precededByGap ? { ...line, precededByGap: true } : line);
          renderedLines.push(line.rightColumn ? `${line.text}\t${line.rightColumn}` : line.text);
          prevY = rowY;
        }
      }
      return renderedLines.join('\n');
    },
  });

  if (pageLines.length === 0 && parsed.text.trim()) {
    return {
      lines: rawTextToParsedLines(parsed.text),
      rawText: parsed.text,
    };
  }

  const rawText = pageLines
    .map((l) => (l.rightColumn ? `${l.text}\t${l.rightColumn}` : l.text))
    .join('\n');

  return { lines: pageLines, rawText };
}

function rawTextToParsedLines(rawText: string): ParsedPdfLine[] {
  const out: ParsedPdfLine[] = [];
  let sawBlankLine = false;

  for (const raw of rawText.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      if (out.length > 0) sawBlankLine = true;
      continue;
    }

    const cols = line
      .split(/\t|\s{3,}/)
      .map((c) => c.trim())
      .filter(Boolean);
    const urls = normalizeUrlList(line.match(/https?:\/\/[^\s)>,]+/gi) ?? []);
    const parsed: ParsedPdfLine =
      cols.length >= 2
        ? {
            text: cols.slice(0, -1).join(' '),
            rightColumn: cols[cols.length - 1],
            urls,
          }
        : { text: line, urls };

    if (sawBlankLine) {
      parsed.precededByGap = true;
      sawBlankLine = false;
    }
    out.push(parsed);
  }

  return out;
}

function splitSectionsStructured(lines: ParsedPdfLine[]): Record<string, ParsedPdfLine[]> {
  const sections: Record<string, ParsedPdfLine[]> = { header: [] };
  let current = 'header';

  for (const line of lines) {
    const clean = line.text
      .trim()
      .replace(/^[-–—=|•\s]+|[-–—=|\s]+$/g, '')
      .trim();
    const matched = SECTION_HEADINGS.find(([, re]) => re.test(clean));
    const hasMeaningfulRightCol = Boolean(
      line.rightColumn && !/^[-–—_=|\s]+$/.test(line.rightColumn.trim()),
    );
    if (matched && !hasMeaningfulRightCol) {
      current = matched[0];
      if (!sections[current]) sections[current] = [];
      continue;
    }
    (sections[current] ??= []).push(line);
  }

  return sections;
}

function lineCombinedText(line: ParsedPdfLine): string {
  return line.rightColumn ? `${line.text} ${line.rightColumn}` : line.text;
}

interface ExtractedSkillsResult {
  skills: string[];
  rawMatched: string[];
  aliasesApplied: string[];
}

function extractSkills(lines: ParsedPdfLine[], skillLines: ParsedPdfLine[]): ExtractedSkillsResult {
  const fullText = lines.map(lineCombinedText).join('\n');
  const found = new Map<string, string>();
  const rawMatched: string[] = [];
  const rawSeen = new Set<string>();
  const aliasesApplied: string[] = [];
  const aliasSeen = new Set<string>();

  const recordSkill = (raw: string) => {
    const cleanRaw = raw.trim();
    if (!cleanRaw) return;
    if (!rawSeen.has(cleanRaw.toLowerCase())) {
      rawSeen.add(cleanRaw.toLowerCase());
      rawMatched.push(cleanRaw);
    }
    const canonical = canonicalizeSkillName(cleanRaw);
    const key = canonical.toLowerCase();
    if (!found.has(key) && found.size < 30) {
      found.set(key, canonical);
    }
    if (canonical.toLowerCase() !== cleanRaw.toLowerCase()) {
      const note = `${cleanRaw} -> ${canonical}`;
      if (!aliasSeen.has(note.toLowerCase())) {
        aliasSeen.add(note.toLowerCase());
        aliasesApplied.push(note);
      }
    }
  };

  for (const skill of KNOWN_SKILLS) {
    if (skill === 'C' || skill === 'Express') {
      // Only match standalone C or Express inside skills section lines, avoiding false positives in English prose
      const tokenRe =
        skill === 'C' ? /(?:^|[:,/\s])C(?=[,/\s]|$)/ : /(?:^|[:,/\s])Express(?=[,/\s]|$)/i;
      const hasInSkills = skillLines.some((l) => tokenRe.test(lineCombinedText(l)));
      if (hasInSkills) recordSkill(skill);
      continue;
    }
    if (matchesSkillToken(fullText, skill)) {
      recordSkill(skill);
    }
  }

  // Merge wrapped continuation lines inside skill categories (lines without a "Category:" prefix)
  // so multi-word skills wrapped across lines (e.g. "Operating\nSystems") stay intact.
  const hasCategoryLabels = skillLines.some((l) => /^[^:]{2,35}:\s*/.test(lineCombinedText(l)));
  const logicalSkillLines: string[] = [];
  for (const line of skillLines) {
    const combined = lineCombinedText(line);
    if (!combined) continue;
    const startsNewCategory = /^[^:]{2,35}:\s*/.test(combined);
    const startsBullet = /^[•\-–*]\s*/.test(combined);
    if (
      logicalSkillLines.length > 0 &&
      !startsNewCategory &&
      !startsBullet &&
      hasCategoryLabels
    ) {
      logicalSkillLines[logicalSkillLines.length - 1] = `${logicalSkillLines[logicalSkillLines.length - 1]} ${combined}`;
    } else {
      logicalSkillLines.push(combined);
    }
  }

  // Capture comma/pipe-separated items explicitly listed in Skills (ignoring soft-skill / stats lines)
  for (const combined of logicalSkillLines) {
    if (/^(people skills|soft skills|competitive programming|languages spoken)\s*:/i.test(combined)) {
      continue;
    }
    const cleaned = combined.replace(/^[•\-–*]\s*/, '').replace(/^[^:]{2,35}:\s*/, '');
    for (const token of cleaned.split(/[,|•/]/)) {
      const candidate = token.trim().replace(/\.$/, '');
      if (
        candidate.length >= 2 &&
        candidate.length <= 32 &&
        !/\d{3,}/.test(candidate) &&
        !/\bsolved\b/i.test(candidate)
      ) {
        recordSkill(candidate);
      }
    }
  }

  return {
    skills: Array.from(found.values()),
    rawMatched,
    aliasesApplied,
  };
}

function extractEducationStructured(eduLines: ParsedPdfLine[]): EducationItem[] {
  if (eduLines.length === 0) return [];

  const items: EducationItem[] = [];
  const yearRangeRe = /\b(19\d{2}|20[0-3]\d)\s*[-–—to]+\s*(19\d{2}|20[0-3]\d)\b/;
  const singleYearRe = /\b(19\d{2}|20[0-3]\d)\b/g;

  const parseBlock = (block: ParsedPdfLine[]): EducationItem | null => {
    let degree = '';
    let institution = '';
    let field = '';
    let startYear: number | null = null;
    let graduationYear: number | null = null;

    for (const line of block) {
      const combined = lineCombinedText(line);
      const rangeMatch = combined.match(yearRangeRe);
      if (rangeMatch) {
        startYear = Number(rangeMatch[1]);
        graduationYear = Number(rangeMatch[2]);
      } else {
        const yrs = combined.match(singleYearRe);
        if (yrs && yrs.length > 0) {
          if (yrs.length >= 2) startYear = Number(yrs[0]);
          graduationYear = Number(yrs[yrs.length - 1]);
        }
      }

      const textNoDate = line.text
        .replace(yearRangeRe, '')
        .replace(/\b(19\d{2}|20[0-3]\d)\b/g, '')
        .replace(/\s*[|–—,-]\s*$/, '')
        .trim();

      if (INSTITUTION_RE.test(textNoDate) && !institution) {
        // Handle inline separator like "IIT Bombay | B.Tech in CSE"
        const parts = textNoDate.split(/\s+[|—–-]\s+/).map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          institution = parts.find((p) => INSTITUTION_RE.test(p)) ?? parts[0] ?? '';
          const degPart = parts.find((p) => DEGREE_RE.test(p));
          if (degPart && !degree) {
            const degM = degPart.match(DEGREE_RE);
            degree = degM ? degM[0].trim() : degPart;
            const inField = degPart.match(/\bin\s+(.+)$/i);
            if (inField?.[1] && !field) {
              field = inField[1].trim();
            }
          }
        } else {
          institution = textNoDate;
        }
        continue;
      }

      if (DEGREE_RE.test(textNoDate) && !degree) {
        const degM = textNoDate.match(DEGREE_RE);
        degree = degM ? degM[0].trim() : textNoDate;
        const remainder = textNoDate.replace(degM ? degM[0] : '', '').replace(/^(?:\s+in|\s*[,|-])\s*/i, '').trim();
        if (remainder && !field && !/\b(cgpa|gpa|grade|percentage)\b/i.test(remainder)) {
          field = remainder;
        }
        continue;
      }

      if (
        !field &&
        textNoDate.length >= 3 &&
        textNoDate.length <= 100 &&
        !/\b(cgpa|gpa|score|percentage|%)\b/i.test(textNoDate)
      ) {
        field = textNoDate;
      }
    }

    if (!institution && !degree) return null;
    return {
      institution: (institution || degree).slice(0, 160),
      degree: degree.slice(0, 120),
      field: field.slice(0, 120),
      startYear,
      graduationYear,
    };
  };

  // Group into cohesive education blocks when multiple degrees appear
  let currentBlock: ParsedPdfLine[] = [];
  for (const line of eduLines) {
    const hasInstitution = INSTITUTION_RE.test(line.text);
    const hasDegree = DEGREE_RE.test(line.text);
    const blockHasInst = currentBlock.some((l) => INSTITUTION_RE.test(l.text));
    const blockHasDeg = currentBlock.some((l) => DEGREE_RE.test(l.text));

    if (
      currentBlock.length > 0 &&
      ((hasInstitution && blockHasInst) || (hasDegree && blockHasDeg && blockHasInst))
    ) {
      const item = parseBlock(currentBlock);
      if (item) items.push(item);
      currentBlock = [line];
    } else {
      currentBlock.push(line);
    }
  }
  if (currentBlock.length > 0) {
    const item = parseBlock(currentBlock);
    if (item) items.push(item);
  }

  return items.slice(0, 4);
}

function splitRoleAndCompany(left: string): { role: string; company: string } {
  // Handle explicit separators: "Role — Company", "Role | Company", "Role at Company"
  const atMatch = left.match(/^(.+?)\s+at\s+(.+)$/i);
  if (atMatch?.[1] && atMatch[2]) {
    return { role: atMatch[1].trim(), company: atMatch[2].trim() };
  }

  const parts = left
    .split(/\s+(?:—|–|\||@|-)\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const first = parts[0]!;
    const second = parts[1]!;
    const firstIsRole = ROLE_HINT_RE.test(first) && !COMPANY_HINT_RE.test(first);
    const secondIsCompany = COMPANY_HINT_RE.test(second) || !ROLE_HINT_RE.test(second);
    if (firstIsRole || secondIsCompany) {
      return { role: first, company: parts.slice(1).join(' — ') };
    }
    return { company: first, role: parts.slice(1).join(' — ') };
  }

  return { company: left.trim(), role: '' };
}

function extractPastCompaniesStructured(expLines: ParsedPdfLine[]): PastCompanyItem[] {
  if (expLines.length === 0) return [];

  interface ExpBlock {
    header: ParsedPdfLine;
    subheader?: ParsedPdfLine;
    bullets: string[];
  }
  const blocks: ExpBlock[] = [];

  for (const line of expLines) {
    const text = line.text.trim();
    const isBullet = BULLET_PREFIX_RE.test(text);

    if (!isBullet) {
      const combined = lineCombinedText(line);
      const hasDate = DATE_RANGE_RE.test(combined);
      const hasSep = /\s+(?:—|–|\||@|-)\s+/.test(text);
      const looksLikeRoleHeader = (hasDate || hasSep) && text.length <= 130 && !/[.]$/.test(text);

      if (looksLikeRoleHeader || blocks.length === 0) {
        blocks.push({ header: line, bullets: [] });
        continue;
      }
    }

    const active = blocks[blocks.length - 1];
    if (!active) continue;

    if (isBullet) {
      active.bullets.push(text.replace(BULLET_PREFIX_RE, '').trim());
    } else if (active.bullets.length === 0 && !active.subheader && text.length <= 100 && !/[.]$/.test(text)) {
      active.subheader = line;
    } else if (active.bullets.length > 0) {
      const prevIdx = active.bullets.length - 1;
      active.bullets[prevIdx] = mergeHyphenatedWrap(active.bullets[prevIdx]!, text);
    } else {
      active.bullets.push(text);
    }
  }

  const items: PastCompanyItem[] = [];
  for (const block of blocks) {
    const combinedHeader = lineCombinedText(block.header);
    const rightCol = block.header.rightColumn?.trim() ?? '';
    const subRightCol = block.subheader?.rightColumn?.trim() ?? '';
    const rightDateMatch = rightCol.match(DATE_RANGE_RE) ?? subRightCol.match(DATE_RANGE_RE);
    const inlineDateMatch =
      block.header.text.match(DATE_RANGE_RE) ?? block.subheader?.text.match(DATE_RANGE_RE);

    const rawDuration = rightDateMatch?.[0] ?? inlineDateMatch?.[0] ?? '';
    const duration = rawDuration ? normalizeMonthString(rawDuration) : '';

    const headerWithoutDate = (rightDateMatch ? block.header.text : block.header.text.replace(DATE_RANGE_RE, ''))
      .replace(/[\s|—–,-]+$/, '')
      .trim();

    if (!headerWithoutDate && !combinedHeader) continue;

    const { company, role: parsedRole } = splitRoleAndCompany(headerWithoutDate);
    let role = parsedRole;
    if (!role && block.subheader) {
      const cleanSub = block.subheader.text
        .replace(DATE_RANGE_RE, '')
        .replace(/[\s|—–,-]+$/, '')
        .trim();
      if (cleanSub) {
        role = cleanSub;
      }
    }
    if (!company) continue;

    items.push({
      company: company.slice(0, 160),
      role: role.slice(0, 120),
      duration: duration.slice(0, 80),
      highlights: block.bullets.join(' ').slice(0, 1500),
    });

    if (items.length >= 8) break;
  }

  return items;
}

function stripTrailingLinkBadge(text: string): string {
  return text
    .replace(/\s+(?:GitHub|Repo(?:sitory)?|Live(?:\s+Demo)?|Demo|Link|Website)\s*$/i, '')
    .replace(/([a-z0-9])(GitHub|LinkedIn)$/g, '$1')
    .trim();
}

interface ProjectBlockState {
  header: ParsedPdfLine;
  descriptionLines: string[];
  bullets: string[];
  techStackLines: string[];
  urls: string[];
  sawTechStack: boolean;
  inTechStack: boolean;
}

const ACTION_PROSE_START_RE =
  /^(?:built|engineered|developed|designed|implemented|created|architected|integrated|reduced|improved|achieved|deployed|configured|utilized|used|optimized|managed|collaborated|automated|maintained|tested)\s+(?:a|an|the|scalable|modular|restful|end-to-end|high-throughput|multi-tenant|\d+)\b/i;

function hasExplicitProjectSeparator(textWithoutUrls: string): boolean {
  const cleaned = textWithoutUrls.replace(NUMBERED_PROJECT_PREFIX_RE, '').trim();
  return (
    /\s+(?:—|–|\||-)\s+/.test(cleaned) ||
    /^[^:]{2,55}:\s+\S/.test(cleaned) ||
    /^[^—–]{2,55}[—–]\S/.test(cleaned)
  );
}

function isRightColumnProjectMeta(rightColumn?: string): boolean {
  if (!rightColumn) return false;
  const rc = rightColumn.trim();
  if (!rc) return false;
  if (/^(?:GitHub|Repo(?:sitory)?|Live(?:\s+Demo)?|Demo|Link|Website|Source|Code|https?:\/\/)/i.test(rc)) {
    return true;
  }
  if (
    DATE_RANGE_RE.test(rc) ||
    /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}$/i.test(rc) ||
    /^(?:19|20)\d{2}$/.test(rc)
  ) {
    return true;
  }
  // Right column holds subtitle or tech stack summary alongside title
  return rc.length >= 3 && !/[.!?]$/.test(rc);
}

function isStandaloneTitleCandidate(stripped: string, maxWords = 14): boolean {
  if (stripped.length < 2 || stripped.length > 120) return false;
  if (!/^[A-Z0-9]/.test(stripped)) return false;
  if (/[.!?,;:]$/.test(stripped)) return false;
  if (ACTION_PROSE_START_RE.test(stripped)) return false;
  const words = stripped.split(/\s+/);
  return words.length <= maxWords;
}

function isTechStackContinuation(line: ParsedPdfLine, active?: ProjectBlockState): boolean {
  if (!active || !active.inTechStack || active.techStackLines.length === 0) return false;
  const clean = line.text.trim();
  if (!clean || BULLET_PREFIX_RE.test(clean) || TECH_STACK_PREFIX_RE.test(clean) || LINK_SUBLINE_RE.test(clean)) {
    return false;
  }

  const textNoUrls = clean.replace(/https?:\/\/[^\s)>,]+/gi, '').trim();
  const stripped = stripTrailingLinkBadge(textNoUrls);
  if (!stripped) return false;

  if (
    NUMBERED_PROJECT_PREFIX_RE.test(clean) ||
    hasExplicitProjectSeparator(stripped) ||
    isRightColumnProjectMeta(line.rightColumn) ||
    line.urls.length > 0 ||
    /^[^()]{2,60}\([^()]{2,80}\)$/.test(stripped)
  ) {
    return false;
  }

  const prevTech = active.techStackLines[active.techStackLines.length - 1] ?? '';
  if (/[,/|•-]\s*$|(?:\s+and)\s*$/i.test(prevTech.trim())) {
    return true;
  }

  if (/^[a-z]/.test(stripped)) {
    return true;
  }

  if (clean.includes(',')) {
    const segments = clean
      .replace(/\.$/, '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length >= 2 && segments.every((seg) => seg.split(/\s+/).length <= 4)) {
      return true;
    }
  }

  if (!line.precededByGap) {
    const prevLastToken = prevTech.trim().split(/[\s,]+/).pop() ?? '';
    const firstToken = stripped.split(/[\s,]+/)[0] ?? '';
    const joinedTerm = `${prevLastToken} ${firstToken}`.trim().toLowerCase();
    const formsKnownMultiWordTech =
      Boolean(SKILL_CANONICAL_ALIASES[joinedTerm]) ||
      KNOWN_SKILLS.some((k) => k.toLowerCase() === joinedTerm);
    if (formsKnownMultiWordTech) {
      return true;
    }

    const words = stripped.split(/\s+/);
    if (
      words.length <= 2 &&
      KNOWN_SKILLS.some((k) => k.toLowerCase() === stripped.toLowerCase())
    ) {
      return true;
    }
  }

  return false;
}

function isProjectHeaderLine(line: ParsedPdfLine, active?: ProjectBlockState): boolean {
  const clean = line.text.trim();
  if (!clean || BULLET_PREFIX_RE.test(clean) || TECH_STACK_PREFIX_RE.test(clean)) return false;
  if (LINK_SUBLINE_RE.test(clean)) return false;

  const textNoUrls = clean.replace(/https?:\/\/[^\s)>,]+/gi, '').trim();
  const stripped = stripTrailingLinkBadge(textNoUrls);
  if (!stripped) return false;

  const hasNumberedPrefix = NUMBERED_PROJECT_PREFIX_RE.test(clean);
  if (/^\s*[a-z]/.test(stripped) && !hasNumberedPrefix) return false;

  const hasTitleSep = hasExplicitProjectSeparator(stripped);
  const hasRightMeta = isRightColumnProjectMeta(line.rightColumn);
  const hasProjectUrl = line.urls.length > 0;
  const hasParenTag = /^[^()]{2,60}\([^()]{2,80}\)$/.test(
    stripped.replace(NUMBERED_PROJECT_PREFIX_RE, '').trim(),
  );

  // Reject prose sentences unless they carry an explicit separator/link/number
  if (/[.!?]$/.test(stripped) && !hasTitleSep && !hasRightMeta && !hasProjectUrl && !hasNumberedPrefix) {
    return false;
  }

  if (hasNumberedPrefix || hasTitleSep || hasRightMeta || hasProjectUrl || hasParenTag) {
    return true;
  }

  // Standalone title line (no separator or URL) when starting section, after blank gap/Tech Stack,
  // or after a previous project's completed bullet sentence.
  if (isStandaloneTitleCandidate(stripped, active?.sawTechStack || line.precededByGap || !active ? 14 : 10)) {
    if (!active) return true;
    if (active.sawTechStack || line.precededByGap) return true;
    if (active.bullets.length > 0) {
      const lastBullet = active.bullets[active.bullets.length - 1] ?? '';
      if (/[.!?\])]$/.test(lastBullet.trim()) && stripped.split(/\s+/).length <= 10) {
        return true;
      }
    }
  }

  return false;
}

function parseTechStackLine(text: string): string[] {
  const withoutPrefix = text.replace(TECH_STACK_PREFIX_RE, '').trim();
  const rawTokens = withoutPrefix
    .split(/[,|•/]/)
    .map((t) => t.trim().replace(/\.$/, ''))
    .filter((t) => t.length >= 2 && t.length <= 40);

  const canonical = new Map<string, string>();
  for (const tok of rawTokens) {
    const value = canonicalizeSkillName(tok);
    if (value) {
      canonical.set(value.toLowerCase(), value);
    }
  }
  return Array.from(canonical.values());
}

function looksLikeTechList(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 140) return false;
  const tokens = clean
    .split(/[,|•/]/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  const knownMatches = tokens.filter((tok) =>
    KNOWN_SKILLS.some((k) => k.toLowerCase() === tok.toLowerCase()),
  ).length;
  return knownMatches >= 1 && (tokens.length === 1 || knownMatches >= Math.ceil(tokens.length * 0.4));
}

function stripRightDateAndLinkLabels(rightCol: string): string {
  return rightCol
    .replace(DATE_RANGE_RE, '')
    .replace(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/https?:\/\/[^\s)>,]+/gi, '')
    .replace(/\b(?:GitHub|Repo(?:sitory)?|Live(?:\s+Demo)?|Demo|Link|Website|Source|Code)\b/gi, '')
    .replace(/^[\s|—–:,-]+|[\s|—–:,-]+$/g, '')
    .trim();
}

function splitProjectTitleAndSubtitle(cleanHeader: string): { name: string; inlineDesc: string } {
  // 1. Spaced separators: "Name — Description", "Name | Description", "Name - Description"
  if (/\s+(?:—|–|\||-)\s+/.test(cleanHeader)) {
    const parts = cleanHeader.split(/\s+(?:—|–|\||-)\s+/);
    return {
      name: (parts[0] ?? cleanHeader).trim(),
      inlineDesc: parts.slice(1).join(' — ').trim(),
    };
  }
  // 2. Colon after short project name: "OrderGuard: Inventory Consistency Engine"
  const colonMatch = cleanHeader.match(/^([^:]{2,55}):\s+(.+)$/);
  if (colonMatch?.[1] && colonMatch[2]) {
    return { name: colonMatch[1].trim(), inlineDesc: colonMatch[2].trim() };
  }
  // 3. Unspaced em-dash or en-dash
  const dashMatch = cleanHeader.match(/^([^—–]{2,55})[—–](.+)$/);
  if (dashMatch?.[1] && dashMatch[2]) {
    return { name: dashMatch[1].trim(), inlineDesc: dashMatch[2].trim() };
  }
  return { name: cleanHeader.trim(), inlineDesc: '' };
}

function extractProjectsStructured(projectLines: ParsedPdfLine[]): ProjectItem[] {
  if (projectLines.length === 0) return [];

  const blocks: ProjectBlockState[] = [];

  for (const line of projectLines) {
    const text = line.text.trim();
    if (!text) continue;

    const lineAllUrls = normalizeUrlList([
      ...line.urls,
      ...(lineCombinedText(line).match(/https?:\/\/[^\s)>,]+/gi) ?? []),
    ]);

    if (LINK_SUBLINE_RE.test(text)) {
      const active = blocks[blocks.length - 1];
      if (active) {
        active.urls.push(...lineAllUrls);
      }
      continue;
    }

    if (TECH_STACK_PREFIX_RE.test(text)) {
      const active = blocks[blocks.length - 1];
      if (active) {
        active.techStackLines.push(text);
        active.sawTechStack = true;
        active.inTechStack = true;
        active.urls.push(...lineAllUrls);
      }
      continue;
    }

    if (BULLET_PREFIX_RE.test(text)) {
      const active = blocks[blocks.length - 1];
      if (active) {
        active.inTechStack = false;
        active.bullets.push(text.replace(BULLET_PREFIX_RE, '').trim());
        active.urls.push(...lineAllUrls);
      }
      continue;
    }

    const active = blocks[blocks.length - 1];
    if (isTechStackContinuation(line, active)) {
      const lastTechIdx = active!.techStackLines.length - 1;
      active!.techStackLines[lastTechIdx] = mergeHyphenatedWrap(
        active!.techStackLines[lastTechIdx]!,
        text,
      );
      active!.urls.push(...lineAllUrls);
      continue;
    }
    if (active) {
      active.inTechStack = false;
    }

    if (isProjectHeaderLine(line, active)) {
      blocks.push({
        header: line,
        descriptionLines: [],
        bullets: [],
        techStackLines: [],
        urls: [...lineAllUrls],
        sawTechStack: false,
        inTechStack: false,
      });
      continue;
    }

    if (active) {
      if (active.bullets.length > 0) {
        const lastIdx = active.bullets.length - 1;
        active.bullets[lastIdx] = mergeHyphenatedWrap(active.bullets[lastIdx]!, text);
      } else if (!active.sawTechStack) {
        if (active.descriptionLines.length > 0) {
          const lastDescIdx = active.descriptionLines.length - 1;
          const prevDesc = active.descriptionLines[lastDescIdx]!;
          if (!/[.!?]$/.test(prevDesc.trim()) || /^[a-z]/.test(text)) {
            active.descriptionLines[lastDescIdx] = mergeHyphenatedWrap(prevDesc, text);
          } else {
            active.descriptionLines.push(text);
          }
        } else {
          active.descriptionLines.push(text);
        }
      }
      active.urls.push(...lineAllUrls);
    }
  }

  const items: ProjectItem[] = [];
  for (const block of blocks) {
    const cleanHeader = stripTrailingLinkBadge(
      block.header.text
        .replace(/https?:\/\/[^\s)>,]+/gi, '')
        .replace(NUMBERED_PROJECT_PREFIX_RE, '')
        .trim(),
    );

    const { name: rawName, inlineDesc } = splitProjectTitleAndSubtitle(cleanHeader);
    let name = rawName;
    const parenTechs: string[] = [];

    const parenMatch = name.match(/^([^()]{2,80})\(([^()]{2,80})\)$/);
    if (parenMatch?.[1] && parenMatch[2]) {
      const inside = parenMatch[2].trim();
      if (looksLikeTechList(inside)) {
        name = parenMatch[1].trim();
        parenTechs.push(...parseTechStackLine(inside));
      } else if (DATE_RANGE_RE.test(inside) || /^(?:19|20)\d{2}$/.test(inside)) {
        name = parenMatch[1].trim();
      }
    }

    name = name.slice(0, 120);
    if (name.length < 2) continue;

    const rightClean = block.header.rightColumn
      ? stripRightDateAndLinkLabels(block.header.rightColumn)
      : '';
    const rightTechs: string[] = [];
    let rightDesc = '';
    if (rightClean) {
      if (looksLikeTechList(rightClean)) {
        rightTechs.push(...parseTechStackLine(rightClean));
      } else {
        rightDesc = rightClean;
      }
    }

    const descriptionParts = [
      inlineDesc || rightDesc,
      ...block.descriptionLines,
    ]
      .map((s) => s.trim())
      .filter(Boolean);
    const description = descriptionParts.join(' ').slice(0, 1500);

    let techStack: string[] = [];
    if (block.techStackLines.length > 0 || parenTechs.length > 0 || rightTechs.length > 0) {
      const stackSet = new Map<string, string>();
      for (const item of [...parenTechs, ...rightTechs]) {
        stackSet.set(item.toLowerCase(), item);
      }
      for (const sLine of block.techStackLines) {
        for (const item of parseTechStackLine(sLine)) {
          stackSet.set(item.toLowerCase(), item);
        }
      }
      techStack = Array.from(stackSet.values());
    } else {
      const blockText = [cleanHeader, description, ...block.bullets].join(' ');
      const inferredSet = new Map<string, string>();
      for (const skill of KNOWN_SKILLS) {
        if (skill === 'C' || skill === 'Express') continue;
        if (matchesSkillToken(blockText, skill)) {
          const canonical = canonicalizeSkillName(skill);
          if (canonical) inferredSet.set(canonical.toLowerCase(), canonical);
        }
      }
      techStack = Array.from(inferredSet.values());
    }

    // Extract ONLY URLs genuinely present in PDF link annotations or inline text
    const blockUrls = normalizeUrlList(block.urls);
    const projectUrl =
      blockUrls.find((u) => /github\.com/i.test(u)) ??
      blockUrls.find((u) => !/^mailto:/i.test(u) && !/linkedin\.com/i.test(u)) ??
      '';

    items.push({
      name,
      description,
      techStack: techStack.slice(0, 12),
      url: projectUrl,
      highlights: block.bullets.map((b) => b.slice(0, 400)),
    });

    if (items.length >= 20) break;
  }

  return items;
}

function extractInterests(rawText: string, interestLines: ParsedPdfLine[]): string[] {
  const found = new Set<string>();

  for (const { keyword, label } of DOMAIN_INTERESTS) {
    if (keyword.test(rawText)) found.add(label);
  }

  for (const line of interestLines) {
    for (const token of lineCombinedText(line).replace(BULLET_PREFIX_RE, '').split(/[,|•]/)) {
      const cleaned = token.trim();
      if (cleaned.length >= 2 && cleaned.length <= 50) {
        found.add(cleaned);
      }
    }
  }

  return Array.from(found).slice(0, 10);
}

function extractLocationFromHeader(headerLines: ParsedPdfLine[]): string | null {
  const headerText = headerLines.map(lineCombinedText).join('\n');
  const cityFound = INDIAN_CITIES.find(
    (city) =>
      !INSTITUTION_RE.test(headerText) &&
      new RegExp(`\\b${escapeRegExp(city)}\\b`, 'i').test(headerText),
  );
  if (!cityFound) return null;
  return cityFound === 'Bangalore' ? 'Bengaluru' : cityFound;
}

function isCurrentDuration(duration: string): boolean {
  return /\b(present|current|ongoing|now)\b/i.test(duration);
}

function extractFromStructuredData(lines: ParsedPdfLine[], rawText: string) {
  const sections = splitSectionsStructured(lines);
  const headerLines = sections.header ?? [];

  const allUrls = normalizeUrlList([
    ...lines.flatMap((l) => l.urls),
    ...(rawText.match(/https?:\/\/[^\s)>,]+/gi) ?? []),
  ]);

  const mailtoUrl = allUrls.find((u) => /^mailto:/i.test(u));
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const extractedEmail = emailMatch
    ? emailMatch[0].toLowerCase()
    : mailtoUrl
      ? mailtoUrl.replace(/^mailto:/i, '').toLowerCase()
      : null;

  const phoneMatch = rawText.match(
    /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+\d{1,3}[\s-]?\d{3,5}[\s-]?\d{3,6}[\s-]?\d{2,4}/,
  );

  const linkedinUrl =
    allUrls.find((u) => /linkedin\.com\/in\//i.test(u)) ?? null;

  // Prefer profile URL (github.com/<user>) over repository URL (github.com/<user>/<repo>)
  const headerUrls = normalizeUrlList(headerLines.flatMap((l) => l.urls));
  const githubProfileUrl =
    headerUrls.find((u) => /^https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+\/?$/i.test(u)) ??
    allUrls.find((u) => /^https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+\/?$/i.test(u)) ??
    null;

  const portfolioUrl =
    headerUrls.find(
      (u) => !/^mailto:/i.test(u) && !/linkedin\.com|github\.com/i.test(u),
    ) ?? null;

  const currentLocation = extractLocationFromHeader(headerLines);

  const education = extractEducationStructured(sections.education ?? []);
  const pastCompanies = extractPastCompaniesStructured(sections.experience ?? []);
  const projects = extractProjectsStructured(sections.projects ?? []);
  const skillExtraction = extractSkills(lines, sections.skills ?? []);
  const skills = skillExtraction.skills;
  const interests = extractInterests(rawText, sections.interests ?? []);

  const summary =
    sections.summary && sections.summary.length > 0
      ? sections.summary.map((l) => l.text).join(' ').slice(0, 600)
      : null;

  // Never treat a past dated internship as currentRole unless duration explicitly says Present/Current
  const activeRoleEntry = pastCompanies.find((c) => isCurrentDuration(c.duration));
  const currentRole = activeRoleEntry?.role ? activeRoleEntry.role : null;

  const primaryEdu = education[0];
  const fieldConfidence: Record<string, FieldExtractionConfidence> = {
    email: extractedEmail ? 'HIGH' : 'LOW',
    phone: phoneMatch ? 'HIGH' : 'LOW',
    currentLocation: currentLocation ? 'MEDIUM' : 'LOW',
    college: primaryEdu?.institution ? 'HIGH' : 'LOW',
    degree: primaryEdu?.degree ? 'HIGH' : 'LOW',
    graduationYear: primaryEdu?.graduationYear ? 'HIGH' : 'LOW',
    currentRole: currentRole ? 'HIGH' : 'LOW',
    yearsOfExperience: 'LOW',
    skills: skills.length >= 3 ? 'HIGH' : skills.length > 0 ? 'MEDIUM' : 'LOW',
    pastCompanies: pastCompanies.length > 0 ? 'HIGH' : 'LOW',
    projects: projects.length > 0 ? 'HIGH' : 'LOW',
    interests: interests.length > 0 ? 'MEDIUM' : 'LOW',
    summary: summary ? 'MEDIUM' : 'LOW',
    linkedinUrl: linkedinUrl ? 'HIGH' : 'LOW',
    githubUrl: githubProfileUrl ? 'HIGH' : 'LOW',
    portfolioUrl: portfolioUrl ? 'MEDIUM' : 'LOW',
  };

  const fieldEvidence: Record<string, string> = {
    email: extractedEmail ?? 'Not detected in resume',
    phone: phoneMatch ? phoneMatch[0].trim() : 'Not detected in resume',
    currentLocation: currentLocation
      ? `Header location: ${currentLocation}`
      : 'Not explicitly stated in resume header — Needs review',
    college: primaryEdu
      ? [primaryEdu.degree, primaryEdu.institution, primaryEdu.field, primaryEdu.startYear && primaryEdu.graduationYear ? `${primaryEdu.startYear}–${primaryEdu.graduationYear}` : primaryEdu.graduationYear]
          .filter(Boolean)
          .join(' • ')
      : 'No education block detected — Needs review',
    degree: primaryEdu?.degree || 'Not detected — Needs review',
    graduationYear: primaryEdu?.graduationYear
      ? `${primaryEdu.startYear ? `${primaryEdu.startYear} – ` : ''}${primaryEdu.graduationYear}`
      : 'Not detected — Needs review',
    currentRole: activeRoleEntry
      ? `Active role (${activeRoleEntry.duration}): ${activeRoleEntry.role}`
      : pastCompanies[0]
        ? `Latest dated role (${pastCompanies[0].duration || 'past'}) is not marked Present — Needs review`
        : 'Not stated — Needs review',
    yearsOfExperience: 'Not automatically inferred from internships — Needs review',
    pastCompanies:
      pastCompanies.length > 0
        ? pastCompanies.map((c) => `${c.role || 'Role'} @ ${c.company} (${c.duration || 'dates unlisted'})`).join('; ')
        : 'No experience entries detected',
    projects:
      projects.length > 0
        ? `${projects.length} project(s): ${projects.map((p) => p.name).join(', ')}`
        : 'No projects detected',
    skills:
      skills.length > 0
        ? `${skills.length} skill(s) matched from ${skillExtraction.rawMatched.join(', ')}${
            skillExtraction.aliasesApplied.length > 0
              ? ` (aliases normalized: ${skillExtraction.aliasesApplied.join(', ')})`
              : ''
          }`
        : 'No skills matched — Needs review',
    linkedinUrl: linkedinUrl ?? 'Not present in PDF text or link annotations',
    githubUrl: githubProfileUrl ?? 'Not present in PDF text or link annotations',
    portfolioUrl: portfolioUrl ?? 'Not present in PDF text or link annotations',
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
      email: extractedEmail,
      phone: phoneMatch ? phoneMatch[0].trim() : null,
      currentLocation,
      college: primaryEdu?.institution ?? null,
      degree: primaryEdu?.degree || null,
      graduationYear: primaryEdu?.graduationYear ?? null,
      currentRole,
      yearsOfExperience: null,
      summary,
      education,
      pastCompanies,
      projects,
      skills,
      interests,
      linkedinUrl,
      githubUrl: githubProfileUrl,
      portfolioUrl,
    },
    fieldConfidence,
    fieldEvidence,
    needsReviewFields,
    warnings,
  };
}

export function extractResumeDeterministically(rawText: string) {
  return extractFromStructuredData(rawTextToParsedLines(rawText), rawText);
}

export async function parseResumePdfBuffer(
  buffer: Buffer,
  userId = 'anonymous',
  fileName = 'resume.pdf',
): Promise<{
  parsed: Omit<ResumeExtractionResult, 'resumeId' | 'createdAt'>;
  rawText: string;
}> {
  let rawText = '';
  let lines: ParsedPdfLine[] = [];
  try {
    const layout = await extractPdfLayout(buffer);
    lines = layout.lines;
    rawText = layout.rawText;
  } catch (err) {
    if (err instanceof AppError) throw err;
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

  const baseResult = extractFromStructuredData(lines, rawText);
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
          if (
            !baseResult.extracted.currentRole &&
            typeof parsedAi.currentRole === 'string' &&
            rawText.toLowerCase().includes(parsedAi.currentRole.toLowerCase()) &&
            /\b(present|current|ongoing)\b/i.test(rawText)
          ) {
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

  return {
    parsed: {
      fileName: fileName.slice(0, 200),
      fileSizeBytes: buffer.length,
      extractionMethod,
      ...baseResult,
    },
    rawText,
  };
}

export async function processAndStoreResume(
  userId: string,
  file: Express.Multer.File,
): Promise<ResumeExtractionResult> {
  const { parsed, rawText } = await parseResumePdfBuffer(file.buffer, userId, file.originalname);

  const savedResume = await prisma.resume.create({
    data: {
      userId,
      fileName: file.originalname.slice(0, 200),
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      rawText: rawText.slice(0, 50000),
      extractedJson: parsed.extracted as unknown as object,
      extractionMethod: parsed.extractionMethod,
    },
  });

  logger.info('Resume parsed and saved', {
    userId,
    resumeId: savedResume.id,
    extractionMethod: parsed.extractionMethod,
    skillsFound: parsed.extracted.skills.length,
    projectsFound: parsed.extracted.projects.length,
    educationFound: parsed.extracted.education.length,
  });

  return {
    ...parsed,
    resumeId: savedResume.id,
    createdAt: savedResume.createdAt.toISOString(),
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
