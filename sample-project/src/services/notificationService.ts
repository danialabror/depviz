import { log } from '@/utils/logger';

export function notifyCustomer(customerId: string, message: string): void {
  log(`notify ${customerId}: ${message}`);
}
