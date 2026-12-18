import { Doctor } from '@/domain/entities/Doctor';
import type { DoctorRepository } from '@/domain/repositories/DoctorRepository';

export class InMemoryDoctorRepository implements DoctorRepository {
  private readonly rows = new Map<string, Doctor>([
    ['DR-1', new Doctor('DR-1', 'dr. Rina Kusuma', 'Umum')],
    ['DR-2', new Doctor('DR-2', 'drg. Bayu Pratama', 'Gigi')],
  ]);

  async findById(id: string): Promise<Doctor | null> {
    return this.rows.get(id) ?? null;
  }

  async findAll(): Promise<Doctor[]> {
    return [...this.rows.values()];
  }
}
