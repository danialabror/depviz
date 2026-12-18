export function add(a: number, b: number) {
  return a + b;
}

export function mul(a: number, b: number) {
  let r = 0;
  for (let i = 0; i < b; i++) r = add(r, a);
  return r;
}

export default function square(x: number) {
  return mul(x, x);
}
