export const formatCount = (n: number) => (n === 1 ? '1 klik' : `${n} klik`);

export function pluralize(word: string, n: number) {
  return n === 1 ? word : word + 's';
}
