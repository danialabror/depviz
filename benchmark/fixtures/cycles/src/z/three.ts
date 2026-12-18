import { ping } from '../x/one';

export function pang(n: number): number {
  return n > 0 ? ping(n - 1) : 0;
}
