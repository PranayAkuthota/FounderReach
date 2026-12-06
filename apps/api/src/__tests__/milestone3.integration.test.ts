import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import { seedStartupDatabase } from '../services/seed.service.js';

describe('Milestone 3 — Real PostgreSQL Explainable Matching Integration', () => {
  const app = createApp();

  // Three distinct SYNTHETIC test profiles (testing fixtures only)
  const SYNTHETIC_FIXTURES = {
    backend: {
      email: 'synth-backend@example.in',
      fullName: 'Synthetic Backend Candidate',
      profile: {
        currentLocation: 'Bengaluru',
        college: 'NIT Surathkal',
        degree: 'B.Tech IT',
        graduationYear: 2025,
        currentRole: 'Backend Engineer',
        yearsOfExperience: 1.5,
        skills: ['Go', 'PostgreSQL', 'Kafka', 'Kubernetes', 'Microservices', 'ClickHouse'],
        interests: ['Developer Tools', 'Fintech'],
        preferredSectors: ['FinTech', 'SaaS & Developer Tools'],
        preferredLocations: ['Bengaluru'],
        targetRoles: ['Backend Engineer', 'Systems Engineer'],
        projects: [
          {
            name: 'LogStream Go Collector',
            description: 'High-throughput OpenTelemetry metrics collector in Go and ClickHouse',
            techStack: ['Go', 'ClickHouse', 'Kafka'],
            url: '',
          },
        ],
      },
    },
    fullstack: {
      email: 'synth-fullstack@example.in',
      fullName: 'Synthetic Full-Stack Candidate',
      profile: {
        currentLocation: 'Bengaluru',
        college: 'BITS Pilani',
        degree: 'B.E. Computer Science',
        graduationYear: 2026,
        currentRole: 'Full-Stack Engineer',
        yearsOfExperience: 1,
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'GraphQL', 'Docker'],
        interests: ['B2B SaaS', 'Developer Tools'],
        preferredSectors: ['SaaS & Developer Tools', 'Enterprise Software'],
        preferredLocations: ['Bengaluru'],
        targetRoles: ['Full-Stack Engineer', 'Founding Engineer'],
        projects: [
          {
            name: 'AdminKit Builder',
            description: 'Open-source React + TypeScript workflow UI builder',
            techStack: ['TypeScript', 'React', 'Node.js'],
            url: '',
          },
        ],
      },
    },
    aiml: {
      email: 'synth-aiml@example.in',
      fullName: 'Synthetic AI/ML Candidate',
      profile: {
        currentLocation: 'Mumbai',
        college: 'IIT Bombay',
        degree: 'B.Tech Electrical Engineering',
        graduationYear: 2025,
        currentRole: 'AI/ML Engineer',
        yearsOfExperience: 1,
        skills: ['Python', 'PyTorch', 'LLM', 'RAG', 'Deep Learning', 'NLP'],
        interests: ['AI & LLM Applications', 'HealthTech'],
        preferredSectors: ['AI & Generative AI', 'HealthTech'],
        preferredLocations: ['Bengaluru', 'Mumbai'],
        targetRoles: ['AI Research Engineer', 'ML Engineer'],
        projects: [
          {
            name: 'IndicVoice RAG',
            description: 'Multilingual speech and RAG pipeline using PyTorch and LLMs',
            techStack: ['Python', 'PyTorch', 'LLM'],
            url: '',
          },
        ],
      },
    },
  };

  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    await prisma.$connect();
    await seedStartupDatabase(prisma);

    for (const [key, fixture] of Object.entries(SYNTHETIC_FIXTURES)) {
      await prisma.user.deleteMany({ where: { email: fixture.email } });
      const reg = await request(app).post('/api/auth/register').send({
        fullName: fixture.fullName,
        email: fixture.email,
        password: 'Password123!',
      });
      tokens[key] = reg.body.token as string;

      const upd = await request(app)
        .put('/api/profile')
        .set('Authorization', `Bearer ${tokens[key]}`)
        .send(fixture.profile);
      expect(upd.status).toBe(200);
    }
  });

  afterAll(async () => {
    for (const fixture of Object.values(SYNTHETIC_FIXTURES)) {
      await prisma.user.deleteMany({ where: { email: fixture.email } });
    }
    await prisma.$disconnect();
  });

  it('produces meaningfully different top founder rankings across distinct candidate profiles', async () => {
    const [backendRes, fullstackRes, aimlRes] = await Promise.all([
      request(app)
        .get('/api/matches?limit=5')
        .set('Authorization', `Bearer ${tokens.backend}`),
      request(app)
        .get('/api/matches?limit=5')
        .set('Authorization', `Bearer ${tokens.fullstack}`),
      request(app)
        .get('/api/matches?limit=5')
        .set('Authorization', `Bearer ${tokens.aiml}`),
    ]);

    expect(backendRes.status).toBe(200);
    expect(fullstackRes.status).toBe(200);
    expect(aimlRes.status).toBe(200);

    expect(backendRes.body.total).toBe(72);
    expect(fullstackRes.body.total).toBe(72);
    expect(aimlRes.body.total).toBe(72);

    const backendTopStartups = backendRes.body.items.map(
      (m: { founder: { startup: { name: string } } }) => m.founder.startup.name,
    );
    const fullstackTopStartups = fullstackRes.body.items.map(
      (m: { founder: { startup: { name: string } } }) => m.founder.startup.name,
    );
    const aimlTopStartups = aimlRes.body.items.map(
      (m: { founder: { startup: { name: string } } }) => m.founder.startup.name,
    );

    // Confirm distinct top-5 sets tailored to each profile
    expect(backendTopStartups).not.toEqual(aimlTopStartups);
    expect(fullstackTopStartups).not.toEqual(aimlTopStartups);
    expect(aimlTopStartups.some((n: string) => ['Sarvam AI', 'Composio', 'Qure.ai'].includes(n))).toBe(true);
    expect(backendTopStartups.some((n: string) => ['SigNoz', 'Zerodha', 'Razorpay', 'SuprSend'].includes(n))).toBe(true);
  });

  it('recalculates recommendations when candidate profile preferences change', async () => {
    // Switch synthetic backend candidate to Mumbai + HealthTech + Deep Learning
    const updateRes = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokens.backend}`)
      .send({
        skills: ['Python', 'Deep Learning', 'PyTorch', 'Computer Vision'],
        preferredSectors: ['HealthTech'],
        preferredLocations: ['Mumbai'],
        targetRoles: ['Deep Learning Engineer'],
      });
    expect(updateRes.status).toBe(200);

    const updatedMatches = await request(app)
      .get('/api/matches?limit=5')
      .set('Authorization', `Bearer ${tokens.backend}`);
    expect(updatedMatches.status).toBe(200);

    const topStartup = updatedMatches.body.items[0].founder.startup.name;
    expect(topStartup).toBe('Qure.ai');

    // Restore backend profile for clean state
    await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${tokens.backend}`)
      .send(SYNTHETIC_FIXTURES.backend.profile);
  });

  it('supports filters, pagination, saved favourites persistence, stats, and strict user isolation', async () => {
    // Unauthenticated rejected
    const unauth = await request(app).get('/api/matches');
    expect(unauth.status).toBe(401);

    // Filter by sector + location + pagination
    const filtered = await request(app)
      .get('/api/matches?sector=AI%20%26%20Generative%20AI&location=Bengaluru&page=1&limit=5')
      .set('Authorization', `Bearer ${tokens.aiml}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items.length).toBeGreaterThan(0);
    for (const item of filtered.body.items) {
      expect(item.founder.startup.sector).toBe('AI & Generative AI');
      expect(item.founder.startup.hqCity).toBe('Bengaluru');
    }

    const firstMatchId = filtered.body.items[0].id as string;

    // Save favourite
    const saveRes = await request(app)
      .patch(`/api/matches/${firstMatchId}/save`)
      .set('Authorization', `Bearer ${tokens.aiml}`)
      .send({ isSaved: true });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.match.isSaved).toBe(true);

    // Saved filter returns it
    const savedList = await request(app)
      .get('/api/matches?savedOnly=true')
      .set('Authorization', `Bearer ${tokens.aiml}`);
    expect(savedList.status).toBe(200);
    expect(savedList.body.items.some((m: { id: string }) => m.id === firstMatchId)).toBe(true);

    // Cross-user isolation: fullstack user cannot view or save aiml user's matchId
    const crossRead = await request(app)
      .get(`/api/matches/${firstMatchId}`)
      .set('Authorization', `Bearer ${tokens.fullstack}`);
    expect(crossRead.status).toBe(404);

    const crossWrite = await request(app)
      .patch(`/api/matches/${firstMatchId}/save`)
      .set('Authorization', `Bearer ${tokens.fullstack}`)
      .send({ isSaved: true });
    expect(crossWrite.status).toBe(404);

    // Stats endpoint
    const statsRes = await request(app)
      .get('/api/matches/stats')
      .set('Authorization', `Bearer ${tokens.aiml}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.totalMatches).toBe(72);
    expect(statsRes.body.stats.savedCount).toBeGreaterThanOrEqual(1);
  });
});

