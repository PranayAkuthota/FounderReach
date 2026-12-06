import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

/**
 * Generates a minimal, valid single-page PDF binary containing the supplied ASCII lines.
 * Used to test real end-to-end Multer + magic-byte validation + pdf-parse extraction.
 */
function buildTestPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines
    .map((line) => line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'))
    .map((line, idx) => `${idx === 0 ? '' : '0 -16 Td '}(${line}) Tj`)
    .join('\n');

  const streamContent = `BT\n/F1 11 Tf\n50 750 Td\n${escapedLines}\nET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    const off = String(offsets[i]).padStart(10, '0');
    pdf += `${off} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

describe('Milestone 1 — Real PostgreSQL Auth, Profile & Resume Integration', () => {
  const app = createApp();

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.resume.deleteMany();
    await prisma.candidateSkill.deleteMany();
    await prisma.candidateProfile.deleteMany();
    await prisma.outreachCampaign.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.resume.deleteMany();
    await prisma.candidateSkill.deleteMany();
    await prisma.candidateProfile.deleteMany();
    await prisma.outreachCampaign.deleteMany();
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('registers a new user, hashes password, rejects duplicate registration, and supports login + /me', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Rohan Kulkarni',
      email: 'rohan@example.in',
      password: 'Password123!',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();
    expect(regRes.body.user.email).toBe('rohan@example.in');
    expect(regRes.body.user.passwordHash).toBeUndefined();

    // Verify password is stored hashed in PostgreSQL, not plain text
    const dbUser = await prisma.user.findUnique({ where: { email: 'rohan@example.in' } });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash).not.toBe('Password123!');
    expect(dbUser!.passwordHash.startsWith('$2')).toBe(true);

    // Duplicate registration rejected
    const dupRes = await request(app).post('/api/auth/register').send({
      fullName: 'Rohan Duplicate',
      email: 'rohan@example.in',
      password: 'Password123!',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    // Invalid credentials rejected
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'rohan@example.in',
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const goodLogin = await request(app).post('/api/auth/login').send({
      email: 'rohan@example.in',
      password: 'Password123!',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.token).toBeTruthy();

    // Protected /api/auth/me rejects unauthenticated and accepts valid token
    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);

    const authMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${goodLogin.body.token}`);
    expect(authMe.status).toBe(200);
    expect(authMe.body.user.email).toBe('rohan@example.in');
  });

  it('enforces profile creation, editing, persistence, and strict user data isolation', async () => {
    const userA = await request(app).post('/api/auth/register').send({
      fullName: 'User Alpha',
      email: 'alpha@example.in',
      password: 'Password123!',
    });
    const tokenA = userA.body.token as string;

    // Update profile for User A
    const updateRes = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        fullName: 'User Alpha Updated',
        phone: '+91 98765 00001',
        currentLocation: 'Bengaluru',
        college: 'BITS Pilani',
        degree: 'B.E. Computer Science',
        graduationYear: 2026,
        currentRole: 'Founding Engineer Intern',
        yearsOfExperience: 1,
        summary: 'Full-stack TypeScript and PostgreSQL builder.',
        skills: ['TypeScript', 'React', 'PostgreSQL'],
        interests: ['Developer Tools', 'AI & LLM Applications'],
        preferredSectors: ['DevTools', 'SaaS'],
        preferredLocations: ['Bengaluru', 'Remote'],
        targetRoles: ['Founding Engineer'],
        linkedinUrl: 'https://linkedin.com/in/useralpha',
        onboardingCompleted: true,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.profile.college).toBe('BITS Pilani');
    expect(updateRes.body.profile.skills).toHaveLength(3);
    expect(updateRes.body.profile.completenessScore).toBeGreaterThanOrEqual(70);

    // Re-fetch to confirm persistence across requests
    const fetchA = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(fetchA.status).toBe(200);
    expect(fetchA.body.profile.fullName).toBe('User Alpha Updated');
    expect(fetchA.body.profile.college).toBe('BITS Pilani');

    // Register User B and confirm strict isolation
    const userB = await request(app).post('/api/auth/register').send({
      fullName: 'User Beta',
      email: 'beta@example.in',
      password: 'Password123!',
    });
    const tokenB = userB.body.token as string;

    const fetchB = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(fetchB.status).toBe(200);
    expect(fetchB.body.profile.fullName).toBe('User Beta');
    expect(fetchB.body.profile.college).toBeNull();
    expect(fetchB.body.profile.skills).toHaveLength(0);
    expect(fetchB.body.latestResume).toBeNull();
  });

  it('validates uploaded resume files and extracts real PDF content into PostgreSQL', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Meera Nair',
      email: 'meera@example.in',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    // Reject spoofed .pdf with non-PDF bytes
    const spoofedRes = await request(app)
      .post('/api/profile/resume')
      .set('Authorization', `Bearer ${token}`)
      .attach('resume', Buffer.from('not-a-real-pdf-script'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.body.error.code).toBe('INVALID_PDF_SIGNATURE');

    // Reject non-PDF extension
    const txtRes = await request(app)
      .post('/api/profile/resume')
      .set('Authorization', `Bearer ${token}`)
      .attach('resume', Buffer.from('plain text'), {
        filename: 'resume.txt',
        contentType: 'text/plain',
      });
    expect(txtRes.status).toBe(400);

    // Upload real valid PDF
    const pdfBuffer = buildTestPdfBuffer([
      'Meera Nair',
      'Bengaluru, India',
      'meera@example.in',
      'Education',
      'IIT Delhi - B.Tech Computer Science 2025',
      'Experience',
      'Backend Intern - Zerodha | 2024 - 2025',
      'Skills',
      'TypeScript, Go, PostgreSQL, Docker, React',
      'Interests',
      'Fintech, Developer Tools',
    ]);

    const uploadRes = await request(app)
      .post('/api/profile/resume')
      .set('Authorization', `Bearer ${token}`)
      .attach('resume', pdfBuffer, {
        filename: 'meera_resume.pdf',
        contentType: 'application/pdf',
      });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.fileName).toBe('meera_resume.pdf');
    expect(uploadRes.body.extracted.email).toBe('meera@example.in');
    expect(uploadRes.body.extracted.college).toContain('IIT Delhi');
    expect(uploadRes.body.extracted.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Go', 'PostgreSQL', 'Docker', 'React']),
    );
    expect(uploadRes.body.extracted.pastCompanies.length).toBeGreaterThanOrEqual(1);

    // Confirm resume metadata appears in GET /api/profile for Meera
    const profileRes = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.latestResume?.fileName).toBe('meera_resume.pdf');
  });
});

