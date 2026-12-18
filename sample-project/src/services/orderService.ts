import { OrderRepository } from '@/repositories/orderRepository';
import { ProductRepository } from '@/repositories/productRepository';
import { totalWithTax } from './pricingService';
import { PaymentService } from './paymentService';
import { log } from '@/utils/logger';
import type { Order, OrderItem } from '@/models';

export class OrderService {
  private payments = new PaymentService();

  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
  ) {}

  checkout(customerId: string, items: OrderItem[]): Order {
    const order: Order = {
      id: crypto.randomUUID(),
      customerId,
      items,
      status: 'pending',
      total: totalWithTax(items),
    };
    for (const item of items) this.products.decreaseStock(item.product.id, item.quantity);
    this.orders.save(order);
    log(`checkout ${order.id}`);
    this.payments.charge(order);
    return order;
  }

  confirmPayment(orderId: string): void {
    this.orders.markPaid(orderId);
  }
}
