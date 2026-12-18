import { ProductRepository } from '@/repositories/productRepository';
import { formatCurrency } from '@/utils/format';

const repo = new ProductRepository();

export function listProducts() {
  return repo.findInStock().map((p) => ({ ...p, price: formatCurrency(p.price) }));
}
