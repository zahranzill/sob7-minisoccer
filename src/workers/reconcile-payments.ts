import fs from 'node:fs';
import path from 'node:path';
import { runPaymentReconciliationJob } from '@/modules/payment/reconciliation';
import { logger } from '@/lib/logger';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

runPaymentReconciliationJob()
  .then((res) => {
    logger.info(res, 'Manual reconciliation run finished');
    process.exit(0);
  })
  .catch((err) => {
    logger.error({ err }, 'Payment reconciliation failed');
    process.exit(1);
  });
