import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { seedStartupDatabase } from '../services/seed.service.js';
import { verifyFounderContactDomain } from '../services/emailVerification.service.js';

describe('Milestone 2 — Real PostgreSQL Startup & Founder Discovery Integration', () => {
  const app = createApp();
  let authToken = '';

  beforeAll(async () => {
    await prisma.$connect();
    // Ensure clean catalog & seed idempotently
    await prisma.user.deleteMany({ where: { email: 'm2tester@example.in' } });
    await seedStartupDatabase(prisma);

    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Milestone Two Tester',
      email: 'm2tester@example.in',
      password: 'Password123!',
    });
    authToken = reg.body.token as string;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: 'm2tester@example.in' } });
    await prisma.$disconnect();
  });

  it('runs seed idempotently without creating duplicate startups or founders', async () => {
    const firstCounts = {
      startups: await prisma.startup.count(),
      founders: await prisma.founder.count(),
    };

    await seedStartupDatabase(prisma);

    const secondCounts = {
      startups: await prisma.startup.count(),
      founders: await prisma.founder.count(),
    };

    expect(firstCounts.startups).toBe(40);
    expect(firstCounts.founders).toBe(72);
    expect(secondCounts).toEqual(firstCounts);
  });

  it('supports startup listing, search, industry/location filters, pagination, and detail retrieval', async () => {
    // Reject unauthenticated access
    const unauth = await request(app).get('/api/startups');
    expect(unauth.status).toBe(401);

    // Paginated listing
    const page1 = await request(app)
      .get('/api/startups?page=1&limit=10')
      .set('Authorization', `Bearer ${authToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(10);
    expect(page1.body.total).toBe(40);
    expect(page1.body.totalPages).toBe(4);

    // Industry + Location filtering
    const filtered = await request(app)
      .get('/api/startups?sector=FinTech&location=Bengaluru')
      .set('Authorization', `Bearer ${authToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(6);
    for (const s of filtered.body.items) {
      expect(s.sector).toBe('FinTech');
      expect(s.hqCity).toBe('Bengaluru');
    }

    // Search by startup name
    const searched = await request(app)
      .get('/api/startups?q=Sarvam')
      .set('Authorization', `Bearer ${authToken}`);
    expect(searched.status).toBe(200);
    expect(searched.body.items.some((s: { slug: string }) => s.slug === 'sarvam-ai')).toBe(true);

    // Detail retrieval by slug and UUID
    const bySlug = await request(app)
      .get('/api/startups/sarvam-ai')
      .set('Authorization', `Bearer ${authToken}`);
    expect(bySlug.status).toBe(200);
    expect(bySlug.body.startup.name).toBe('Sarvam AI');
    expect(bySlug.body.startup.foundersDetailed.length).toBeGreaterThanOrEqual(2);

    const byId = await request(app)
      .get(`/api/startups/${bySlug.body.startup.id}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(byId.status).toBe(200);
    expect(byId.body.startup.slug).toBe('sarvam-ai');
  });

  it('supports founder search, role filtering, detail retrieval, and missing fields preserved cleanly', async () => {
    const searchRes = await request(app)
      .get('/api/founders/search?q=Kailash&role=Technology')
      .set('Authorization', `Bearer ${authToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.length).toBeGreaterThanOrEqual(1);
    const kailash = searchRes.body.items[0];
    expect(kailash.fullName).toContain('Kailash Nadh');

    const detailRes = await request(app)
      .get(`/api/founders/${kailash.id}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.founder.sources.length).toBeGreaterThanOrEqual(2);
    expect(detailRes.body.founder.experiences.length).toBeGreaterThanOrEqual(1);
    expect(detailRes.body.founder.researchInsights).toBeDefined();
    expect(detailRes.body.founder.researchInsights.confidenceExplanation).toContain('Inferred');
    expect(detailRes.body.founder.researchInsights.suggestedNextAction).toBeTruthy();

    // Verify unknown contacts stay null email + UNKNOWN confidence
    const unknownFilter = await request(app)
      .get('/api/founders?emailConfidence=UNKNOWN&limit=5')
      .set('Authorization', `Bearer ${authToken}`);
    expect(unknownFilter.status).toBe(200);
    expect(unknownFilter.body.total).toBe(20);
    for (const f of unknownFilter.body.items) {
      expect(f.primaryContact.email).toBeNull();
      expect(f.primaryContact.emailConfidence).toBe('UNKNOWN');
    }
  });

  it('records DNS MX verification history accurately without overclaiming mailbox verification', async () => {
    const founder = await prisma.founder.findFirst({
      where: { startup: { slug: 'composio' } },
      include: { contacts: true },
    });
    expect(founder).not.toBeNull();

    const updated = await verifyFounderContactDomain(founder!.id, async (domain) => ({
      mxValid: true,
      records: [{ exchange: 'aspmx.l.google.com', priority: 1 }],
      mailProvider: 'Google Workspace',
      notes: `Mocked deterministic MX response for ${domain}`,
    }));

    expect(updated.mxValid).toBe(true);
    expect(updated.emailConfidence).toBe('INFERRED');
    expect(updated.verificationStatus).toBe('MX_VALID');
    expect(updated.verifications.length).toBeGreaterThanOrEqual(1);
    expect(updated.verifications[0]?.mailProvider).toBe('Google Workspace');

    // Reset back to INFERRED so baseline seeded stats test stays deterministic
    await prisma.founderContact.update({
      where: { id: updated.id },
      data: {
        emailConfidence: 'INFERRED',
        verificationStatus: 'PATTERN_INFERRED',
        mxValid: null,
        verifiedAt: null,
      },
    });
  });

  it('computes accurate database statistics directly from PostgreSQL', async () => {
    const res = await request(app)
      .get('/api/database/stats')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);

    const stats = res.body.stats;
    expect(stats.totalStartups).toBe(40);
    expect(stats.totalFounders).toBe(72);
    expect(stats.publiclyListedEmails).toBe(3);
    expect(stats.inferredContacts).toBe(49);
    expect(stats.unknownContacts).toBe(20);
    expect(stats.mailboxVerifiedContacts).toBe(0);

    const industrySum = stats.byIndustry.reduce(
      (sum: number, item: { count: number }) => sum + item.count,
      0,
    );
    expect(industrySum).toBe(40);
  });
});
