import { ActivityEntry } from '../../domain/models/activity-entry.model';

/** Representación persistida: fechas como ISO-8601. */
export interface ActivityEntryDto {
  id: string;
  typeId: string;
  option: string | null;
  start: string;
  end: string | null;
}

export const ActivityEntryMapper = {
  toDto(model: ActivityEntry): ActivityEntryDto {
    return {
      id: model.id,
      typeId: model.typeId,
      option: model.option,
      start: model.start.toISOString(),
      end: model.end ? model.end.toISOString() : null,
    };
  },
  toModel(dto: ActivityEntryDto): ActivityEntry {
    return {
      id: dto.id,
      typeId: dto.typeId,
      option: dto.option ?? null,
      start: new Date(dto.start),
      end: dto.end ? new Date(dto.end) : null,
    };
  },
};
