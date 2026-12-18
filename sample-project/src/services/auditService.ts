import { formatDate } from '@/utils/format';
import { log } from '@/utils/logger';

const entries: string[] = [];

export const auditService = {
  record(message: string) {
    entries.push(`${formatDate(new Date())} ${message}`);
  },
  flush() {
    log(`flushing ${entries.length} audit entries`);
    entries.length = 0;
  },
};
