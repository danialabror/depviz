import { OrderService, subtotal } from '@/services';
import { OrderRepository } from '@/repositories/orderRepository';
import { ProductRepository } from '@/repositories/productRepository';
import { formatCurrency } from '@/utils/format';

const service = new OrderService(new OrderRepository(), new ProductRepository());

export function handleCheckout(body: { customerId: string; items: any[] }) {
  const order = service.checkout(body.customerId, body.items);
  return { id: order.id, total: formatCurrency(order.total), subtotal: formatCurrency(subtotal(body.items)) };
}

export async function handleReport() {
  const { buildSalesReport } = await import('@/legacy/report.cjs');
  return buildSalesReport();
}
