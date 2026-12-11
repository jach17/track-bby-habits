import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Session } from '../../../domain/models/session.model';
import { SessionStore } from '../../state/session.store';
import { LoginPage } from './login.page';
import { RegisterPage } from './register.page';

function storeStub(session: Session | null = null) {
  return {
    session: signal(session),
    busy: signal(false),
    error: signal<string | null>(null),
    login: vi.fn().mockResolvedValue(true),
    register: vi.fn().mockResolvedValue(true),
    clearError: vi.fn(),
  };
}

function create<T>(cls: new () => T, stub = storeStub()) {
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: stub }] });
  return { page: TestBed.runInInjectionContext(() => new cls()), stub };
}

describe('LoginPage', () => {
  it('solo permite enviar con correo y contraseña, y no mientras está ocupado', () => {
    const { page, stub } = create(LoginPage);
    expect(page.canSubmit).toBe(false);
    page.email = 'ana@example.com';
    page.password = 'x';
    expect(page.canSubmit).toBe(true);
    stub.busy.set(true);
    expect(page.canSubmit).toBe(false);
  });

  it('envía las credenciales y limpia la contraseña al entrar', async () => {
    const { page, stub } = create(LoginPage);
    page.email = 'ana@example.com';
    page.password = 'secreto123';
    await page.submit();
    expect(stub.login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'secreto123' });
    expect(page.password).toBe('');
  });

  it('precarga el correo de la sesión anterior', () => {
    const { page } = create(LoginPage, storeStub({ token: 't', userId: 'u', email: 'ana@example.com', expiresAt: new Date() }));
    page.ngOnInit();
    expect(page.email).toBe('ana@example.com');
  });

  it('limpia el error al salir', () => {
    const { page, stub } = create(LoginPage);
    page.ionViewWillLeave();
    expect(stub.clearError).toHaveBeenCalled();
  });
});

describe('RegisterPage', () => {
  it('requiere los tres campos y delega la validación al caso de uso', async () => {
    const { page, stub } = create(RegisterPage);
    page.email = 'beto@example.com';
    page.password = 'secreto123';
    expect(page.canSubmit).toBe(false);
    page.confirmPassword = 'secreto123';
    expect(page.canSubmit).toBe(true);
    await page.submit();
    expect(stub.register).toHaveBeenCalledWith({ email: 'beto@example.com', password: 'secreto123', confirmPassword: 'secreto123' });
  });
});
