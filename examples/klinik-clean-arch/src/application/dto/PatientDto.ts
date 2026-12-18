import type { Patient } from '@/domain/entities/Patient';
import type { AppointmentDto } from './AppointmentDto';

export interface PatientDto {
  id: string;
  name: string;
  email: string;
  appointments?: AppointmentDto[];
}

export function toPatientDto(patient: Patient): PatientDto {
  return { id: patient.id, name: patient.name, email: patient.email.value };
}
