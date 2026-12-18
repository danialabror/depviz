import { Patient } from '@/domain/entities/Patient';
import type { PatientRepository } from '@/domain/repositories/PatientRepository';
import { generateId } from '@/shared/id';
import { fail, ok, type Result } from '@/shared/result';
import { toPatientDto, type PatientDto } from '../dto/PatientDto';

export class RegisterPatient {
  constructor(private readonly patients: PatientRepository) {}

  async execute(input: { name: string; email: string }): Promise<Result<PatientDto>> {
    const existing = await this.patients.findByEmail(input.email);
    if (existing) return fail(new Error('Email sudah terdaftar'));
    const patient = Patient.register(generateId('PSN'), input.name, input.email);
    await this.patients.save(patient);
    return ok(toPatientDto(patient));
  }
}
