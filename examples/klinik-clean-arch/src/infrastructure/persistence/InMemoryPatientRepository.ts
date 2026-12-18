import type { Patient } from '@/domain/entities/Patient';
import type { PatientRepository } from '@/domain/repositories/PatientRepository';

export class InMemoryPatientRepository implements PatientRepository {
  private readonly rows = new Map<string, Patient>();

  async findById(id: string): Promise<Patient | null> {
    return this.rows.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<Patient | null> {
    return [...this.rows.values()].find((p) => p.email.value === email.toLowerCase()) ?? null;
  }

  async save(patient: Patient): Promise<void> {
    this.rows.set(patient.id, patient);
  }
}
