import { useState } from 'react';
import type { OrderItem, Product } from '@/models';
import { ProductCard } from './ProductCard';
import { subtotal } from '@/services/pricingService';
import { ProductRepository } from '@/repositories/productRepository';
import { formatCurrency } from '@/utils/format';

const repo = new ProductRepository();

export default function CartPage() {
  const [items, setItems] = useState<OrderItem[]>([]);
  const products = repo.findInStock();

  function addItem(product: Product) {
    setItems((prev) => [...prev, { product, quantity: 1 }]);
  }

  return (
    <main>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} onAdd={addItem} />
      ))}
      <p>Subtotal: {formatCurrency(subtotal(items))}</p>
    </main>
  );
}
