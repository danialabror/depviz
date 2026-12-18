import type { AppointmentController } from './controllers/AppointmentController';
import type { PatientController } from './controllers/PatientController';
import type { HttpRequest, HttpResponse } from './types';

type Handler = (req: HttpRequest) => Promise<HttpResponse>;

export function buildRoutes(patients: PatientController, appointments: AppointmentController): Record<string, Handler> {
  return {
    'POST /patients': (req) => patients.register(req),
    'GET /patients/:id/appointments': (req) => patients.appointments(req),
    'POST /appointments': (req) => appointments.book(req),
    'DELETE /appointments/:id': (req) => appointments.cancel(req),
  };
}
