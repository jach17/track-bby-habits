import { ActivityType } from '../../domain/models/activity-type.model';

export const DEFAULT_ACTIVITY_TYPES: readonly ActivityType[] = [
  { id: 'default-feeding', name: 'Alimento', icon: '🍼', mode: 'instant', options: ['Pecho', 'Fórmula'] },
  { id: 'default-diaper', name: 'Pañal', icon: '🧷', mode: 'instant', options: ['Pipí', 'Popó'] },
  { id: 'default-nap', name: 'Siesta', icon: '😴', mode: 'span', options: [] },
];
