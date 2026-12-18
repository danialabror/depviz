import type { RegisterPatient } from '@/application/use-cases/RegisterPatient';
import type { ListPatientAppointments } from '@/application/use-cases/ListPatientAppointments';
import type { HttpRequest, HttpResponse } from '../types';
import { withErrorHandling } from '../middlewares/errorHandler';

export class PatientController {
  constructor(
    private readonly registerPatient: RegisterPatient,
    private readonly listAppointments: ListPatientAppointments,
  ) {}

  register(req: HttpRequest): Promise<HttpResponse> {
    return withErrorHandling(async () => {
      const result = await this.registerPatient.execute({ name: String(req.body.name), email: String(req.body.email) });
      return result.ok ? { status: 201, body: result.value } : { status: 409, body: { message: result.error.message } };
    });
  }

  appointments(req: HttpRequest): Promise<HttpResponse> {
    return withErrorHandling(async () => {
      const result = await this.listAppointments.execute(req.params.id);
      return { status: 200, body: result.ok ? result.value : [] };
    });
  }
}
