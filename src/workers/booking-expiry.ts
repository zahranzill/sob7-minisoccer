import fs from 'node:fs';
import path from 'node:path';
import { startBookingExpiryWorker } from '@/modules/booking/expiry-job';
import { logger } from '@/lib/logger';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

async function main() {
  const boss = await startBookingExpiryWorker();

  const shutdown = async () => {
    logger.info('Stopping booking expiry worker...');
    await boss.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Failed to start booking expiry worker');
  process.exit(1);
});
