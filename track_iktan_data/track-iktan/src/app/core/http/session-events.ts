import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Canal entre la capa HTTP y la UI: el interceptor avisa que el servidor rechazó la sesión
 * sin depender del store ni del router (evita dependencias circulares).
 */
@Injectable({ providedIn: 'root' })
export class SessionEvents {
  private readonly expiredSubject = new Subject<void>();
  readonly expired$ = this.expiredSubject.asObservable();

  /** Token actual; lo actualiza el SessionStore. */
  token: string | null = null;

  notifyExpired(): void {
    this.expiredSubject.next();
  }
}
