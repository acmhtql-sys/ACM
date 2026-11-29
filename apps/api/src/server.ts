import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/database';

async function ensureDbSchema() {
  const patches = [
    'ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverPhotoUrl" TEXT',
    'ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverNotes" TEXT',
    'ALTER TABLE "return_transactions" ADD COLUMN IF NOT EXISTS "evidencePhotoUrl" TEXT',
  ];
  for (const patch of patches) {
    try {
      await prisma.$executeRawUnsafe(patch);
      logger.info(`✅ Database schema patch success: ${patch}`);
    } catch (err: any) {
      logger.warn(`Database schema patch note [${patch}]: ${err?.message || err}`);
    }
  }
}

const app = createApp();

async function startServer() {
  await ensureDbSchema();

  const server = app.listen(env.PORT, () => {
    logger.info(`🚀 ACM Backend Server is running at http://localhost:${env.PORT}`);
    logger.info(`📡 API Health Check available at http://localhost:${env.PORT}${env.API_PREFIX}/health`);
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
}

startServer().catch((e) => {
  logger.error('Server startup error', e);
  process.exit(1);
});
