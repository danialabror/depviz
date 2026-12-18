import { env } from '@/config/env';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: env.currency }).format(amount);
}

export const formatDate = (date: Date): string => date.toLocaleDateString('id-ID');
