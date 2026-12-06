import { PrismaClient } from '@prisma/client';
import { seedStartupDatabase } from '../src/services/seed.service.js';

const prisma = new PrismaClient();

seedStartupDatabase(prisma)
  .then(async (summary) => {
    console.log('Seed completed idempotently:', summary);
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
