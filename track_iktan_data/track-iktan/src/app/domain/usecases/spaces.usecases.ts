import { DomainError } from '../errors/domain-error';
import { Space, SpaceInvite } from '../models/space.model';
import { SpaceRemote } from '../repositories/space-remote.repository';

/** Mismo criterio que el servidor: se ignoran espacios, guiones y mayúsculas al escribir el código. */
export function normalizeInviteCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export class GetSpaceUseCase {
  constructor(private readonly remote: SpaceRemote) {}
  execute(): Promise<Space> {
    return this.remote.current();
  }
}

export class CreateInviteUseCase {
  constructor(private readonly remote: SpaceRemote) {}
  execute(): Promise<SpaceInvite> {
    return this.remote.createInvite();
  }
}

export class JoinSpaceUseCase {
  constructor(private readonly remote: SpaceRemote) {}
  async execute(code: string): Promise<Space> {
    const clean = normalizeInviteCode(code);
    if (clean.length < 4) throw new DomainError('Escribe el código que te compartieron.');
    return this.remote.join(clean);
  }
}

export class LeaveSpaceUseCase {
  constructor(private readonly remote: SpaceRemote) {}
  execute(): Promise<Space> {
    return this.remote.leave();
  }
}

export class RemoveMemberUseCase {
  constructor(private readonly remote: SpaceRemote) {}
  execute(userId: string): Promise<Space> {
    return this.remote.removeMember(userId);
  }
}
