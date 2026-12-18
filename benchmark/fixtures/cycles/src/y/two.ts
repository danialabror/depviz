import { pang } from '../z/three';

export function pong(n: number): number {
  return n > 0 ? pang(n - 1) : 0;
}
