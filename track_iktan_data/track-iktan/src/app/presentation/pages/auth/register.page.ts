import { Component, inject } from '@angular/core';

import { MIN_PASSWORD_LENGTH } from '../../../domain/usecases/auth.usecases';
import { SessionStore } from '../../state/session.store';

@Component({
  selector: 'app-register',
  templateUrl: 'register.page.html',
  styleUrls: ['auth.scss'],
  standalone: false,
})
export class RegisterPage {
  readonly store = inject(SessionStore);
  readonly minLength = MIN_PASSWORD_LENGTH;

  email = '';
  password = '';
  confirmPassword = '';

  get canSubmit(): boolean {
    return (
      this.email.trim().length > 0 &&
      this.password.length > 0 &&
      this.confirmPassword.length > 0 &&
      !this.store.busy()
    );
  }

  async submit(): Promise<void> {
    if (!this.canSubmit) return;
    await this.store.register({ email: this.email, password: this.password, confirmPassword: this.confirmPassword });
  }

  ionViewWillLeave(): void {
    this.store.clearError();
  }
}
