import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { httpErrorInterceptor } from '../../core/http/interceptors';
import { SpaceChangedError } from '../../domain/errors/space-changed-error';
import { HttpSyncRemote } from './http-sync.remote';

const API = 'http://api.test';
const T = new Date('2026-12-19T10:00:00Z');

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const remote = new HttpSyncRemote(TestBed.inject(HttpClient), { baseUrl: API, appKey: 'k' }, () => 'tok-fcm');
  return { remote, ctrl: TestBed.inject(HttpTestingController) };
}

afterEach(() => TestBed.inject(HttpTestingController).verify());

describe('HttpSyncRemote', () => {
  it('push: manda el contrato snake_case; las lápidas llevan campos válidos', async () => {
    const { remote, ctrl } = setup();
    const pending = remote.push({
      types: [{ id: 'default-nap', data: { id: 'default-nap', name: 'Siesta', icon: '😴', mode: 'span', options: [] }, updatedAt: T }],
      entries: [
        {
          id: 'e1',
          data: { id: 'e1', typeId: 'default-nap', option: null, start: T, end: null, note: ' ojo ' },
          updatedAt: T,
        },
        { id: 'e2', data: null, updatedAt: T },
      ],
      reminders: [
        { id: 'r1', data: { id: 'r1', name: 'Vitamina', intervalMinutes: 60, anchor: T }, updatedAt: T },
        { id: 'r2', data: null, updatedAt: T },
      ],
    }, 'space-1');

    const req = ctrl.expectOne(`${API}/sync/push`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Device-Token')).toBe('tok-fcm');
    expect(req.request.body).toEqual({
      space_id: 'space-1',
      activity_types: [
        { id: 'default-nap', updated_at: T.toISOString(), deleted: false, name: 'Siesta', icon: '😴', mode: 'span', options: [] },
      ],
      entries: [
        { id: 'e1', updated_at: T.toISOString(), deleted: false, type_id: 'default-nap', option: null, start: T.toISOString(), end: null, note: 'ojo' },
        { id: 'e2', updated_at: T.toISOString(), deleted: true, type_id: 'deleted', option: null, start: T.toISOString(), end: null, note: null },
      ],
      reminders: [
        { id: 'r1', updated_at: T.toISOString(), deleted: false, name: 'Vitamina', interval_minutes: 60, anchor: T.toISOString() },
        // La tabla exige interval_minutes > 0 incluso en lápidas.
        { id: 'r2', updated_at: T.toISOString(), deleted: true, name: '', interval_minutes: 1, anchor: T.toISOString() },
      ],
    });
    req.flush({ revision: 7, applied: 3, stale: 1, rejected: [{ kind: 'activity_type', id: 'x', reason: 'mal' }] });

    expect(await pending).toEqual({ applied: 3, stale: 1, rejected: [{ kind: 'type', id: 'x', reason: 'mal' }] });
  });

  it('pull: pide desde la revisión y convierte lápidas en data: null', async () => {
    const { remote, ctrl } = setup();
    const pending = remote.pull(5);

    const req = ctrl.expectOne((r) => r.url === `${API}/sync/pull` && r.params.get('since') === '5');
    req.flush({
      space_id: 'space-1',
      revision: 9,
      activity_types: [],
      entries: [
        { id: 'e1', type_id: 'default-nap', option: null, start: '2026-12-19T09:00:00Z', end: '2026-12-19T09:30:00Z', note: null, updated_at: '2026-12-19T10:00:00Z', deleted: false },
        { id: 'e2', type_id: 'deleted', option: null, start: '2026-12-19T09:00:00Z', end: null, note: null, updated_at: '2026-12-19T10:00:00Z', deleted: true },
      ],
      reminders: [],
    });

    expect(await pending).toEqual({
      spaceId: 'space-1',
      revision: 9,
      types: [],
      entries: [
        {
          id: 'e1',
          data: { id: 'e1', typeId: 'default-nap', option: null, start: new Date('2026-12-19T09:00:00Z'), end: new Date('2026-12-19T09:30:00Z') },
          updatedAt: T,
        },
        { id: 'e2', data: null, updatedAt: T },
      ],
      reminders: [],
    });
  });
});

describe('HttpSyncRemote con espacios', () => {
  it('push: un 409 significa que la cuenta cambió de espacio', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([httpErrorInterceptor])), provideHttpClientTesting()],
    });
    const remote = new HttpSyncRemote(TestBed.inject(HttpClient), { baseUrl: API, appKey: 'k' });
    const ctrl = TestBed.inject(HttpTestingController);
    const pending = remote.push({ types: [], entries: [], reminders: [] }, 'viejo');

    const req = ctrl.expectOne(`${API}/sync/push`);
    expect(req.request.headers.has('X-Device-Token')).toBe(false);
    req.flush({ detail: 'Tu cuenta cambió de espacio; vuelve a sincronizar.' }, { status: 409, statusText: 'Conflict' });

    await expect(pending).rejects.toBeInstanceOf(SpaceChangedError);
  });
});
