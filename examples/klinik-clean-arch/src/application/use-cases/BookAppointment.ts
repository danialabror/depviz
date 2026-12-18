import type { AppointmentRepository } from '@/domain/repositories/AppointmentRepository';
import type { DoctorRepository } from '@/domain/repositories/DoctorRepository';
import type { PatientRepository } from '@/domain/repositories/PatientRepository';
import { assertWithinPracticeHours, defaultSlot } from '@/domain/services/SchedulingPolicy';
import { generateId } from '@/shared/id';
import { fail, ok, type Result } from '@/shared/result';
import { toAppointmentDto, type AppointmentDto } from '../dto/AppointmentDto';
// ⚠ Pelanggaran Dependency Rule: use case mengambil adapter langsung dari composition root
//   (service locator) alih-alih menerima NotificationPort lewat constructor.
import { container } from '@/infrastructure/config/container';

export class BookAppointment {
  constructor(
    private readonly patients: PatientRepository,
    private readonly doctors: DoctorRepository,
    private readonly appointments: AppointmentRepository,
  ) {}

  async execute(input: { patientId: string; doctorId: string; start: string }): Promise<Result<AppointmentDto>> {
    const patient = await this.patients.findById(input.patientId);
    if (!patient) return fail(new Error('Pasien tidak ditemukan'));
    const doctor = await this.doctors.findById(input.doctorId);
    if (!doctor) return fail(new Error('Dokter tidak ditemukan'));

    const slot = defaultSlot(new Date(input.start));
    assertWithinPracticeHours(slot);
    const appointment = doctor.schedule(generateId('APT'), patient, slot);
    await this.appointments.save(appointment);

    await container.notifications.send(patient.email.value, 'Janji temu terkonfirmasi', `Jadwal Anda: ${slot.label()}`);
    return ok(toAppointmentDto(appointment));
  }
}
