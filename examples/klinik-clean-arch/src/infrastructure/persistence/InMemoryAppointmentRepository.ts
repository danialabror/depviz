import type { Appointment } from '@/domain/entities/Appointment';
import type { AppointmentRepository } from '@/domain/repositories/AppointmentRepository';

export class InMemoryAppointmentRepository implements AppointmentRepository {
  private readonly rows = new Map<string, Appointment>();

  async findById(id: string): Promise<Appointment | null> {
    return this.rows.get(id) ?? null;
  }

  async findByPatient(patientId: string): Promise<Appointment[]> {
    return [...this.rows.values()].filter((a) => a.patient.id === patientId);
  }

  async save(appointment: Appointment): Promise<void> {
    this.rows.set(appointment.id, appointment);
  }
}
