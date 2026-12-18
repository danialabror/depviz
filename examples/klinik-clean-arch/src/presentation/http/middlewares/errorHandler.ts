import { DomainError } from '@/domain/errors/DomainError';
import { logger } from '@/shared/logger';
import type { HttpResponse } from '../types';

export function handleError(error: unknown): HttpResponse {
  if (error instanceof DomainError) return { status: 422, body: { code: error.code, message: error.message } };
  logger.error(String(error));
  return { status: 500, body: { message: 'Terjadi kesalahan pada server' } };
}

export async function withErrorHandling(fn: () => Promise<HttpResponse>): Promise<HttpResponse> {
  try {
    return await fn();
  } catch (error) {
    return handleError(error);
  }
}
