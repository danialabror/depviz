import type { Product } from './product';

export interface Category {
  id: string;
  name: string;
  featured?: Product[];
}
