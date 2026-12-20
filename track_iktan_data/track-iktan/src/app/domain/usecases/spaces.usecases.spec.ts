import { DomainError } from '../errors/domain-error';
import { Space, SpaceInvite } from '../models/space.model';
import { SpaceRemote } from '../repositories/space-remote.repository';
import { JoinSpaceUseCase, normalizeInviteCode } from './spaces.usecases';

class FakeSpaceRemote extends SpaceRemote {
  joined: string[] = [];
  private readonly space: Space = { id: 's', isShared: true, iAmOwner: false, members: [] };
  async current() { return this.space; }
  async createInvite(): Promise<SpaceInvite> { return { code: 'ABC234', expiresAt: new Date() }; }
  async join(code: string) { this.joined.push(code); return this.space; }
  async leave() { return this.space; }
  async removeMember() { return this.space; }
}

describe('Espacios compartidos', () => {
  it('normaliza el código como lo escribe la gente', () => {
    expect(normalizeInviteCode(' k7p-2qx ')).toBe('K7P2QX');
  });

  it('unirse manda el código limpio y rechaza códigos vacíos', async () => {
    const remote = new FakeSpaceRemote();
    const uc = new JoinSpaceUseCase(remote);
    await uc.execute('k7p 2qx');
    expect(remote.joined).toEqual(['K7P2QX']);
    await expect(uc.execute(' - ')).rejects.toBeInstanceOf(DomainError);
  });
});
