import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { HttpDeviceRemote, HttpSpaceRemote } from './http-space.remote';

const API = 'http://api.test';
const WIRE = {
  id: 'sp-1',
  is_shared: true,
  i_am_owner: false,
  members: [
    { user_id: 'u1', email: 'ana@example.com', is_owner: true, is_me: false },
    { user_id: 'u2', email: 'beto@example.com', is_owner: false, is_me: true },
  ],
};

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpClient);
  const config = { baseUrl: API, appKey: 'k' };
  return { spaces: new HttpSpaceRemote(http, config), devices: new HttpDeviceRemote(http, config), ctrl: TestBed.inject(HttpTestingController) };
}

afterEach(() => TestBed.inject(HttpTestingController).verify());

describe('HttpSpaceRemote', () => {
  it('join: POST /spaces/join y mapea miembros', async () => {
    const { spaces, ctrl } = setup();
    const pending = spaces.join('K7P2QX');
    const req = ctrl.expectOne(`${API}/spaces/join`);
    expect(req.request.body).toEqual({ code: 'K7P2QX' });
    req.flush(WIRE);
    expect(await pending).toEqual({
      id: 'sp-1',
      isShared: true,
      iAmOwner: false,
      members: [
        { userId: 'u1', email: 'ana@example.com', isOwner: true, isMe: false },
        { userId: 'u2', email: 'beto@example.com', isOwner: false, isMe: true },
      ],
    });
  });

  it('invitación, salir y quitar miembro usan sus rutas', async () => {
    const { spaces, ctrl } = setup();
    const invite = spaces.createInvite();
    ctrl.expectOne({ method: 'POST', url: `${API}/spaces/invites` }).flush({ code: 'ABC234', expires_at: '2026-12-20T12:00:00Z' });
    expect(await invite).toEqual({ code: 'ABC234', expiresAt: new Date('2026-12-20T12:00:00Z') });

    const leave = spaces.leave();
    ctrl.expectOne({ method: 'POST', url: `${API}/spaces/leave` }).flush(WIRE);
    await leave;

    const remove = spaces.removeMember('u2');
    ctrl.expectOne({ method: 'DELETE', url: `${API}/spaces/members/u2` }).flush(WIRE);
    await remove;
  });
});

describe('HttpDeviceRemote', () => {
  it('registra y da de baja el token FCM', async () => {
    const { devices, ctrl } = setup();
    const reg = devices.register('tok', 'android');
    const put = ctrl.expectOne({ method: 'PUT', url: `${API}/devices` });
    expect(put.request.body).toEqual({ token: 'tok', platform: 'android' });
    put.flush(null, { status: 204, statusText: 'No Content' });
    await reg;

    const unreg = devices.unregister('tok', 'android');
    ctrl.expectOne({ method: 'POST', url: `${API}/devices/unregister` }).flush(null, { status: 204, statusText: 'No Content' });
    await unreg;
  });
});
