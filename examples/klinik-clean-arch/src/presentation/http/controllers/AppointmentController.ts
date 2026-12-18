import type { BookAppointment } from '@/application/use-cases/BookAppointment';
import type { CancelAppointment } from '@/application/use-cases/CancelAppointment';
import type { HttpRequest, HttpResponse } from '../types';
import { withErrorHandling } from '../middlewares/errorHandler';

export class AppointmentController {
  constructor(
    private readonly bookAppointment: BookAppointment,
    private readonly cancelAppointment: CancelAppointment,
  ) {}

  book(req: HttpRequest): Promise<HttpResponse> {
    return withErrorHandling(async () => {
      const result = await this.bookAppointment.execute({
        patientId: String(req.body.patientId),
        doctorId: String(req.body.doctorId),
        start: String(req.body.start),
      });
      return result.ok ? { status: 201, body: result.value } : { status: 404, body: { message: result.error.message } };
    });
  }

  cancel(req: HttpRequest): Promise<HttpResponse> {
    return withErrorHandling(async () => {
      const result = await this.cancelAppointment.execute(req.params.id);
      return result.ok ? { status: 204, body: null } : { status: 404, body: { message: result.error.message } };
    });
  }
}
