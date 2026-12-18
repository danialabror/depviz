import type { Product } from '@/models';
import { formatCurrency } from '@/utils/format';
import { PriceTag } from './PriceTag';

export function ProductCard({ product, onAdd }: { product: Product; onAdd: (p: Product) => void }) {
  return (
    <div className="card">
      <h3>{product.name}</h3>
      <PriceTag label={formatCurrency(product.price)} />
      <button onClick={() => onAdd(product)}>Tambah</button>
    </div>
  );
}
