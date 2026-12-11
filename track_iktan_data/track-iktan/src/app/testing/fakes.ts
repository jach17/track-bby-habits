import { ActivityEntry } from '../domain/models/activity-entry.model';
import { ActivityType } from '../domain/models/activity-type.model';
import { ActivityEntryRepository } from '../domain/repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../domain/repositories/activity-type.repository';
import { SchemaVersionRepository } from '../domain/repositories/schema-version.repository';
import { ExportFile, FileExporter } from '../domain/services/file-exporter';
import { Clock } from '../domain/services/clock';
import { IdGenerator } from '../domain/services/id-generator';

export class InMemoryTypeRepository extends ActivityTypeRepository {
  constructor(public items: ActivityType[] = []) {
    super();
  }
  async getAll() { return [...this.items]; }
  async add(t: ActivityType) { this.items.push(t); }
  async remove(id: string) { this.items = this.items.filter((x) => x.id !== id); }
  async update(t: ActivityType) { this.items = this.items.map((x) => (x.id === t.id ? t : x)); }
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
  async removeByType(typeId: string) {
    const before = this.items.length;
    this.items = this.items.filter((x) => x.typeId !== typeId);
    return before - this.items.length;
  }
  async renameOptions(typeId: string, renames: ReadonlyMap<string, string>) {
    let n = 0;
    this.items = this.items.map((x) => {
      const to = x.typeId === typeId && x.option !== null ? renames.get(x.option) : undefined;
      if (to === undefined) return x;
      n++;
      return { ...x, option: to };
    });
    return n;
  }
  /** Cuántas veces se reescribió toda la colección (debe evitarse fuera de migraciones). */
  replaceAllCalls = 0;
  async replaceAll(e: ActivityEntry[]) { this.replaceAllCalls++; this.items = [...e]; }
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

export class InMemorySchemaVersion extends SchemaVersionRepository {
  constructor(public value = 0) { super(); }
  async get() { return this.value; }
  async set(v: number) { this.value = v; }
}

export class CapturingExporter extends FileExporter {
  files: ExportFile[] = [];
  async save(f: ExportFile) { this.files.push(f); }
}
