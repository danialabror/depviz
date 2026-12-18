export class TimeSlot {
  constructor(
    public readonly start: Date,
    public readonly minutes: number,
  ) {}

  get end(): Date {
    return new Date(this.start.getTime() + this.minutes * 60_000);
  }

  overlaps(other: TimeSlot): boolean {
    return this.start < other.end && other.start < this.end;
  }

  label(): string {
    return `${this.start.toISOString().slice(0, 16)} (${this.minutes} menit)`;
  }
}
