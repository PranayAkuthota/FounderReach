import { describe, expect, it } from 'vitest';
import {
  canonicalizeSkillName,
  extractPdfLayout,
  extractResumeDeterministically,
  parseResumePdfBuffer,
  validatePdfBuffer,
} from '../resume.service.js';

interface SyntheticTextBlock {
  text: string;
  x: number;
  y: number;
}

interface SyntheticLinkAnnot {
  rect: [number, number, number, number];
  url: string;
}

/**
 * Builds a minimal standards-compliant single-page PDF 1.4 buffer with explicit
 * (x, y) positioned text spans and optional clickable URI link annotations.
 */
function buildPositionedPdfBuffer(
  blocks: SyntheticTextBlock[],
  annotations: SyntheticLinkAnnot[] = [],
): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const streamLines = ['BT', '/F1 10 Tf'];
  for (const b of blocks) {
    streamLines.push(`1 0 0 1 ${b.x} ${b.y} Tm (${esc(b.text)}) Tj`);
  }
  streamLines.push('ET');
  const stream = streamLines.join('\n');

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Page, 4: Font, 5: Content stream, 6..N: Annotations
  const annotRefs = annotations.map((_, idx) => `${6 + idx} 0 R`).join(' ');
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R${annotations.length > 0 ? ` /Annots [${annotRefs}]` : ''} >>\nendobj\n`,
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );
  objects.push(
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  );

  annotations.forEach((annot, idx) => {
    const objId = 6 + idx;
    const [x1, y1, x2, y2] = annot.rect;
    objects.push(
      `${objId} 0 obj\n<< /Type /Annot /Subtype /Link /Rect [${x1} ${y1} ${x2} ${y2}] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${esc(annot.url)}) >> >>\nendobj\n`,
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

describe('resume.service deterministic parser', () => {
  it('rejects non-PDF files', () => {
    expect(() => validatePdfBuffer(Buffer.from('not a pdf'))).toThrow();
  });

  it('validates minimal PDF magic header', () => {
    expect(() => validatePdfBuffer(Buffer.from('%PDF-1.4\n...'))).not.toThrow();
  });

  it('extracts structured fields from deterministic resume text without hallucination', () => {
    const sample = `
Ananya Verma
Bengaluru, India
ananya@example.com | +91 9876543210
https://github.com/ananyadev | https://linkedin.com/in/ananyadev

SUMMARY
Backend engineer passionate about FinTech APIs, distributed systems, and Postgres.

EXPERIENCE
Current Role: Software Engineer Intern at FinStack
May 2025 - August 2025 | FinStack | Backend Intern
Previously built high-throughput webhook workers in Node.js.

EDUCATION
B.Tech in Computer Science, IIT Bombay, 2026

PROJECTS
LedgerFlow | Open-source double-entry reconciliation service in TypeScript | https://github.com/ananyadev/ledgerflow

SKILLS
TypeScript, Node.js, PostgreSQL, React, Docker
`;

    const res = extractResumeDeterministically(sample);
    expect(res.extracted.college).toContain('IIT Bombay');
    expect(res.extracted.education[0]?.institution).toContain('IIT Bombay');
    expect(res.extracted.graduationYear).toBe(2026);
    expect(res.extracted.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Node.js', 'PostgreSQL', 'React', 'Docker']),
    );
    expect(res.extracted.interests).toContain('Fintech');
    expect(res.extracted.githubUrl).toContain('github.com/ananyadev');
    expect(res.extracted.linkedinUrl).toContain('linkedin.com/in/ananyadev');
    expect(res.extracted.projects.length).toBeGreaterThanOrEqual(1);
    expect(res.extracted.projects[0]?.name).toBe('LedgerFlow');
    expect(res.fieldEvidence.college).toContain('IIT Bombay');
    expect(res.fieldConfidence.portfolioUrl).toBe('LOW');
    expect(res.needsReviewFields).toContain('portfolioUrl');
  });

  it('marks sparse resume fields for review without inventing data', () => {
    const res = extractResumeDeterministically('Rohan Nair\nrohan@example.com');
    expect(res.extracted.college).toBeNull();
    expect(res.extracted.skills).toEqual([]);
    expect(res.needsReviewFields).toContain('college');
    expect(res.needsReviewFields).toContain('degree');
    expect(res.needsReviewFields).toContain('skills');
  });

  it('parses right-aligned headers, degree-above-institution, wrapped bullets, and 3 project stacks accurately', () => {
    const sample = `
Rohan Kulkarni
+91-9000011111 | rohan.kulkarni@example.org | GitHub | LinkedIn

EDUCATION
Indian Institute of Information Technology Pune\t2023 – 2027
Bachelor of Technology (B.Tech) in Computer Science and Engineering

EXPERIENCE
Kestrel Cloud Pvt Ltd\tJun 2025 – Aug 2025
Backend Developer Intern
• Engineered distributed API gateways with rate limiting and idempotent order orchestrat-
tion across multi-region queues.
• Cut P95 SQL query latency by 35% using composite indexing and connection pooling.

PROJECTS
PulseGrid — Multi-Tenant SaaS Incident Console\tGitHub
• Built role-based access control, JWT authentication, and webhook retry workers in TypeScript.
Tech Stack: Node.js, Express.js, MongoDB, MySQL, JWT, React, Tailwind CSS
QueueVault — Distributed Job & Inventory Consistency Engine\tGitHub
• Implemented atomic state transitions to prevent duplicate processing under concurrent load.
Tech Stack: Node.js, Express.js, MongoDB, MySQL, REST APIs, JWT
RouteWatch — Civic Issue Routing & Verification Platform\tGitHub
• Built geospatial intake endpoints with schema validation and status tracking dashboards.
Tech Stack: Node.js, Express.js, MongoDB, JavaScript, HTML, CSS

TECHNICAL SKILLS
Languages: JavaScript, TypeScript, Java, SQL
Frameworks & Databases: Node.js, Express.js, React, MongoDB, MySQL, PostgreSQL
CS Fundamentals: Data Structures & Algorithms, OOP, Operating
Systems, DBMS, Computer Networks
`;

    const res = extractResumeDeterministically(sample);

    // Education: institution + degree + specialization + range
    expect(res.extracted.education).toHaveLength(1);
    expect(res.extracted.education[0]).toMatchObject({
      institution: 'Indian Institute of Information Technology Pune',
      degree: 'Bachelor of Technology (B.Tech)',
      field: 'Computer Science and Engineering',
      startYear: 2023,
      graduationYear: 2027,
    });
    expect(res.extracted.college).toBe('Indian Institute of Information Technology Pune');
    expect(res.extracted.graduationYear).toBe(2027);

    // Experience: past internship stays in pastCompanies; currentRole/location/years stay null for review
    expect(res.extracted.pastCompanies).toHaveLength(1);
    expect(res.extracted.pastCompanies[0]?.company).toBe('Kestrel Cloud Pvt Ltd');
    expect(res.extracted.pastCompanies[0]?.role).toBe('Backend Developer Intern');
    expect(res.extracted.pastCompanies[0]?.duration).toBe('June 2025 – August 2025');
    expect(res.extracted.currentRole).toBeNull();
    expect(res.extracted.currentLocation).toBeNull();
    expect(res.extracted.yearsOfExperience).toBeNull();
    expect(res.needsReviewFields).toEqual(
      expect.arrayContaining(['currentRole', 'currentLocation', 'yearsOfExperience', 'summary']),
    );

    // Projects: exactly 3 distinct projects, stripped of trailing GitHub badge, wrapped stack & bullets preserved, no fabricated links
    expect(res.extracted.projects).toHaveLength(3);
    expect(res.extracted.projects.map((p) => p.name)).toEqual([
      'PulseGrid',
      'QueueVault',
      'RouteWatch',
    ]);
    expect(res.extracted.projects[0]?.description).toBe('Multi-Tenant SaaS Incident Console');
    expect(res.extracted.projects[0]?.url).toBe('');
    expect(res.extracted.projects[0]?.techStack).toEqual(
      expect.arrayContaining(['Node.js', 'Express.js', 'MongoDB', 'MySQL', 'JWT', 'React', 'Tailwind CSS']),
    );
    expect(res.extracted.projects[0]?.highlights?.[0]).toContain('role-based access control');

    expect(res.extracted.projects[1]?.techStack).toEqual(
      expect.arrayContaining(['Node.js', 'Express.js', 'MongoDB', 'MySQL', 'REST APIs', 'JWT']),
    );
    expect(res.extracted.projects[2]?.techStack).toEqual(
      expect.arrayContaining(['Node.js', 'Express.js', 'MongoDB', 'JavaScript', 'HTML', 'CSS']),
    );

    // Wrapped skill category line stays intact ("Operating Systems", not split into "Operating" / "Systems")
    expect(res.extracted.skills).toContain('Operating Systems');
    expect(res.extracted.skills).not.toContain('Operating');
    expect(res.extracted.skills).not.toContain('Systems');

    // Unlinked header labels ("GitHub | LinkedIn") are not fabricated when no URL is present
    expect(res.extracted.githubUrl).toBeNull();
    expect(res.extracted.linkedinUrl).toBeNull();
    expect(res.fieldEvidence.college).toBeTruthy();
    expect(res.fieldEvidence.projects).toContain('PulseGrid');
  });

  it('keeps genuine two-column sidebar PDF content separated and attaches PDF URI annotations', async () => {
    const blocks: SyntheticTextBlock[] = [
      // Full-width / top header
      { text: 'Rhea Sengupta', x: 36, y: 740 },
      { text: 'Bengaluru, India | rhea@example.dev', x: 36, y: 722 },

      // Left sidebar column (x around 36..170)
      { text: 'EDUCATION', x: 36, y: 680 },
      { text: 'NIT Surathkal', x: 36, y: 664 },
      { text: 'B.Tech in Information Technology', x: 36, y: 650 },
      { text: '2022 - 2026', x: 36, y: 636 },
      { text: 'SKILLS', x: 36, y: 604 },
      { text: 'TypeScript, Node.js, PostgreSQL,', x: 36, y: 588 },
      { text: 'Docker, Redis', x: 36, y: 574 },

      // Right main column (x >= 235) — overlapping Y coordinates with left column!
      { text: 'EXPERIENCE', x: 240, y: 680 },
      { text: 'PayMesh Systems | May 2025 - Jul 2025', x: 240, y: 664 },
      { text: 'Software Engineering Intern', x: 240, y: 650 },
      { text: '- Built idempotent settlement webhooks in Node.js.', x: 240, y: 636 },
      { text: 'PROJECTS', x: 240, y: 604 },
      { text: 'LedgerPulse - Real-time Payout Monitor', x: 240, y: 588 },
      { text: 'Tech Stack: TypeScript, PostgreSQL, Redis', x: 240, y: 574 },
      { text: 'GitHub', x: 520, y: 588 },
    ];

    const annots: SyntheticLinkAnnot[] = [
      { rect: [516, 584, 560, 598], url: 'https://github.com/rheasengupta/ledgerpulse' },
    ];

    const pdfBuf = buildPositionedPdfBuffer(blocks, annots);
    const layout = await extractPdfLayout(pdfBuf);

    // Ensure sidebar Skills did not merge on same line as right-column Projects
    const lineTexts = layout.lines.map((l) => `${l.text}${l.rightColumn ? ' | ' + l.rightColumn : ''}`);
    expect(lineTexts.some((t) => t.includes('NIT Surathkal') && t.includes('PayMesh Systems'))).toBe(false);

    const { parsed } = await parseResumePdfBuffer(pdfBuf);
    expect(parsed.extracted.currentLocation).toBe('Bengaluru');
    expect(parsed.extracted.education[0]).toMatchObject({
      institution: 'NIT Surathkal',
      degree: 'B.Tech',
      field: 'Information Technology',
      startYear: 2022,
      graduationYear: 2026,
    });
    expect(parsed.extracted.pastCompanies[0]).toMatchObject({
      company: 'PayMesh Systems',
      role: 'Software Engineering Intern',
    });
    expect(parsed.extracted.projects).toHaveLength(1);
    expect(parsed.extracted.projects[0]?.name).toBe('LedgerPulse');
    expect(parsed.extracted.projects[0]?.url).toBe('https://github.com/rheasengupta/ledgerpulse');
    expect(parsed.extracted.projects[0]?.techStack).toEqual(
      expect.arrayContaining(['TypeScript', 'PostgreSQL', 'Redis']),
    );
  });

  it('normalizes clear skill aliases without merging distinct technologies and preserves evidence', () => {
    // Deterministic alias canonicalization unit checks
    expect(canonicalizeSkillName('React.js')).toBe('React');
    expect(canonicalizeSkillName('ReactJS')).toBe('React');
    expect(canonicalizeSkillName('RESTful APIs')).toBe('REST APIs');
    expect(canonicalizeSkillName('REST API')).toBe('REST APIs');
    expect(canonicalizeSkillName('NodeJS')).toBe('Node.js');
    expect(canonicalizeSkillName('Tailwind')).toBe('Tailwind CSS');

    // Genuinely distinct technologies must stay separate
    expect(canonicalizeSkillName('React Native')).toBe('React Native');
    expect(canonicalizeSkillName('JavaScript')).toBe('JavaScript');
    expect(canonicalizeSkillName('Java')).toBe('Java');
    expect(canonicalizeSkillName('C++')).toBe('C++');
    expect(canonicalizeSkillName('C')).toBe('C');
    expect(canonicalizeSkillName('GraphQL')).toBe('GraphQL');
    expect(canonicalizeSkillName('PostgreSQL')).toBe('PostgreSQL');
    expect(canonicalizeSkillName('MySQL')).toBe('MySQL');

    const sample = `
Meera Patel
meera@example.com

PROJECTS
SyncBoard — Collaborative Task Board\tGitHub
• Built real-time React.js frontend with RESTful APIs and GraphQL queries.
Tech Stack: NodeJS, ExpressJS, React.js, RESTful APIs, PostgreSQL

TECHNICAL SKILLS
Frameworks: React, React.js, React Native, Node.js, NodeJS, Express, Express.js
APIs & Data: RESTful APIs, REST APIs, GraphQL, PostgreSQL, MySQL, Java, JavaScript
`;

    const res = extractResumeDeterministically(sample);

    // Consolidated canonical skills without duplicate alias pills
    expect(res.extracted.skills.filter((s) => s.toLowerCase() === 'react')).toHaveLength(1);
    expect(res.extracted.skills).not.toContain('React.js');
    expect(res.extracted.skills.filter((s) => s.toLowerCase() === 'rest apis')).toHaveLength(1);
    expect(res.extracted.skills).not.toContain('RESTful APIs');
    expect(res.extracted.skills.filter((s) => s.toLowerCase() === 'node.js')).toHaveLength(1);
    expect(res.extracted.skills.filter((s) => s.toLowerCase() === 'express.js')).toHaveLength(1);

    // Distinct technologies remain intact
    expect(res.extracted.skills).toEqual(
      expect.arrayContaining(['React', 'React Native', 'GraphQL', 'PostgreSQL', 'MySQL', 'Java', 'JavaScript']),
    );

    // Project tech stack also normalizes cleanly
    expect(res.extracted.projects[0]?.techStack).toEqual(
      expect.arrayContaining(['Node.js', 'Express.js', 'React', 'REST APIs', 'PostgreSQL']),
    );
    expect(res.extracted.projects[0]?.techStack).not.toContain('React.js');

    // Original raw terms & alias consolidation note preserved in fieldEvidence
    expect(res.fieldEvidence.skills).toContain('React.js -> React');
    expect(res.fieldEvidence.skills).toContain('RESTful APIs -> REST APIs');
  });

  it('extracts all 3 projects when only the first has a link/dash and subsequent projects use colons, standalone titles, or separate link sublines', () => {
    const sample = `
Kavya Sharma
kavya@example.dev | Bengaluru

TECHNICAL PROJECTS
PulsePay — Real-time UPI Split Engine\thttps://github.com/kavyadev/pulsepay
• Built webhook retry workers and idempotent payment ledgers in TypeScript.
Tech Stack: TypeScript, Node.js, PostgreSQL, Redis

TraceLite: Distributed Log Aggregator & Search Index
• Engineered streaming ingestion pipelines handling 5k events per second.
Technologies Used: Go, Kafka, ClickHouse, Docker
Live Demo: https://tracelite.vercel.app

SchemaGuard
Automated zero-downtime PostgreSQL migration verifier for pull requests.
• Validates lock timeouts and backward-compatible column changes in CI.
Built with: Node.js, PostgreSQL, GitHub Actions

CERTIFICATIONS
AWS Certified Cloud Practitioner (2025)
`;

    const res = extractResumeDeterministically(sample);

    expect(res.extracted.projects).toHaveLength(3);
    expect(res.extracted.projects.map((p) => p.name)).toEqual([
      'PulsePay',
      'TraceLite',
      'SchemaGuard',
    ]);

    expect(res.extracted.projects[0]?.description).toBe('Real-time UPI Split Engine');
    expect(res.extracted.projects[0]?.url).toBe('https://github.com/kavyadev/pulsepay');
    expect(res.extracted.projects[0]?.techStack).toEqual(
      expect.arrayContaining(['TypeScript', 'Node.js', 'PostgreSQL', 'Redis']),
    );
    expect(res.extracted.projects[0]?.highlights).toEqual([
      'Built webhook retry workers and idempotent payment ledgers in TypeScript.',
    ]);

    expect(res.extracted.projects[1]?.description).toBe('Distributed Log Aggregator & Search Index');
    expect(res.extracted.projects[1]?.url).toBe('https://tracelite.vercel.app');
    expect(res.extracted.projects[1]?.techStack).toEqual(
      expect.arrayContaining(['Go', 'Kafka', 'ClickHouse', 'Docker']),
    );
    expect(res.extracted.projects[1]?.highlights).toEqual([
      'Engineered streaming ingestion pipelines handling 5k events per second.',
    ]);

    expect(res.extracted.projects[2]?.description).toContain(
      'Automated zero-downtime PostgreSQL migration verifier',
    );
    expect(res.extracted.projects[2]?.url).toBe('');
    expect(res.extracted.projects[2]?.techStack).toEqual(
      expect.arrayContaining(['Node.js', 'PostgreSQL', 'GitHub Actions']),
    );
    // Trailing Certifications section must not bleed into SchemaGuard highlights or become a project
    expect(res.extracted.projects[2]?.highlights?.join(' ')).not.toContain('AWS Certified');
  });

  it('extracts numbered and parenthesized projects of arbitrary count without treating internships or education as projects', () => {
    const sample = `
Devansh Rao
devansh@example.com

EDUCATION
IIIT Hyderabad
B.Tech in Computer Science, 2022 - 2026

EXPERIENCE
Nimbus Labs | May 2025 - Jul 2025
Backend Engineering Intern
• Reduced API p99 latency by 40% via Redis read-through caching.

PROJECTS
1. VaultSync (TypeScript, Express.js, MongoDB)
Encrypted environment variable syncing CLI for small engineering teams.
• Implemented end-to-end key wrapping before cloud persistence.
GitHub: https://github.com/devanshrao/vaultsync

2. FlowBench (Python, FastAPI, PostgreSQL)
• Built automated API benchmark runner with regression threshold alerts.

3. EdgeCache (Go, Redis, Docker)
• Designed LRU cache proxy with health-checked upstream pooling.

4. QueryLens (React, Node.js, GraphQL)
• Created interactive GraphQL query complexity visualizer.
`;

    const res = extractResumeDeterministically(sample);

    expect(res.extracted.education).toHaveLength(1);
    expect(res.extracted.pastCompanies).toHaveLength(1);
    expect(res.extracted.pastCompanies[0]?.company).toBe('Nimbus Labs');

    // Should extract all 4 distinct projects (not limited to 1 or hardcoded at 3)
    expect(res.extracted.projects).toHaveLength(4);
    expect(res.extracted.projects.map((p) => p.name)).toEqual([
      'VaultSync',
      'FlowBench',
      'EdgeCache',
      'QueryLens',
    ]);
    expect(res.extracted.projects[0]?.description).toContain('Encrypted environment variable syncing CLI');
    expect(res.extracted.projects[0]?.techStack).toEqual(
      expect.arrayContaining(['TypeScript', 'Express.js', 'MongoDB']),
    );
    expect(res.extracted.projects[0]?.url).toBe('https://github.com/devanshrao/vaultsync');
    expect(res.extracted.projects[1]?.techStack).toEqual(
      expect.arrayContaining(['Python', 'FastAPI', 'PostgreSQL']),
    );
    expect(res.extracted.projects[2]?.techStack).toEqual(
      expect.arrayContaining(['Go', 'Redis', 'Docker']),
    );
    expect(res.extracted.projects[3]?.techStack).toEqual(
      expect.arrayContaining(['React', 'Node.js', 'GraphQL']),
    );
  });

  it('extracts 3 positioned PDF projects even when headers carry right-aligned dates instead of GitHub badges', async () => {
    const blocks: SyntheticTextBlock[] = [
      { text: 'Nikhil Verma', x: 40, y: 745 },
      { text: 'nikhil@example.in', x: 40, y: 730 },
      { text: 'PROJECTS', x: 40, y: 700 },
      { text: 'FinLedger - Reconciliation API', x: 40, y: 682 },
      { text: 'Jan 2025 - Mar 2025', x: 470, y: 682 },
      { text: '- Built idempotent ledger postings with PostgreSQL transactions.', x: 48, y: 668 },
      { text: 'Tech Stack: TypeScript, Node.js, PostgreSQL', x: 48, y: 654 },
      { text: 'QueuePilot', x: 40, y: 632 },
      { text: 'Oct 2024 - Dec 2024', x: 470, y: 632 },
      { text: '- Implemented dead-letter queue replay worker using Redis Streams.', x: 48, y: 618 },
      { text: 'Stack: Go, Redis, Docker', x: 48, y: 604 },
      { text: 'DocuQuery', x: 40, y: 582 },
      { text: 'Jul 2024 - Sep 2024', x: 470, y: 582 },
      { text: '- Built semantic PDF search API using Python and FastAPI.', x: 48, y: 568 },
    ];

    const annots: SyntheticLinkAnnot[] = [
      { rect: [40, 631, 110, 642], url: 'https://github.com/nikhil/queuepilot' },
    ];

    const pdfBuf = buildPositionedPdfBuffer(blocks, annots);
    const { parsed } = await parseResumePdfBuffer(pdfBuf);

    expect(parsed.extracted.projects).toHaveLength(3);
    expect(parsed.extracted.projects.map((p) => p.name)).toEqual([
      'FinLedger',
      'QueuePilot',
      'DocuQuery',
    ]);
    expect(parsed.extracted.projects[0]?.description).toBe('Reconciliation API');
    expect(parsed.extracted.projects[1]?.url).toBe('https://github.com/nikhil/queuepilot');
    expect(parsed.extracted.projects[1]?.techStack).toEqual(
      expect.arrayContaining(['Go', 'Redis', 'Docker']),
    );
    expect(parsed.extracted.projects[2]?.techStack).toEqual(
      expect.arrayContaining(['Python', 'FastAPI']),
    );
  });

  it('merges wrapped Tech Stack continuations without treating them as new project headers', () => {
    const sample = `
Candidate Demo
candidate@example.com — +91-9000022222 — GitHub — LinkedIn

Experience
Frontend Developer Intern — KAPI Technologies\tJan 2025 – Apr 2025
• Architected core portal modules delivering secure workflows and interactive analytics dashboards.

Education
Bachelor of Technology (B.Tech)
VNR Vignana Jyothi Institute of Engineering and Technology - ( GPA: 9.18/10 )\t2023 – 2027
Computer Science and Engineering

Projects
Conclude One — Enterprise Agentic Decision Intelligence Platform
• Built an enterprise agentic platform using LangGraph, LangChain and ChromaDB to orchestrate specialized AI agents for enterprise decision-making.
• Developed RAG pipelines integrating meeting transcripts, CRM records, emails, and enterprise knowledge.
• Designed planner, knowledge, recommendation, risk, and explainability agents while reducing LLM inference calls.
Tech Stack: Node.js, Express.js, React, MongoDB, LangGraph, LangChain, ChromaDB, Gemini/OpenRouter, Tailwind CSS
Privacy Preserving Federated Learning Framework for healthcare Networks
• Spearheaded the design and execution of a privacy-preserving federated learning framework for decentralized healthcare networks across 3 simulated medical nodes.
• Designed a novel Trust-Based Secure Federated Aggregation (TSFA) mechanism to isolate malicious updates.
• Programmed end-to-end encryption workflows using Differential Privacy and Homomorphic Encryption protocols, bench-
marking performance against FedAvg and FedProx to achieve a 95% accuracy retention rate.
Tech Stack: Python, TensorFlow/PyTorch, Scikit-learn, Numpy, Pandas, Federated Learning, Flower framework,Differential
Privacy, Homomorphic Encryption
Comparative Study of Prosody Modeling in Multilingual TTS Systems
• Conducted an in-depth comparative analysis of state-of-the-art XTTS, VITS, and FastSpeech-2 architectures, investigating speaker conditioning dynamics, latent audio representations, and neural Text-to-Speech prosody modeling.
• Formulated an automated multilingual speech synthesis and feature analysis pipeline using Coqui XTTS to programmatically extract core prosodic features (pitch, energy, and duration) across English and Hindi speech datasets.
Tech Stack: Python, PyTorch, Coqui TTS, Librosa, NumPy, Matplotlib, Transformers

Technical Skills
Languages & Web: C, C++, Python, JavaScript, React.js, HTML, CSS
`;

    const res = extractResumeDeterministically(sample);

    expect(res.extracted.projects).toHaveLength(3);
    expect(res.extracted.projects.map((p) => p.name)).toEqual([
      'Conclude One',
      'Privacy Preserving Federated Learning Framework for healthcare Networks',
      'Comparative Study of Prosody Modeling in Multilingual TTS Systems',
    ]);

    expect(res.extracted.projects[0]?.description).toBe(
      'Enterprise Agentic Decision Intelligence Platform',
    );
    expect(res.extracted.projects[0]?.highlights).toHaveLength(3);

    expect(res.extracted.projects[1]?.highlights).toHaveLength(3);
    expect(res.extracted.projects[1]?.highlights?.[2]).toContain('benchmarking performance');
    expect(res.extracted.projects[1]?.techStack).toEqual(
      expect.arrayContaining([
        'Python',
        'TensorFlow',
        'PyTorch',
        'Scikit-learn',
        'NumPy',
        'Pandas',
        'Federated Learning',
        'Flower framework',
        'Differential Privacy',
        'Homomorphic Encryption',
      ]),
    );
    expect(res.extracted.projects.map((p) => p.name)).not.toContain(
      'Privacy, Homomorphic Encryption',
    );

    expect(res.extracted.projects[2]?.highlights).toHaveLength(2);
    expect(res.extracted.projects[2]?.highlights?.[0]).toContain('XTTS, VITS, and FastSpeech-2');
    expect(res.extracted.projects[2]?.highlights?.[1]).toContain('Coqui XTTS');
    expect(res.extracted.projects[2]?.techStack).toEqual(
      expect.arrayContaining([
        'Python',
        'PyTorch',
        'Coqui TTS',
        'Librosa',
        'NumPy',
        'Matplotlib',
        'Transformers',
      ]),
    );
  });
});
