export class DomainError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
  }
}

export class SlotUnavailableError extends DomainError {
  constructor(slot: string) {
    super(`Jadwal ${slot} sudah terisi`, 'SLOT_UNAVAILABLE');
  }
}

export class InvalidEmailError extends DomainError {
  constructor(email: string) {
    super(`Email tidak valid: ${email}`, 'INVALID_EMAIL');
  }
}
