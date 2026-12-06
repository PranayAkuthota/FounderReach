import { prisma } from './config/prisma.js';
import { seedStartupDatabase } from './services/seed.service.js';

async function main() {
  const summary = await seedStartupDatabase(prisma);
  console.log('Production seed completed idempotently:', summary);
}

main()
  .catch((err) => {
    console.error('Production seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

