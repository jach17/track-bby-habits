import { HttpClient } from '@angular/common/http';
import { inject, Provider } from '@angular/core';

import { PreferencesDatasource } from '../../data/datasources/preferences.datasource';
import { PreferencesActivityEntryRepository } from '../../data/repositories/preferences-activity-entry.repository';
import { PreferencesActivityTypeRepository } from '../../data/repositories/preferences-activity-type.repository';
import { PreferencesSchemaVersionRepository } from '../../data/repositories/preferences-schema-version.repository';
import { SchemaVersionRepository } from '../../domain/repositories/schema-version.repository';
import { MigrateCategoriesUseCase } from '../../domain/usecases/migrate-categories.usecase';
import { ActivityEntryRepository } from '../../domain/repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../../domain/repositories/activity-type.repository';
import { FileExporter } from '../../domain/services/file-exporter';
import { ExportHistoryCsvUseCase } from '../../domain/usecases/export-history-csv.usecase';
import { UpdateActivityTypeUseCase } from '../../domain/usecases/update-activity-type.usecase';
import { PreferencesReminderRepository } from '../../data/repositories/preferences-reminder.repository';
import { ReminderRepository } from '../../domain/repositories/reminder.repository';
import { ReminderScheduler } from '../../domain/services/reminder-scheduler';
import {
  CreateReminderUseCase, DeleteReminderUseCase, GetRemindersUseCase, MarkReminderDoneUseCase, UpdateReminderUseCase,
} from '../../domain/usecases/reminders.usecases';
import { Clock } from '../../domain/services/clock';
import { IdGenerator } from '../../domain/services/id-generator';
import { WidgetSync } from '../../domain/services/widget-sync';
import { AddTypeOptionUseCase } from '../../domain/usecases/add-type-option.usecase';
import { DeleteActivityTypeUseCase } from '../../domain/usecases/delete-activity-type.usecase';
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
import { HttpAuthRepository } from '../../data/repositories/http-auth.repository';
import { PreferencesSessionRepository } from '../../data/repositories/preferences-session.repository';
import { AuthRepository } from '../../domain/repositories/auth.repository';
import { SessionRepository } from '../../domain/repositories/session.repository';
import { HttpSyncRemote } from '../../data/repositories/http-sync.remote';
import { PreferencesSyncStateRepository } from '../../data/repositories/preferences-sync-state.repository';
import { SyncRemote } from '../../domain/repositories/sync-remote.repository';
import { SyncStateRepository } from '../../domain/repositories/sync-state.repository';
import { SyncUseCase } from '../../domain/usecases/sync.usecase';
import { PrepareAccountDataUseCase } from '../../domain/usecases/prepare-account-data.usecase';
import { HttpDeviceRemote, HttpSpaceRemote } from '../../data/repositories/http-space.remote';
import { DeviceRemote, SpaceRemote } from '../../domain/repositories/space-remote.repository';
import {
  CreateInviteUseCase, GetSpaceUseCase, JoinSpaceUseCase, LeaveSpaceUseCase, RemoveMemberUseCase,
} from '../../domain/usecases/spaces.usecases';
import { DeviceTokenHolder } from '../services/device-token.holder';
import {
  LoginUseCase, LogoutUseCase, RegisterUseCase, RestoreSessionUseCase,
} from '../../domain/usecases/auth.usecases';
import { API_CONFIG } from '../http/api-config';
import { withLogging } from '../interceptors/logging-repository.proxy';
import { DEFAULT_ACTIVITY_TYPES } from '../seed/default-activity-types';
import { CapacitorWidgetSync } from '../services/capacitor-widget-sync.service';
import { CapacitorFileExporter } from '../services/capacitor-file-exporter.service';
import { CapacitorReminderScheduler } from '../services/capacitor-reminder-scheduler.service';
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
  { provide: WidgetSync, useFactory: () => new CapacitorWidgetSync(inject(API_CONFIG), inject(DeviceTokenHolder)) },
  { provide: ReminderScheduler, useFactory: () => new CapacitorReminderScheduler() },
  { provide: FileExporter, useFactory: () => new CapacitorFileExporter() },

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

  {
    provide: ReminderRepository,
    useFactory: () => withLogging(new PreferencesReminderRepository(inject(PreferencesDatasource)), 'ReminderRepo'),
  },
  {
    provide: SchemaVersionRepository,
    useFactory: () => new PreferencesSchemaVersionRepository(inject(PreferencesDatasource)),
  },

  // Autenticación
  {
    provide: AuthRepository,
    useFactory: () => withLogging(new HttpAuthRepository(inject(HttpClient), inject(API_CONFIG), inject(Clock)), 'AuthRepo'),
  },
  { provide: SessionRepository, useFactory: () => new PreferencesSessionRepository(inject(PreferencesDatasource)) },
  { provide: LoginUseCase, useFactory: () => new LoginUseCase(inject(AuthRepository), inject(SessionRepository)) },
  { provide: RegisterUseCase, useFactory: () => new RegisterUseCase(inject(AuthRepository), inject(LoginUseCase)) },
  { provide: LogoutUseCase, useFactory: () => new LogoutUseCase(inject(SessionRepository)) },
  { provide: RestoreSessionUseCase, useFactory: () => new RestoreSessionUseCase(inject(SessionRepository), inject(Clock)) },

  // Espacios compartidos y avisos push
  { provide: SpaceRemote, useFactory: () => withLogging(new HttpSpaceRemote(inject(HttpClient), inject(API_CONFIG)), 'SpaceRemote') },
  { provide: DeviceRemote, useFactory: () => withLogging(new HttpDeviceRemote(inject(HttpClient), inject(API_CONFIG)), 'DeviceRemote') },
  { provide: GetSpaceUseCase, useFactory: () => new GetSpaceUseCase(inject(SpaceRemote)) },
  { provide: CreateInviteUseCase, useFactory: () => new CreateInviteUseCase(inject(SpaceRemote)) },
  { provide: JoinSpaceUseCase, useFactory: () => new JoinSpaceUseCase(inject(SpaceRemote)) },
  { provide: LeaveSpaceUseCase, useFactory: () => new LeaveSpaceUseCase(inject(SpaceRemote)) },
  { provide: RemoveMemberUseCase, useFactory: () => new RemoveMemberUseCase(inject(SpaceRemote)) },

  // Sincronización con el backend
  {
    provide: PrepareAccountDataUseCase,
    useFactory: () =>
      new PrepareAccountDataUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(ReminderRepository),
        inject(SyncStateRepository),
      ),
  },
  {
    provide: SyncRemote,
    useFactory: () => {
      const holder = inject(DeviceTokenHolder);
      return withLogging(new HttpSyncRemote(inject(HttpClient), inject(API_CONFIG), () => holder.token), 'SyncRemote');
    },
  },
  { provide: SyncStateRepository, useFactory: () => new PreferencesSyncStateRepository(inject(PreferencesDatasource)) },
  {
    provide: SyncUseCase,
    useFactory: () =>
      new SyncUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(ReminderRepository),
        inject(SyncRemote),
        inject(SyncStateRepository),
        inject(Clock),
      ),
  },

  // Casos de uso
  {
    provide: CreateReminderUseCase,
    useFactory: () => new CreateReminderUseCase(inject(ReminderRepository), inject(Clock), inject(IdGenerator)),
  },
  { provide: UpdateReminderUseCase, useFactory: () => new UpdateReminderUseCase(inject(ReminderRepository)) },
  {
    provide: MarkReminderDoneUseCase,
    useFactory: () => new MarkReminderDoneUseCase(inject(ReminderRepository), inject(Clock)),
  },
  { provide: DeleteReminderUseCase, useFactory: () => new DeleteReminderUseCase(inject(ReminderRepository)) },
  { provide: GetRemindersUseCase, useFactory: () => new GetRemindersUseCase(inject(ReminderRepository)) },
  {
    provide: MigrateCategoriesUseCase,
    useFactory: () =>
      new MigrateCategoriesUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(SchemaVersionRepository),
      ),
  },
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
        inject(Clock),
        inject(IdGenerator),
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
    provide: UpdateActivityTypeUseCase,
    useFactory: () => new UpdateActivityTypeUseCase(inject(ActivityTypeRepository), inject(ActivityEntryRepository)),
  },
  {
    provide: ExportHistoryCsvUseCase,
    useFactory: () =>
      new ExportHistoryCsvUseCase(
        inject(ActivityTypeRepository),
        inject(ActivityEntryRepository),
        inject(FileExporter),
        inject(Clock),
      ),
  },
  {
    provide: DeleteActivityTypeUseCase,
    useFactory: () => new DeleteActivityTypeUseCase(inject(ActivityTypeRepository), inject(ActivityEntryRepository)),
  },
  { provide: AddTypeOptionUseCase, useFactory: () => new AddTypeOptionUseCase(inject(ActivityTypeRepository)) },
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
