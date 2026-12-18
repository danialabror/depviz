import { BaseRepository } from './baseRepository';
import type { Product } from '@/models';

export class ProductRepository extends BaseRepository<Product> {
  findInStock(): Product[] {
    return this.findAll().filter((p) => p.stock > 0);
  }

  decreaseStock(id: string, qty: number): void {
    const product = this.findById(id);
    if (product) this.save({ ...product, stock: product.stock - qty });
  }
}
