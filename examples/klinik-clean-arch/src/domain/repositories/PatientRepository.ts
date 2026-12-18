import type { Patient } from '../entities/Patient';

export interface PatientRepository {
  findById(id: string): Promise<Patient | null>;
  findByEmail(email: string): Promise<Patient | null>;
  save(patient: Patient): Promise<void>;
}
