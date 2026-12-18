import square, { add } from './math/arith';
import * as math from './math';
import { Circle } from '~/models/circle';
import { Shape } from './models/shape';

export function report(): string {
  const c = Circle.unit();
  const total = add(square(2), math.stats.mean([1, 2, 3]));
  return c.describe() + total + math.mul(2, 3);
}

export async function lazyArea(r: number) {
  const mod = await import('./models/circle');
  return new mod.Circle({ x: 0, y: 0 }, r).area();
}

export function describeAll(shapes: Shape[]) {
  return shapes.map((s) => s.describe());
}
