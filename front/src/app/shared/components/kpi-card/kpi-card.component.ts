import { Component, Input } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';

@Component({
  selector: 'app-kpi-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card kpi-card">
      <div class="kpi-title text-secondary">{{ title }}</div>
      <div class="kpi-value mono text-blue">
        {{ isCurrency ? (value | currency:'USD') : value }}
      </div>
      <div class="kpi-subtitle text-secondary" *ngIf="subtitle">{{ subtitle }}</div>
    </div>
  `,
  styles: [`
    .kpi-card {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .kpi-title {
      font-size: 0.875rem;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .kpi-value {
      font-size: 1.5rem;
      font-weight: 600;
    }
    .kpi-subtitle {
      font-size: 0.75rem;
    }
  `]
})
export class KpiCardComponent {
  @Input() title: string = '';
  @Input() value: number | string = '';
  @Input() subtitle?: string;
  @Input() isCurrency: boolean = true;
}
