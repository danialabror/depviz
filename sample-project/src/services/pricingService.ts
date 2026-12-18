import { env } from '@/config/env';
import { sum, roundTo } from '@/utils/math';
import type { OrderItem } from '@/models';

export function subtotal(items: OrderItem[]): number {
  return sum(items.map((i) => i.product.price * i.quantity));
}

export function totalWithTax(items: OrderItem[]): number {
  const base = subtotal(items);
  return roundTo(base + base * env.taxRate);
}
