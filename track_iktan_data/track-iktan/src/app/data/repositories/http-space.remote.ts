import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { ApiConfig } from '../../core/http/api-config';
import { Space, SpaceInvite } from '../../domain/models/space.model';
import { DeviceRemote, SpaceRemote } from '../../domain/repositories/space-remote.repository';

interface SpaceWire {
  id: string;
  is_shared: boolean;
  i_am_owner: boolean;
  members: { user_id: string; email: string; is_owner: boolean; is_me: boolean }[];
}

export function spaceFromWire(w: SpaceWire): Space {
  return {
    id: w.id,
    isShared: w.is_shared,
    iAmOwner: w.i_am_owner,
    members: w.members.map((m) => ({ userId: m.user_id, email: m.email, isOwner: m.is_owner, isMe: m.is_me })),
  };
}

export class HttpSpaceRemote extends SpaceRemote {
  constructor(
    private readonly http: HttpClient,
    private readonly config: ApiConfig,
  ) {
    super();
  }

  private url(path: string): string {
    return `${this.config.baseUrl}/spaces${path}`;
  }

  async current(): Promise<Space> {
    return spaceFromWire(await firstValueFrom(this.http.get<SpaceWire>(this.url('/current'))));
  }

  async createInvite(): Promise<SpaceInvite> {
    const res = await firstValueFrom(this.http.post<{ code: string; expires_at: string }>(this.url('/invites'), {}));
    return { code: res.code, expiresAt: new Date(res.expires_at) };
  }

  async join(code: string): Promise<Space> {
    return spaceFromWire(await firstValueFrom(this.http.post<SpaceWire>(this.url('/join'), { code })));
  }

  async leave(): Promise<Space> {
    return spaceFromWire(await firstValueFrom(this.http.post<SpaceWire>(this.url('/leave'), {})));
  }

  async removeMember(userId: string): Promise<Space> {
    return spaceFromWire(
      await firstValueFrom(this.http.delete<SpaceWire>(this.url(`/members/${encodeURIComponent(userId)}`))),
    );
  }
}

export class HttpDeviceRemote extends DeviceRemote {
  constructor(
    private readonly http: HttpClient,
    private readonly config: ApiConfig,
  ) {
    super();
  }

  async register(token: string, platform: 'android' | 'ios' | 'web'): Promise<void> {
    await firstValueFrom(this.http.put(`${this.config.baseUrl}/devices`, { token, platform }));
  }

  async unregister(token: string, platform: 'android' | 'ios' | 'web'): Promise<void> {
    await firstValueFrom(this.http.post(`${this.config.baseUrl}/devices/unregister`, { token, platform }));
  }
}
