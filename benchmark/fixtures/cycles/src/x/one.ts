import { pong } from '../y/two';

export function ping(n: number): number {
  return n > 0 ? pong(n - 1) : 0;
}
