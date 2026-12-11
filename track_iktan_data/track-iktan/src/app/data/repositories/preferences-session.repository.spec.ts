import { MemoryDatasource } from '../../testing/fakes';
import { PreferencesSessionRepository } from './preferences-session.repository';

describe('PreferencesSessionRepository', () => {
  const session = { token: 't', userId: 'u', email: 'ana@example.com', expiresAt: new Date('2026-12-31T00:00:00Z') };

  it('guarda y restaura la sesión con fechas', async () => {
    const repo = new PreferencesSessionRepository(new MemoryDatasource());
    await repo.save(session);
    expect(await repo.get()).toEqual(session);
  });

  it('clear elimina la clave', async () => {
    const ds = new MemoryDatasource();
    const repo = new PreferencesSessionRepository(ds);
    await repo.save(session);
    await repo.clear();
    expect(await repo.get()).toBeNull();
    expect(ds.store.has('auth_session')).toBe(false);
  });

  it('ignora datos incompletos', async () => {
    const ds = new MemoryDatasource();
    ds.store.set('auth_session', JSON.stringify({ email: 'x' }));
    expect(await new PreferencesSessionRepository(ds).get()).toBeNull();
  });
});
