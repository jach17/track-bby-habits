import { Clock } from '../../domain/services/clock';

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
