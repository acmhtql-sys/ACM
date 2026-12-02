import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/database';

async function ensureDbSchema() {
  const patches = [
    'ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverPhotoUrl" TEXT',
    'ALTER TABLE "borrow_requests" ADD COLUMN IF NOT EXISTS "handoverNotes" TEXT',
    'ALTER TABLE "return_transactions" ADD COLUMN IF NOT EXISTS "evidencePhotoUrl" TEXT',
    `DO $$ BEGIN
      CREATE TYPE "DisposalStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED', 'DISPOSING', 'COMPLETED', 'CANCELLED');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,
    `DO $$ BEGIN
      CREATE TYPE "DisposalCondition" AS ENUM ('DAMAGED', 'OBSOLETE', 'UNSERVICEABLE', 'AGING', 'UNKNOWN');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "disposal_records" (
      "id" UUID NOT NULL DEFAULT gen_random_uuid(),
      "recordNumber" TEXT NOT NULL,
      "itemId" UUID NOT NULL,
      "locationId" UUID NOT NULL,
      "quantity" INTEGER NOT NULL,
      "condition" "DisposalCondition" NOT NULL DEFAULT 'DAMAGED',
      "reason" TEXT NOT NULL,
      "method" TEXT,
      "evidenceUrl" TEXT,
      "status" "DisposalStatus" NOT NULL DEFAULT 'PROPOSED',
      "proposedById" UUID NOT NULL,
      "approvedById" UUID,
      "approvalNotes" TEXT,
      "approvedAt" TIMESTAMP(3),
      "executedById" UUID,
      "executionNotes" TEXT,
      "executedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "disposal_records_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "disposal_records_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT "disposal_records_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT "disposal_records_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT "disposal_records_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT "disposal_records_executedById_fkey" FOREIGN KEY ("executedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
    )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS "disposal_records_recordNumber_key" ON "disposal_records"("recordNumber")',
    'CREATE INDEX IF NOT EXISTS "disposal_records_itemId_idx" ON "disposal_records"("itemId")',
    'CREATE INDEX IF NOT EXISTS "disposal_records_locationId_idx" ON "disposal_records"("locationId")',
    'CREATE INDEX IF NOT EXISTS "disposal_records_status_idx" ON "disposal_records"("status")',
    'CREATE INDEX IF NOT EXISTS "disposal_records_proposedById_idx" ON "disposal_records"("proposedById")',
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
