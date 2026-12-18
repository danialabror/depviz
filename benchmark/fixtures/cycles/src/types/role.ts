import type { User } from './user';

export interface Role {
  title: string;
  members: User[];
}
