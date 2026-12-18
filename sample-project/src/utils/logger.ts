import { isProduction } from '@/config/env';
import { auditService } from '@/services/auditService';

export function log(message: string): void {
  if (!isProduction()) console.log(`[toko] ${message}`);
  auditService.record(message);
}
