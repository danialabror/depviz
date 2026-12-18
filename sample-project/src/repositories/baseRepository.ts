import { log } from '@/utils/logger';

export class BaseRepository<T extends { id: string }> {
  protected items = new Map<string, T>();

  findById(id: string): T | undefined {
    log(`find ${id}`);
    return this.items.get(id);
  }

  save(item: T): T {
    this.items.set(item.id, item);
    return item;
  }

  findAll(): T[] {
    return [...this.items.values()];
  }
}
