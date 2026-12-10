import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { seedStartupDatabase } from '../services/seed.service.js';

describe('Milestone 4 — Real PostgreSQL Email Studio & Safe Test-Send Integration', () => {
  const app = createApp();
  let tokenA = '';
  let tokenB = '';
  let founderId = '';
  let founderEmail = 'pranay@signoz.io';

  beforeAll(async () => {
    await prisma.$connect();
    await seedStartupDatabase(prisma);

    await prisma.user.deleteMany({
      where: { email: { in: ['m4-user-a@example.in', 'm4-user-b@example.in'] } },
    });

    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Aarav Mehta',
      email: 'm4-user-a@example.in',
      password: 'Password123!',
    });
    tokenA = regA.body.token as string;

    await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        college: 'IIT Delhi',
        degree: 'B.Tech CS',
        currentRole: 'Backend Engineering Intern',
        currentLocation: 'Bengaluru',
        skills: ['Go', 'TypeScript', 'ClickHouse', 'React'],
        interests: ['Developer Tools'],
        preferredSectors: ['SaaS & Developer Tools'],
        targetRoles: ['Backend Engineer'],
        projects: [
          {
            name: 'OpenTrace Agent',
            description: 'Distributed tracing agent written in Go',
            techStack: ['Go', 'ClickHouse'],
            url: '',
          },
        ],
      });

    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Other Candidate',
      email: 'm4-user-b@example.in',
      password: 'Password123!',
    });
    tokenB = regB.body.token as string;

    const signozFounder = await prisma.founder.findFirstOrThrow({
      where: { startup: { slug: 'signoz' }, firstName: 'Pranay' },
      include: { contacts: { where: { isPrimary: true } } },
    });
    founderId = signozFounder.id;
    founderEmail = signozFounder.contacts[0]?.email ?? 'pranay@signoz.io';
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: ['m4-user-a@example.in', 'm4-user-b@example.in'] } },
    });
    await prisma.$disconnect();
  });

  it('generates, edits, protects edits on regenerate, and enforces user isolation', async () => {
    // Generate draft for SigNoz founder
    const genRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        founderId,
        purpose: 'BACKEND',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });

    expect(genRes.status).toBe(201);
    const draft = genRes.body.draft;
    expect(draft.founderId).toBe(founderId);
    expect(draft.subject).toContain('SigNoz');
    expect(draft.body).toContain('OpenTrace Agent');
    expect(draft.explanation.commonalities.length).toBeGreaterThan(0);
    expect(draft.explanation.sourceReferences.length).toBeGreaterThan(0);
    expect(draft.activities[0]?.type).toBe('DRAFT_CREATED');

    // Retrieve list & single draft
    const listRes = await request(app)
      .get('/api/emails')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.drafts.some((d: { id: string }) => d.id === draft.id)).toBe(true);

    // User B isolation: cannot read, update, regenerate, test-send, or delete User A's draft
    const crossGet = await request(app)
      .get(`/api/emails/${draft.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossGet.status).toBe(404);

    const crossPatch = await request(app)
      .patch(`/api/emails/${draft.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ subject: 'Hacked Subject' });
    expect(crossPatch.status).toBe(404);

    // User A manually edits draft (autosave / save path)
    const editRes = await request(app)
      .patch(`/api/emails/${draft.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        subject: 'Custom Edited Subject — SigNoz',
        body: `${draft.body}\n\nP.S. Happy to share a short Go benchmark.`,
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.draft.isEdited).toBe(true);
    expect(editRes.body.draft.subject).toBe('Custom Edited Subject — SigNoz');

    // Regenerate without confirmOverwrite is rejected with 409 so edits are never lost silently
    const regenBlocked = await request(app)
      .post(`/api/emails/${draft.id}/regenerate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tone: 'WARM_CONVERSATIONAL', confirmOverwrite: false, useLocalAi: false });
    expect(regenBlocked.status).toBe(409);
    expect(regenBlocked.body.error.code).toBe('CONFIRM_OVERWRITE_REQUIRED');

    // Regenerate WITH confirmOverwrite succeeds
    const regenOk = await request(app)
      .post(`/api/emails/${draft.id}/regenerate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tone: 'WARM_CONVERSATIONAL', confirmOverwrite: true, useLocalAi: false });
    expect(regenOk.status).toBe(200);
    expect(regenOk.body.draft.isEdited).toBe(false);
    expect(regenOk.body.draft.tone).toBe('WARM_CONVERSATIONAL');
  });

  it('blocks founder recipients and arbitrary overrides while logging safe self-only preview', async () => {
    const genRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        founderId,
        purpose: 'INTERNSHIP',
        tone: 'PROFESSIONAL_NATURAL',
        length: 'SHORT',
        useLocalAi: false,
      });
    const draftId = genRes.body.draft.id as string;

    // Unverified account MUST be blocked with 403 EMAIL_NOT_VERIFIED before test sending
    const unverifiedSend = await request(app)
      .post(`/api/emails/${draftId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(unverifiedSend.status).toBe(403);
    expect(unverifiedSend.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    // Mark User A & User B verified for subsequent delivery/isolation assertions
    await prisma.user.updateMany({
      where: { email: { in: ['m4-user-a@example.in', 'm4-user-b@example.in'] } },
      data: { emailVerifiedAt: new Date() },
    });

    // Attempting to send to the real founder email MUST return 403
    const founderSend = await request(app)
      .post(`/api/emails/${draftId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ recipientEmail: founderEmail });
    expect(founderSend.status).toBe(403);
    expect(founderSend.body.error.code).toBe('FOUNDER_RECIPIENT_BLOCKED');

    // Attempting arbitrary recipient override MUST return 403
    const arbitrarySend = await request(app)
      .post(`/api/emails/${draftId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ recipientEmail: 'someone-else@gmail.com' });
    expect(arbitrarySend.status).toBe(403);
    expect(arbitrarySend.body.error.code).toBe('RECIPIENT_BLOCKED_BY_SAFE_MODE');

    // Valid self-only test send (no override) succeeds via LOCAL_PREVIEW (or SMTP if configured)
    const selfSend = await request(app)
      .post(`/api/emails/${draftId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(selfSend.status).toBe(200);
    expect(selfSend.body.testSend.recipientEmail).toBe('m4-user-a@example.in');
    expect(selfSend.body.testSend.transportMode).toBe('LOCAL_PREVIEW');
    expect(selfSend.body.testSend.previewed).toBe(true);
    expect(selfSend.body.testSend.delivered).toBe(false);
    expect(selfSend.body.draft.lastTestSentAt).not.toBeNull();
    expect(
      selfSend.body.draft.activities.some((a: { type: string }) => a.type === 'TEST_SENT'),
    ).toBe(true);

    // Delete draft works cleanly
    const delRes = await request(app)
      .delete(`/api/emails/${draftId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delRes.status).toBe(200);
  });

  it('routes test sends strictly to each authenticated user account email regardless of DB testEmail or override attempts', async () => {
    // Even if User A's database testEmail was modified to another address, test-send MUST use user.email
    await prisma.user.update({
      where: { email: 'm4-user-a@example.in' },
      data: { testEmail: 'stale-alias@example.in' },
    });

    const genA = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        founderId,
        purpose: 'INTERNSHIP',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });
    const draftA = genA.body.draft.id as string;

    const genB = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        founderId,
        purpose: 'GENERAL_INTRO',
        tone: 'CONCISE_DIRECT',
        length: 'SHORT',
        useLocalAi: false,
      });
    const draftB = genB.body.draft.id as string;

    // Attempting to send to the stale testEmail override is rejected
    const staleOverride = await request(app)
      .post(`/api/emails/${draftA}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ recipientEmail: 'stale-alias@example.in' });
    expect(staleOverride.status).toBe(403);
    expect(staleOverride.body.error.code).toBe('RECIPIENT_BLOCKED_BY_SAFE_MODE');

    // User A sending test email routes strictly to m4-user-a@example.in
    const sendA = await request(app)
      .post(`/api/emails/${draftA}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(sendA.status).toBe(200);
    expect(sendA.body.testSend.recipientEmail).toBe('m4-user-a@example.in');

    // User B sending test email routes strictly to m4-user-b@example.in (never User A or founder)
    const crossOverrideB = await request(app)
      .post(`/api/emails/${draftB}/test-send`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ recipientEmail: 'm4-user-a@example.in' });
    expect(crossOverrideB.status).toBe(403);
    expect(crossOverrideB.body.error.code).toBe('RECIPIENT_BLOCKED_BY_SAFE_MODE');

    const sendB = await request(app)
      .post(`/api/emails/${draftB}/test-send`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    expect(sendB.status).toBe(200);
    expect(sendB.body.testSend.recipientEmail).toBe('m4-user-b@example.in');
  });
});

