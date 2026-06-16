export interface NextPayment {
  amount: number;
  date: string;
  description: string;
}

export interface Kpis {
  currentBalance: number;
  burnRate: number;
  savingsGoal: number;
  nextPayment: NextPayment;
}

export interface ChartDataset {
  label?: string;
  data: number[];
  borderColor?: string;
  backgroundColor: string | string[];
}

export interface ChartData {
  labels: string[];
  datasets: ChartDataset[];
}

export interface Leak {
  id: number;
  description: string;
  amount: number;
}

export interface RecentMovement {
  id: number;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
}

export interface DashboardData {
  kpis: Kpis;
  flowChart: ChartData;
  categoryChart: ChartData;
  leaks: Leak[];
  recentMovements: RecentMovement[];
}
