import { ActivityEntry } from '../domain/models/activity-entry.model';
import { ActivityType } from '../domain/models/activity-type.model';
import { ActivityEntryRepository } from '../domain/repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../domain/repositories/activity-type.repository';
import { Clock } from '../domain/services/clock';
import { IdGenerator } from '../domain/services/id-generator';

export class InMemoryTypeRepository extends ActivityTypeRepository {
  constructor(public items: ActivityType[] = []) {
    super();
  }
  async getAll() { return [...this.items]; }
  async add(t: ActivityType) { this.items.push(t); }
  async replaceAll(t: ActivityType[]) { this.items = [...t]; }
}

export class InMemoryEntryRepository extends ActivityEntryRepository {
  constructor(public items: ActivityEntry[] = []) {
    super();
  }
  async getAll() { return [...this.items]; }
  async add(e: ActivityEntry) { this.items.push(e); }
  async update(e: ActivityEntry) { this.items = this.items.map((x) => (x.id === e.id ? e : x)); }
  async remove(id: string) { this.items = this.items.filter((x) => x.id !== id); }
}

export class FixedClock extends Clock {
  constructor(public current = new Date('2026-01-01T12:00:00')) { super(); }
  now() { return this.current; }
}

export class SequenceIds extends IdGenerator {
  private n = 0;
  next() { return `id-${++this.n}`; }
}

export const FEEDING: ActivityType = { id: 'feeding', name: 'Alimento', icon: '🍼', mode: 'instant', options: ['Pecho', 'Fórmula'] };
export const NAP: ActivityType = { id: 'nap', name: 'Siesta', icon: '😴', mode: 'span', options: [] };
