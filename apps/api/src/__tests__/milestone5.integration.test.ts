import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { seedStartupDatabase } from '../services/seed.service.js';

describe('Milestone 5 — Real PostgreSQL Outreach Pipeline, Dashboard & Settings Integration', () => {
  const app = createApp();
  let tokenA = '';
  let tokenB = '';
  let founderId = '';

  beforeAll(async () => {
    await prisma.$connect();
    await seedStartupDatabase(prisma);

    await prisma.user.deleteMany({
      where: { email: { in: ['m5-user-a@example.in', 'm5-user-b@example.in'] } },
    });

    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Milestone Five User',
      email: 'm5-user-a@example.in',
      password: 'Password123!',
    });
    tokenA = regA.body.token as string;
    await prisma.user.update({
      where: { email: 'm5-user-a@example.in' },
      data: { emailVerifiedAt: new Date() },
    });

    await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        college: 'IIT Bombay',
        currentRole: 'Full-Stack Engineer',
        currentLocation: 'Bengaluru',
        skills: ['TypeScript', 'React', 'PostgreSQL', 'Python'],
        preferredSectors: ['AI & Generative AI', 'SaaS & Developer Tools'],
        preferredLocations: ['Bengaluru'],
        targetRoles: ['Full-Stack Engineer'],
      });

    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Isolated User B',
      email: 'm5-user-b@example.in',
      password: 'Password123!',
    });
    tokenB = regB.body.token as string;

    const founder = await prisma.founder.findFirstOrThrow({
      where: { startup: { slug: 'composio' } },
    });
    founderId = founder.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: ['m5-user-a@example.in', 'm5-user-b@example.in'] } },
    });
    await prisma.$disconnect();
  });

  it('tracks outreach stages, notes, follow-up dates, activity timeline, and enforces user isolation', async () => {
    // Generate a draft + run safe test-send preview -> should automatically populate OutreachStatus
    const genRes = await request(app)
      .post('/api/emails/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ founderId, purpose: 'FULLSTACK', tone: 'CONCISE_DIRECT', useLocalAi: false });
    expect(genRes.status).toBe(201);
    const draftId = genRes.body.draft.id as string;

    const testSendRes = await request(app)
      .post(`/api/emails/${draftId}/test-send`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(testSendRes.status).toBe(200);

    // Fetch outreach list for User A
    const listRes = await request(app)
      .get('/api/outreach')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(1);
    expect(listRes.body.items[0].stage).toBe('TEST_SENT');
    expect(listRes.body.items[0].latestTestTransport).toBe('LOCAL_PREVIEW');

    // Update status, private notes, and follow-up date
    const followUpIso = '2026-12-15T09:00:00.000Z';
    const patchRes = await request(app)
      .patch(`/api/outreach/${founderId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        stage: 'FOLLOW_UP_NEEDED',
        notes: 'Check back after shipping TypeScript demo repo.',
        nextFollowUpAt: followUpIso,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.item.stage).toBe('FOLLOW_UP_NEEDED');
    expect(patchRes.body.item.notes).toContain('TypeScript demo repo');
    expect(patchRes.body.item.nextFollowUpAt).toBe(followUpIso);
    expect(
      patchRes.body.item.activities.some((a: { type: string }) => a.type === 'STATUS_UPDATED'),
    ).toBe(true);
    expect(
      patchRes.body.item.activities.some((a: { type: string }) => a.type === 'NOTE_ADDED'),
    ).toBe(true);

    // Filter by stage
    const filtered = await request(app)
      .get('/api/outreach?stage=FOLLOW_UP_NEEDED')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toHaveLength(1);

    // Cross-user isolation: User B sees 0 items and gets 404 on User A's founder outreach item
    const userBList = await request(app)
      .get('/api/outreach')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(userBList.status).toBe(200);
    expect(userBList.body.total).toBe(0);

    const userBPatch = await request(app)
      .patch(`/api/outreach/${founderId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ stage: 'ARCHIVED' });
    expect(userBPatch.status).toBe(404);
  });

  it('computes real PostgreSQL dashboard summary and isolates user metrics', async () => {
    // Save one match for User A
    const matchRes = await request(app)
      .get('/api/matches?limit=1')
      .set('Authorization', `Bearer ${tokenA}`);
    const matchId = matchRes.body.items[0].id as string;
    await request(app)
      .patch(`/api/matches/${matchId}/save`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isSaved: true });

    const dashA = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(dashA.status).toBe(200);
    expect(dashA.body.summary.totals.totalStartups).toBe(40);
    expect(dashA.body.summary.totals.totalFounders).toBe(72);
    expect(dashA.body.summary.totals.savedMatchesCount).toBe(1);
    expect(dashA.body.summary.totals.draftsCount).toBe(1);
    expect(dashA.body.summary.totals.selfTestEmailsCount).toBe(1);
    expect(dashA.body.summary.totals.localPreviewCount).toBe(1);
    expect(dashA.body.summary.topMatches.length).toBeGreaterThan(0);
    expect(dashA.body.summary.recentDrafts).toHaveLength(1);
    expect(dashA.body.summary.recentActivity.length).toBeGreaterThanOrEqual(3);

    // User B dashboard shows zero user-owned counts
    const dashB = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(dashB.status).toBe(200);
    expect(dashB.body.summary.totals.savedMatchesCount).toBe(0);
    expect(dashB.body.summary.totals.draftsCount).toBe(0);
    expect(dashB.body.summary.totals.selfTestEmailsCount).toBe(0);
  });

  it('exposes safe non-secret settings and allows updating testEmail', async () => {
    const getRes = await request(app)
      .get('/api/settings')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.settings.safety.safeTestSendOnly).toBe(true);
    expect(getRes.body.settings.smtp.configured).toBe(false);
    // Never expose credentials
    expect(getRes.body.settings.smtp.pass).toBeUndefined();
    expect(getRes.body.settings.smtp.user).toBeUndefined();

    const patchRes = await request(app)
      .patch('/api/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Milestone Five Updated', testEmail: 'm5-custom-self@example.in' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.settings.account.fullName).toBe('Milestone Five Updated');
    expect(patchRes.body.settings.account.testEmail).toBe('m5-custom-self@example.in');
    // Self-only recipient guardrail remains strictly locked to authenticated account email
    expect(patchRes.body.settings.safety.selfOnlyRecipient).toBe('m5-user-a@example.in');
  });
});

