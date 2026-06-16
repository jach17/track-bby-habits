import { Component, ElementRef, Input, OnChanges, ViewChild, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChartData } from '../../../core/models/dashboard.model';

declare var Chart: any;

@Component({
  selector: 'app-category-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card chart-container">
      <h3 class="chart-title text-secondary">Expenses by Category</h3>
      <div class="canvas-wrapper">
        <canvas #chartCanvas></canvas>
      </div>
    </div>
  `,
  styles: [`
    .chart-container {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .chart-title {
      font-size: 1rem;
      font-weight: 500;
      margin-bottom: 1rem;
    }
    .canvas-wrapper {
      position: relative;
      flex: 1;
      min-height: 250px;
    }
  `]
})
export class CategoryChartComponent implements OnChanges, AfterViewInit {
  @Input() data: ChartData | undefined;
  @ViewChild('chartCanvas') chartCanvas!: ElementRef;
  
  private chart: any;

  ngAfterViewInit() {
    this.renderChart();
  }

  ngOnChanges() {
    if (this.chart) {
      this.chart.destroy();
      this.renderChart();
    }
  }

  private renderChart() {
    if (!this.data || !this.chartCanvas) return;

    const ctx = this.chartCanvas.nativeElement.getContext('2d');
    
    this.chart = new Chart(ctx, {
      type: 'doughnut',
      data: this.data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
          }
        }
      }
    });
  }
}
