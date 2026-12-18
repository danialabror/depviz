import { add } from './arith';

export const mean = (xs: number[]) => xs.reduce((s, x) => add(s, x), 0) / xs.length;

export function variance(xs: number[]) {
  const m = mean(xs);
  return mean(xs.map((x) => (x - m) ** 2));
}
