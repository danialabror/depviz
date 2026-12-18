import { TimeSlot } from '../value-objects/TimeSlot';
import { DomainError } from '../errors/DomainError';
import { Doctor } from './Doctor';
import type { Patient } from './Patient';

export type AppointmentStatus = 'scheduled' | 'cancelled' | 'done';

export class Appointment {
  private status: AppointmentStatus = 'scheduled';

  constructor(
    public readonly id: string,
    public readonly patient: Patient,
    public readonly doctor: Doctor,
    public readonly slot: TimeSlot,
  ) {}

  isActive(): boolean {
    return this.status === 'scheduled';
  }

  /** ...dan Appointment juga bergantung pada Doctor saat dibatalkan → siklus. */
  cancel(): void {
    if (this.status !== 'scheduled') throw new DomainError('Janji temu tidak dapat dibatalkan', 'INVALID_STATE');
    this.status = 'cancelled';
    this.doctor.release(this.id);
  }

  reschedule(slot: TimeSlot, newId: string): Appointment {
    this.cancel();
    return this.doctor.schedule(newId, this.patient, slot);
  }

  get currentStatus(): AppointmentStatus {
    return this.status;
  }
}
