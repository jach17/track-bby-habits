import { ActivityMode, ActivityType } from '../../domain/models/activity-type.model';

export interface ActivityTypeDto {
  id: string;
  name: string;
  icon: string;
  mode: ActivityMode;
  options: string[];
}

export const ActivityTypeMapper = {
  toDto(model: ActivityType): ActivityTypeDto {
    return { ...model, options: [...model.options] };
  },
  toModel(dto: ActivityTypeDto): ActivityType {
    return { ...dto, options: dto.options ?? [] };
  },
};
