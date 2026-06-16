import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardService } from '../../core/services/dashboard.service';
import { DashboardData } from '../../core/models/dashboard.model';
import { Observable } from 'rxjs';

import { KpiCardComponent } from '../../shared/components/kpi-card/kpi-card.component';
import { FlowChartComponent } from '../../shared/components/flow-chart/flow-chart.component';
import { CategoryChartComponent } from '../../shared/components/category-chart/category-chart.component';
import { LeaksWidgetComponent } from '../../shared/components/leaks-widget/leaks-widget.component';
import { RecentMovementsComponent } from '../../shared/components/recent-movements/recent-movements.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    KpiCardComponent,
    FlowChartComponent,
    CategoryChartComponent,
    LeaksWidgetComponent,
    RecentMovementsComponent
  ],
  styleUrls: ['./dashboard.component.scss'],
  template: `
    <div class="dashboard-container">
      <header>
        <h1>Control Cockpit</h1>
      </header>

      <ng-container *ngIf="data$ | async as data; else loading">
        
        <!-- Header KPIs -->
        <section class="kpi-grid">
          <app-kpi-card title="Saldo Actual" [value]="data.kpis.currentBalance"></app-kpi-card>
          <app-kpi-card title="Burn Rate" [value]="data.kpis.burnRate"></app-kpi-card>
          <app-kpi-card title="Meta Ahorro" [value]="data.kpis.savingsGoal"></app-kpi-card>
          <app-kpi-card title="Próximo Pago" 
                        [value]="data.kpis.nextPayment.amount" 
                        [subtitle]="data.kpis.nextPayment.date + ' - ' + data.kpis.nextPayment.description">
          </app-kpi-card>
        </section>

        <!-- Center Section (Charts) -->
        <section class="main-grid">
          <app-flow-chart [data]="data.flowChart"></app-flow-chart>
          <app-category-chart [data]="data.categoryChart"></app-category-chart>
        </section>

        <!-- Bottom Section -->
        <section class="bottom-grid">
          <app-leaks-widget [leaks]="data.leaks"></app-leaks-widget>
          <app-recent-movements [movements]="data.recentMovements"></app-recent-movements>
        </section>

      </ng-container>

      <ng-template #loading>
        <div class="loading">Cargando datos...</div>
      </ng-template>
    </div>
  `
})
export class DashboardComponent implements OnInit {
  private dashboardService = inject(DashboardService);
  data$!: Observable<DashboardData>;

  ngOnInit(): void {
    this.data$ = this.dashboardService.getDashboardData();
  }
}
