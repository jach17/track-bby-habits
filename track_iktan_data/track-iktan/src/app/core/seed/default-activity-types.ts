import { ActivityType } from '../../domain/models/activity-type.model';
import { DEFAULT_TYPE_IDS as ID } from '../../domain/rules/split-default-categories';

/** Una categoría por cada acción, para llevar conteos independientes. */
export const DEFAULT_ACTIVITY_TYPES: readonly ActivityType[] = [
  { id: ID.breast, name: 'Pecho', icon: '🤱', mode: 'instant', options: [] },
  { id: ID.formula, name: 'Fórmula', icon: '🍼', mode: 'instant', options: [] },
  { id: ID.pee, name: 'Pipí', icon: '💧', mode: 'instant', options: [] },
  { id: ID.poop, name: 'Popó', icon: '💩', mode: 'instant', options: [] },
  { id: ID.nap, name: 'Siesta', icon: '😴', mode: 'span', options: [] },
];
