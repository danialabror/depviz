import type { AppointmentRepository } from '@/domain/repositories/AppointmentRepository';
import type { NotificationPort } from '../ports/NotificationPort';
import { fail, ok, type Result } from '@/shared/result';

export class CancelAppointment {
  constructor(
    private readonly appointments: AppointmentRepository,
    private readonly notifications: NotificationPort,
  ) {}

  async execute(appointmentId: string): Promise<Result<true>> {
    const appointment = await this.appointments.findById(appointmentId);
    if (!appointment) return fail(new Error('Janji temu tidak ditemukan'));
    appointment.cancel();
    await this.appointments.save(appointment);
    await this.notifications.send(appointment.patient.email.value, 'Janji temu dibatalkan', `ID: ${appointment.id}`);
    return ok(true);
  }
}
