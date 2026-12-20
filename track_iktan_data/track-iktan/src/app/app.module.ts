import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouteReuseStrategy } from '@angular/router';

import { IonicModule, IonicRouteStrategy } from '@ionic/angular/lazy';

import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';
import { environment } from '../environments/environment';
import { APP_PROVIDERS } from './core/di/providers';
import { API_CONFIG } from './core/http/api-config';
import { appKeyInterceptor, authInterceptor, httpErrorInterceptor } from './core/http/interceptors';
import { ActivitiesStore } from './presentation/state/activities.store';
import { LocalDataReloader } from './presentation/state/local-data-reloader';

@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule, IonicModule.forRoot({ mode: 'md' }), AppRoutingModule],
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    { provide: API_CONFIG, useValue: environment.api },
    // Orden: el primero envuelve a los demás, así que httpError traduce el error al final,
    // después de que auth vio el 401 original.
    provideHttpClient(withInterceptors([httpErrorInterceptor, appKeyInterceptor, authInterceptor])),
    ...APP_PROVIDERS,
    { provide: LocalDataReloader, useExisting: ActivitiesStore },
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
