import { Email } from '../value-objects/Email';

export class Patient {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly email: Email,
  ) {}

  static register(id: string, name: string, email: string): Patient {
    return new Patient(id, name.trim(), Email.create(email));
  }
}
