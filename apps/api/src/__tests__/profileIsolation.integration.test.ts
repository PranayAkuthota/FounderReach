import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { seedStartupDatabase } from '../services/seed.service.js';

function buildResumePdfBuffer(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const streamLines = ['BT', '/F1 10 Tf'];
  let y = 740;
  for (const line of lines) {
    streamLines.push(`1 0 0 1 40 ${y} Tm (${esc(line)}) Tj`);
    y -= 15;
  }
  streamLines.push('ET');
  const stream = streamLines.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const USER_A_EMAIL = 'iso-profile-a@example.test';
const USER_B_EMAIL = 'iso-profile-b@example.test';

describe('Multi-user profile & resume isolation (never leak or prefill another user profile)', () => {
  const app = createApp();
  let tokenA = '';
  let userAId = '';
  let tokenB = '';
  let userBId = '';

  beforeAll(async () => {
    await prisma.$connect();
    await seedStartupDatabase(prisma);
    await prisma.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL] } },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL] } },
    });
    await prisma.$disconnect();
  });

  it('gives new User A an empty profile, saves User A resume data exclusively for A, gives new User B an empty profile with zero A data, and keeps A/B isolated on account switch', async () => {
    // 1. Register User A -> initial profile is strictly empty except account identity
    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Candidate',
      email: USER_A_EMAIL,
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    tokenA = regA.body.token as string;
    userAId = regA.body.user.id as string;

    const initialProfileA = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(initialProfileA.status).toBe(200);
    expect(initialProfileA.body.latestResume).toBeNull();
    expect(initialProfileA.body.profile).toMatchObject({
      userId: userAId,
      fullName: 'Alice Candidate',
      email: USER_A_EMAIL,
      college: null,
      degree: null,
      currentRole: null,
      summary: null,
      education: [],
      pastCompanies: [],
      projects: [],
      skills: [],
      interests: [],
      preferredSectors: [],
      preferredLocations: [],
      targetRoles: [],
      onboardingCompleted: false,
    });

    // 2. User A uploads a PDF resume containing Conclude One and saves it
    const pdfA = buildResumePdfBuffer([
      'Alice Candidate',
      'Bengaluru, India | alice@example.test',
      'EDUCATION',
      'IIT Madras | B.Tech in Computer Science | 2022 - 2026',
      'PROJECTS',
      'Conclude One - Enterprise Agentic Decision Intelligence Platform',
      '- Orchestrated LangGraph RAG workflows across TypeScript and PostgreSQL.',
      'Tech Stack: TypeScript, Node.js, PostgreSQL, React',
    ]);

    const uploadA = await request(app)
      .post('/api/profile/resume')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('resume', pdfA, 'alice-resume.pdf');
    expect(uploadA.status).toBe(200);
    expect(uploadA.body.extracted.projects[0]?.name).toBe('Conclude One');

    const saveA = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        college: 'IIT Madras',
        degree: 'B.Tech',
        summary: 'Backend engineer building multi-agent decision platforms.',
        skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'React'],
        interests: ['AI & LLM Applications'],
        preferredSectors: ['AI & Generative AI'],
        preferredLocations: ['Bengaluru'],
        targetRoles: ['Backend Engineer'],
        education: uploadA.body.extracted.education,
        projects: uploadA.body.extracted.projects,
        onboardingCompleted: true,
      });
    expect(saveA.status).toBe(200);
    expect(saveA.body.profile.projects[0]?.name).toBe('Conclude One');

    // 3. Register User B -> must receive a completely empty profile containing NONE of User A's info
    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Bob Developer',
      email: USER_B_EMAIL,
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.token as string;
    userBId = regB.body.user.id as string;

    const initialProfileB = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(initialProfileB.status).toBe(200);
    expect(initialProfileB.body.latestResume).toBeNull();
    expect(initialProfileB.body.profile).toMatchObject({
      userId: userBId,
      fullName: 'Bob Developer',
      email: USER_B_EMAIL,
      college: null,
      degree: null,
      currentRole: null,
      summary: null,
      education: [],
      pastCompanies: [],
      projects: [],
      skills: [],
      interests: [],
      preferredSectors: [],
      preferredLocations: [],
      targetRoles: [],
      onboardingCompleted: false,
    });
    expect(JSON.stringify(initialProfileB.body)).not.toContain('Conclude One');
    expect(JSON.stringify(initialProfileB.body)).not.toContain('IIT Madras');

    // 4. User B uploads a completely different resume and saves only User B's info
    const pdfB = buildResumePdfBuffer([
      'Bob Developer',
      'Pune, India | bob@example.test',
      'EDUCATION',
      'COEP Pune | B.Tech in IT | 2021 - 2025',
      'PROJECTS',
      'LedgerSync - Automated Invoice Reconciliation Engine',
      '- Built Python FastAPI workers with Docker and Redis.',
      'Tech Stack: Python, FastAPI, Docker, Redis',
    ]);

    const uploadB = await request(app)
      .post('/api/profile/resume')
      .set('Authorization', `Bearer ${tokenB}`)
      .attach('resume', pdfB, 'bob-resume.pdf');
    expect(uploadB.status).toBe(200);
    expect(uploadB.body.extracted.projects.map((p: { name: string }) => p.name)).toEqual([
      'LedgerSync',
    ]);

    const saveB = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        college: 'COEP Pune',
        degree: 'B.Tech',
        skills: ['Python', 'FastAPI', 'Docker', 'Redis'],
        projects: uploadB.body.extracted.projects,
        onboardingCompleted: true,
      });
    expect(saveB.status).toBe(200);

    // 5. Switch back and forth between A and B -> existing User A profile intact, User B isolated
    const checkA = await request(app).get('/api/profile').set('Authorization', `Bearer ${tokenA}`);
    expect(checkA.status).toBe(200);
    expect(checkA.body.profile.userId).toBe(userAId);
    expect(checkA.body.profile.college).toBe('IIT Madras');
    expect(checkA.body.profile.projects.map((p: { name: string }) => p.name)).toEqual([
      'Conclude One',
    ]);
    expect(checkA.body.latestResume?.fileName).toBe('alice-resume.pdf');

    const checkB = await request(app).get('/api/profile').set('Authorization', `Bearer ${tokenB}`);
    expect(checkB.status).toBe(200);
    expect(checkB.body.profile.userId).toBe(userBId);
    expect(checkB.body.profile.college).toBe('COEP Pune');
    expect(checkB.body.profile.projects.map((p: { name: string }) => p.name)).toEqual([
      'LedgerSync',
    ]);
    expect(checkB.body.latestResume?.fileName).toBe('bob-resume.pdf');

    // 6. If a user's CandidateProfile row is missing, GET /api/profile recreates ONLY an empty row for that userId (never another user's profile)
    await prisma.candidateProfile.delete({ where: { userId: userBId } });
    const recreatedB = await request(app).get('/api/profile').set('Authorization', `Bearer ${tokenB}`);
    expect(recreatedB.status).toBe(200);
    expect(recreatedB.body.profile.userId).toBe(userBId);
    expect(recreatedB.body.profile.projects).toEqual([]);
    expect(recreatedB.body.profile.college).toBeNull();
    // User A's existing profile stays untouched
    const stillIntactA = await request(app).get('/api/profile').set('Authorization', `Bearer ${tokenA}`);
    expect(stillIntactA.body.profile.projects[0]?.name).toBe('Conclude One');
  });
});
