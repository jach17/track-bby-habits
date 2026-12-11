import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

import { authGuard, guestGuard } from './presentation/guards/auth.guards';

const routes: Routes = [
  {
    path: 'auth',
    canMatch: [guestGuard],
    loadChildren: () => import('./presentation/pages/auth/auth.module').then((m) => m.AuthPageModule),
  },
  {
    path: '',
    canMatch: [authGuard],
    loadChildren: () => import('./presentation/pages/tabs/tabs.module').then((m) => m.TabsPageModule),
  },
  // Si ninguna ruta coincide (p. ej. un guard la rechazó y no aplica redirección), a login.
  { path: '**', redirectTo: 'auth/login' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
