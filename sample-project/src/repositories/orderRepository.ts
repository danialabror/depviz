import { BaseRepository } from './baseRepository';
import type { Order } from '@/models';
import { notifyCustomer } from '@/services/notificationService';

export class OrderRepository extends BaseRepository<Order> {
  markPaid(id: string): Order | undefined {
    const order = this.findById(id);
    if (!order) return undefined;
    const updated = this.save({ ...order, status: 'paid' });
    notifyCustomer(updated.customerId, 'Pembayaran diterima');
    return updated;
  }
}
