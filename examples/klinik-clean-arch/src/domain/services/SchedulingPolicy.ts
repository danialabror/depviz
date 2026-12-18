import { TimeSlot } from '../value-objects/TimeSlot';
import { DomainError } from '../errors/DomainError';

const OPEN_HOUR = 8;
const CLOSE_HOUR = 17;

export function assertWithinPracticeHours(slot: TimeSlot): void {
  const startHour = slot.start.getHours();
  const endHour = slot.end.getHours() + slot.end.getMinutes() / 60;
  if (startHour < OPEN_HOUR || endHour > CLOSE_HOUR) {
    throw new DomainError('Di luar jam praktik (08.00–17.00)', 'OUTSIDE_HOURS');
  }
}

export function defaultSlot(start: Date): TimeSlot {
  return new TimeSlot(start, 30);
}
