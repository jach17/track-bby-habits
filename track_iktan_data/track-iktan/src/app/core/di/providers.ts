import { inject, Provider } from '@angular/core';

import { PreferencesDatasource } from '../../data/datasources/preferences.datasource';
import { PreferencesActivityEntryRepository } from '../../data/repositories/preferences-activity-entry.repository';
import { PreferencesActivityTypeRepository } from '../../data/repositories/preferences-activity-type.repository';
import { ActivityEntryRepository } from '../../domain/repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../../domain/repositories/activity-type.repository';
import { Clock } from '../../domain/services/clock';
import { IdGenerator } from '../../domain/services/id-generator';
import { CreateActivityTypeUseCase } from '../../domain/usecases/create-activity-type.usecase';
import { EndSpanActivityUseCase } from '../../domain/usecases/end-span-activity.usecase';
import { StartSpanActivityUseCase } from '../../domain/usecases/start-span-activity.usecase';
import { DeleteEntryUseCase } from '../../domain/usecases/delete-entry.usecase';
import { GetHistoryUseCase } from '../../domain/usecases/get-history.usecase';
import { InitializeActivityTypesUseCase } from '../../domain/usecases/initialize-activity-types.usecase';
import { ImportActivitiesUseCase } from '../../domain/usecases/import-activities.usecase';
import { LogPastActivityUseCase } from '../../domain/usecases/log-past-activity.usecase';
import { LogInstantActivityUseCase } from '../../domain/usecases/log-instant-activity.usecase';
import { UpdateEntryTimeUseCase } from '../../domain/usecases/update-entry-time.usecase';
import { withLogging } from '../interceptors/logging-repository.proxy';
import { DEFAULT_ACTIVITY_TYPES } from '../seed/default-activity-types';
import { SystemClock } from '../services/system-clock.service';
import { UuidGenerator } from '../services/uuid-generator.service';

/**
 * Composition root: aquí (y solo aquí) se enlazan puertos con implementaciones.
 * Para migrar a un backend se cambian las dos líneas de repositorios.
 */
export const APP_PROVIDERS: Provider[] = [
  // Servicios
  { provide: Clock, useFactory: () => new SystemClock() },
  { provide: IdGenerator, useFactory: () => new UuidGenerator() },

  // Repositorios (puerto -> implementación)
  {
    provide: ActivityTypeRepository,
    useFactory: () =>
      withLogging(new PreferencesActivityTypeRepository(inject(PreferencesDatasource)), 'ActivityTypeRepo'),
  },
  {
    provide: ActivityEntryRepository,
    useFactory: () =>
      withLogging(new PreferencesActivityEntryRepository(inject(PreferencesDatasource)), 'ActivityEntryRepo'),
  },

  // Casos de uso
  {
    provide: InitializeActivityTypesUseCase,
    useFactory: () => new InitializeActivityTypesUseCase(inject(ActivityTypeRepository), DEFAULT_ACTIVITY_TYPES),
  },
  {
    provide: LogInstantActivityUseCase,
    useFactory: () =>
      new LogInstantActivityUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(Clock),
        inject(IdGenerator),
      ),
  },
  {
    provide: LogPastActivityUseCase,
    useFactory: () =>
      new LogPastActivityUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(Clock),
        inject(IdGenerator),
      ),
  },
  {
    provide: ImportActivitiesUseCase,
    useFactory: () =>
      new ImportActivitiesUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(LogPastActivityUseCase),
      ),
  },
  {
    provide: StartSpanActivityUseCase,
    useFactory: () =>
      new StartSpanActivityUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(Clock),
        inject(IdGenerator),
      ),
  },
  {
    provide: EndSpanActivityUseCase,
    useFactory: () => new EndSpanActivityUseCase(inject(ActivityEntryRepository), inject(Clock)),
  },
  {
    provide: CreateActivityTypeUseCase,
    useFactory: () => new CreateActivityTypeUseCase(inject(ActivityTypeRepository), inject(IdGenerator)),
  },
  { provide: GetHistoryUseCase, useFactory: () => new GetHistoryUseCase(inject(ActivityEntryRepository)) },
  {
    provide: UpdateEntryTimeUseCase,
    useFactory: () => new UpdateEntryTimeUseCase(inject(ActivityEntryRepository), inject(Clock)),
  },
  { provide: DeleteEntryUseCase, useFactory: () => new DeleteEntryUseCase(inject(ActivityEntryRepository)) },
];
