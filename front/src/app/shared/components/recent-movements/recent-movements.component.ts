import { Component, Input } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe } from '@angular/common';
import { RecentMovement } from '../../../core/models/dashboard.model';

@Component({
  selector: 'app-recent-movements',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card movements-card">
      <h3 class="widget-title text-secondary">Movimientos Recientes</h3>
      <div class="table-responsive">
        <table class="minimal-table">
          <thead>
            <tr>
              <th class="text-secondary">Fecha</th>
              <th class="text-secondary">Descripción</th>
              <th class="text-secondary text-right">Monto</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let movement of movements">
              <td class="mono date-col">{{ movement.date | date:'MMM dd' }}</td>
              <td>{{ movement.description }}</td>
              <td class="mono text-right" [ngClass]="movement.type === 'income' ? 'text-purple' : 'text-blue'">
                {{ movement.amount > 0 ? '+' : '' }}{{ movement.amount | currency:'USD' }}
              </td>
            </tr>
            <tr *ngIf="!movements || movements.length === 0">
              <td colspan="3" class="text-center text-secondary py-4">No hay movimientos recientes</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .movements-card {
      height: 100%;
      display: flex;
      flex-direction: column;
    }
    .widget-title {
      font-size: 1rem;
      font-weight: 500;
      margin-bottom: 1rem;
    }
    .table-responsive {
      overflow-x: auto;
    }
    .minimal-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    .minimal-table th {
      font-size: 0.75rem;
      font-weight: 500;
      text-transform: uppercase;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid #e5e7eb;
    }
    .minimal-table td {
      padding: 0.75rem 0;
      border-bottom: 1px solid #f3f4f6;
      font-size: 0.875rem;
    }
    .minimal-table tr:last-child td {
      border-bottom: none;
    }
    .text-right {
      text-align: right;
    }
    .text-center {
      text-align: center;
    }
    .py-4 {
      padding-top: 1rem !important;
      padding-bottom: 1rem !important;
    }
    .date-col {
      color: var(--text-secondary);
      font-size: 0.8rem !important;
    }
  `]
})
export class RecentMovementsComponent {
  @Input() movements: RecentMovement[] = [];
}
