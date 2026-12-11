import { Component, inject, OnInit } from '@angular/core';

import { SessionStore } from '../../state/session.store';

@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  styleUrls: ['auth.scss'],
  standalone: false,
})
export class LoginPage implements OnInit {
  readonly store = inject(SessionStore);

  email = '';
  password = '';

  ngOnInit(): void {
    // Tras una sesión expirada, se precarga el correo anterior.
    this.email = this.store.session()?.email ?? this.email;
  }

  get canSubmit(): boolean {
    return this.email.trim().length > 0 && this.password.length > 0 && !this.store.busy();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit) return;
    if (await this.store.login({ email: this.email, password: this.password })) this.password = '';
  }

  ionViewWillLeave(): void {
    this.store.clearError();
  }
}
