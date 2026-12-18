import type { AppointmentRepository } from '@/domain/repositories/AppointmentRepository';
import { ok, type Result } from '@/shared/result';
import { toAppointmentDto, type AppointmentDto } from '../dto/AppointmentDto';

export class ListPatientAppointments {
  constructor(private readonly appointments: AppointmentRepository) {}

  async execute(patientId: string): Promise<Result<AppointmentDto[]>> {
    const list = await this.appointments.findByPatient(patientId);
    return ok(list.map(toAppointmentDto));
  }
}
