export function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function roundTo(value: number, step = 100): number {
  return Math.round(value / step) * step;
}
