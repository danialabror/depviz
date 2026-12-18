import { container } from './infrastructure/config/container';
import { PatientController } from './presentation/http/controllers/PatientController';
import { AppointmentController } from './presentation/http/controllers/AppointmentController';
import { buildRoutes } from './presentation/http/routes';
import { logger } from './shared/logger';

async function main() {
  const routes = buildRoutes(
    new PatientController(container.registerPatient, container.listPatientAppointments),
    new AppointmentController(container.bookAppointment, container.cancelAppointment),
  );

  const registered = await routes['POST /patients']({ params: {}, body: { name: 'Siti Aminah', email: 'siti@example.com' } });
  logger.info(`register → ${JSON.stringify(registered)}`);

  const patientId = (registered.body as { id: string }).id;
  const booked = await routes['POST /appointments']({
    params: {},
    body: { patientId, doctorId: 'DR-1', start: '2026-11-10T09:00:00' },
  });
  logger.info(`book → ${JSON.stringify(booked)}`);
}

void main();
