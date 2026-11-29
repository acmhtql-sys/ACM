import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/database';

async function ensureDbSchema() {
  try {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverPhotoUrl" TEXT;
      ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverNotes" TEXT;
      ALTER TABLE "return_transactions" ADD COLUMN IF NOT EXISTS "evidencePhotoUrl" TEXT;
    `);
    logger.info('✅ Database schema verified (live photo columns ensured)');
  } catch (err: any) {
    logger.warn(`Database schema check note: ${err?.message || err}`);
  }
}

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`🚀 ACM Backend Server is running at http://localhost:${env.PORT}`);
  logger.info(`📡 API Health Check available at http://localhost:${env.PORT}${env.API_PREFIX}/health`);
  ensureDbSchema().catch((e) => logger.error('ensureDbSchema failed', e));
});

process.on('SIGTERM', () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    logger.info('HTTP server closed');
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT signal received: closing HTTP server');
  server.close(() => {
    logger.info('HTTP server closed');
  });
});
