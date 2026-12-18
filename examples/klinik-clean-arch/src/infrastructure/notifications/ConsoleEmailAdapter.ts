import type { NotificationPort } from '@/application/ports/NotificationPort';
import { logger } from '@/shared/logger';

export class ConsoleEmailAdapter implements NotificationPort {
  async send(to: string, subject: string, body: string): Promise<void> {
    logger.info(`email → ${to} | ${subject} | ${body}`);
  }
}
