import { alpha } from './alpha';

export function beta(n: number): number {
  return n <= 0 ? 1 : alpha(n - 1);
}
