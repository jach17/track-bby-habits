import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { ApiConfig } from '../../core/http/api-config';
import { decodeJwtPayload } from '../../core/http/jwt';
import { AuthUser, Session } from '../../domain/models/session.model';
import { AuthRepository } from '../../domain/repositories/auth.repository';
import { Clock } from '../../domain/services/clock';

interface UserResponse {
  id: string;
  email: string;
  created_at: string;
}

interface TokenResponse {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
}

export class HttpAuthRepository extends AuthRepository {
  constructor(
    private readonly http: HttpClient,
    private readonly config: ApiConfig,
    private readonly clock: Clock,
  ) {
    super();
  }

  async register(email: string, password: string): Promise<AuthUser> {
    const res = await firstValueFrom(
      this.http.post<UserResponse>(`${this.config.baseUrl}/auth/register`, { email, password }),
    );
    return { id: res.id, email: res.email };
  }

  async login(email: string, password: string): Promise<Session> {
    const res = await firstValueFrom(
      this.http.post<TokenResponse>(`${this.config.baseUrl}/auth/login`, { email, password }),
    );
    const claims = decodeJwtPayload(res.access_token);
    return {
      token: res.access_token,
      userId: String(claims['sub']),
      email: typeof claims['email'] === 'string' ? claims['email'] : email,
      expiresAt: new Date(this.clock.now().getTime() + res.expires_in * 1000),
    };
  }
}
