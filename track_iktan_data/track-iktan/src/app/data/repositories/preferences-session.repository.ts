import { Session } from '../../domain/models/session.model';
import { SessionRepository } from '../../domain/repositories/session.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';

const KEY = 'auth_session';

interface SessionDto {
  token: string;
  userId: string;
  email: string;
  expiresAt: string;
}

export class PreferencesSessionRepository extends SessionRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async get(): Promise<Session | null> {
    const dto = await this.source.read<SessionDto>(KEY);
    if (!dto?.token || !dto.expiresAt) return null;
    return { token: dto.token, userId: dto.userId, email: dto.email, expiresAt: new Date(dto.expiresAt) };
  }

  save(s: Session): Promise<void> {
    const dto: SessionDto = { token: s.token, userId: s.userId, email: s.email, expiresAt: s.expiresAt.toISOString() };
    return this.source.write(KEY, dto);
  }

  clear(): Promise<void> {
    return this.source.remove(KEY);
  }
}
