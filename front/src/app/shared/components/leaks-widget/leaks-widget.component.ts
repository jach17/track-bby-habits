import { Component, Input } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { Leak } from '../../../core/models/dashboard.model';

@Component({
  selector: 'app-leaks-widget',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card leaks-card">
      <h3 class="widget-title text-secondary">Fugas / Gastos Hormiga</h3>
      <ul class="leaks-list">
        <li *ngFor="let leak of leaks" class="leak-item">
          <span class="leak-desc">{{ leak.description }}</span>
          <span class="leak-amount mono text-blue">{{ leak.amount | currency:'USD' }}</span>
        </li>
      </ul>
      <div class="total-leaks" *ngIf="leaks && leaks.length > 0">
        <span class="text-secondary">Total Impact:</span>
        <span class="mono total-amount text-purple">{{ getTotal() | currency:'USD' }}</span>
      </div>
    </div>
  `,
  styles: [`
    .leaks-card {
      height: 100%;
      display: flex;
      flex-direction: column;
    }
    .widget-title {
      font-size: 1rem;
      font-weight: 500;
      margin-bottom: 1rem;
    }
    .leaks-list {
      list-style: none;
      padding: 0;
      margin: 0;
      flex: 1;
    }
    .leak-item {
      display: flex;
      justify-content: space-between;
      padding: 0.75rem 0;
      border-bottom: 1px solid #e5e7eb;
    }
    .leak-item:last-child {
      border-bottom: none;
    }
    .leak-desc {
      font-size: 0.875rem;
    }
    .leak-amount {
      font-weight: 500;
    }
    .total-leaks {
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 2px dashed #e5e7eb;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .total-amount {
      font-size: 1.25rem;
    }
  `]
})
export class LeaksWidgetComponent {
  @Input() leaks: Leak[] = [];

  getTotal(): number {
    return this.leaks?.reduce((sum, leak) => sum + leak.amount, 0) || 0;
  }
}
