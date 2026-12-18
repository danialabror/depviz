import { TimeSlot } from '../value-objects/TimeSlot';
import { SlotUnavailableError } from '../errors/DomainError';
import { Appointment } from './Appointment';
import type { Patient } from './Patient';

export class Doctor {
  private appointments: Appointment[] = [];

  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly specialty: string,
  ) {}

  isAvailable(slot: TimeSlot): boolean {
    return !this.appointments.some((a) => a.isActive() && a.slot.overlaps(slot));
  }

  /** Membuat janji temu baru. Doctor bergantung pada Appointment... */
  schedule(id: string, patient: Patient, slot: TimeSlot): Appointment {
    if (!this.isAvailable(slot)) throw new SlotUnavailableError(slot.label());
    const appointment = new Appointment(id, patient, this, slot);
    this.appointments.push(appointment);
    return appointment;
  }

  release(appointmentId: string): void {
    this.appointments = this.appointments.filter((a) => a.id !== appointmentId);
  }

  upcoming(): Appointment[] {
    return this.appointments.filter((a) => a.isActive());
  }
}
