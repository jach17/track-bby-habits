import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';

import { LoginPage } from './login.page';
import { RegisterPage } from './register.page';

@NgModule({
  imports: [
    FormsModule,
    IonicModule,
    RouterModule.forChild([
      { path: 'login', component: LoginPage },
      { path: 'register', component: RegisterPage },
      { path: '', redirectTo: 'login', pathMatch: 'full' },
    ]),
  ],
  declarations: [LoginPage, RegisterPage],
})
export class AuthPageModule {}
