import { env } from '@/config/env';
import type { Order } from '@/models';
import { OrderService } from './orderService';
import { log } from '@/utils/logger';

export class PaymentService {
  private service?: OrderService;

  attach(service: OrderService): void {
    this.service = service;
  }

  charge(order: Order): void {
    log(`charging ${order.total} via ${env.paymentGateway}`);
    this.onPaid(order.id);
  }

  onPaid(orderId: string): void {
    this.service?.confirmPayment(orderId);
  }
}
