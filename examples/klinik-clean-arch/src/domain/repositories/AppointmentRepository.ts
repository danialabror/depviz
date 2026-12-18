import type { Appointment } from '../entities/Appointment';

export interface AppointmentRepository {
  findById(id: string): Promise<Appointment | null>;
  findByPatient(patientId: string): Promise<Appointment[]>;
  save(appointment: Appointment): Promise<void>;
}
