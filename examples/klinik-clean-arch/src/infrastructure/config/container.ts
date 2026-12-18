import { InMemoryPatientRepository } from '../persistence/InMemoryPatientRepository';
import { InMemoryDoctorRepository } from '../persistence/InMemoryDoctorRepository';
import { InMemoryAppointmentRepository } from '../persistence/InMemoryAppointmentRepository';
import { ConsoleEmailAdapter } from '../notifications/ConsoleEmailAdapter';
import { SystemClock } from './SystemClock';
import { RegisterPatient } from '@/application/use-cases/RegisterPatient';
import { BookAppointment } from '@/application/use-cases/BookAppointment';
import { CancelAppointment } from '@/application/use-cases/CancelAppointment';
import { ListPatientAppointments } from '@/application/use-cases/ListPatientAppointments';

/** Composition root: merangkai repository, adapter, dan use case. */
function createContainer() {
  const patients = new InMemoryPatientRepository();
  const doctors = new InMemoryDoctorRepository();
  const appointments = new InMemoryAppointmentRepository();
  const notifications = new ConsoleEmailAdapter();
  return {
    clock: new SystemClock(),
    notifications,
    registerPatient: new RegisterPatient(patients),
    bookAppointment: new BookAppointment(patients, doctors, appointments),
    cancelAppointment: new CancelAppointment(appointments, notifications),
    listPatientAppointments: new ListPatientAppointments(appointments),
  };
}

export const container = createContainer();
export type Container = ReturnType<typeof createContainer>;
