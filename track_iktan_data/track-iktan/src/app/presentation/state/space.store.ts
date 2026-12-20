import { inject, Injectable, signal } from '@angular/core';

import { DomainError } from '../../domain/errors/domain-error';
import { OfflineError } from '../../domain/errors/offline-error';
import { Space, SpaceInvite } from '../../domain/models/space.model';
import {
  CreateInviteUseCase, GetSpaceUseCase, JoinSpaceUseCase, LeaveSpaceUseCase, RemoveMemberUseCase,
} from '../../domain/usecases/spaces.usecases';
import { SyncStore } from './sync.store';

/**
 * Compartir datos entre cuentas. Requiere conexión (lo decide el servidor).
 * Al entrar o salir de un espacio, la sincronización detecta el cambio y reemplaza los datos locales.
 */
@Injectable({ providedIn: 'root' })
export class SpaceStore {
  private readonly getUc = inject(GetSpaceUseCase);
  private readonly inviteUc = inject(CreateInviteUseCase);
  private readonly joinUc = inject(JoinSpaceUseCase);
  private readonly leaveUc = inject(LeaveSpaceUseCase);
  private readonly removeUc = inject(RemoveMemberUseCase);
  private readonly sync = inject(SyncStore);

  readonly space = signal<Space | null>(null);
  readonly invite = signal<SpaceInvite | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  load(): Promise<boolean> {
    return this.run(async () => this.space.set(await this.getUc.execute()));
  }

  createInvite(): Promise<boolean> {
    return this.run(async () => this.invite.set(await this.inviteUc.execute()));
  }

  /** Antes de cambiar de espacio se sube lo pendiente: lo que no llegue al servidor se perdería. */
  join(code: string): Promise<boolean> {
    return this.run(async () => {
      await this.ensureNothingPending();
      this.space.set(await this.joinUc.execute(code));
      this.invite.set(null);
      await this.sync.syncNow();
    });
  }

  leave(): Promise<boolean> {
    return this.run(async () => {
      await this.ensureNothingPending();
      this.space.set(await this.leaveUc.execute());
      this.invite.set(null);
      await this.sync.syncNow();
    });
  }

  removeMember(userId: string): Promise<boolean> {
    return this.run(async () => this.space.set(await this.removeUc.execute(userId)));
  }

  clearError(): void {
    this.error.set(null);
  }

  private async ensureNothingPending(): Promise<void> {
    await this.sync.syncNow();
    if ((await this.sync.pendingChanges()) > 0) {
      throw new DomainError('Hay cambios sin sincronizar. Revisa tu conexión e inténtalo de nuevo.');
    }
  }

  private async run(op: () => Promise<void>): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await op();
      return true;
    } catch (err) {
      if (err instanceof OfflineError) this.error.set('Sin conexión. Compartir requiere internet.');
      else if (err instanceof DomainError) this.error.set(err.message);
      else {
        console.error(err);
        this.error.set('Ocurrió un error inesperado.');
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
