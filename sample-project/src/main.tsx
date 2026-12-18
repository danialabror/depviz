import CartPage from './components/CartPage';
import { handleCheckout, handleReport } from './routes/orderRoutes';
import { listProducts } from './routes/productRoutes';

export function bootstrap() {
  listProducts();
  handleCheckout({ customerId: 'c-1', items: [] });
  void handleReport();
  return <CartPage />;
}
