import type { Appointment } from '@/domain/entities/Appointment';
import type { PatientDto } from './PatientDto';

export interface AppointmentDto {
  id: string;
  doctor: string;
  start: string;
  status: string;
  patient?: PatientDto;
}

export function toAppointmentDto(appointment: Appointment): AppointmentDto {
  return {
    id: appointment.id,
    doctor: appointment.doctor.name,
    start: appointment.slot.start.toISOString(),
    status: appointment.currentStatus,
  };
}
