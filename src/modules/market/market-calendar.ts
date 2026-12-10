import { DateTime } from 'luxon';
import type { TimeOfDay } from '../../shared/lib/time-of-day';

// A year ahead always holds a session unless the configuration closes the market for good.
const MAX_LOOKAHEAD_DAYS = 366;

/** Decides when an order placed at a given instant is executed. */
export interface ExecutionScheduler {
  nextExecutionTime(placedAt: Date): Date;
}

/** When the market trades: its time zone, session hours, ISO weekdays (1 = Monday) and closed dates. */
export interface MarketSchedule {
  readonly timezone: string;
  readonly open: TimeOfDay;
  readonly close: TimeOfDay;
  readonly tradingWeekdays: ReadonlyArray<number>;
  readonly holidays: ReadonlyArray<string>;
}

/** Market sessions on configured weekdays and hours in the market's time zone, skipping holidays. */
export class MarketCalendar implements ExecutionScheduler {
  private readonly tradingWeekdays: ReadonlySet<number>;
  private readonly holidays: ReadonlySet<string>;

  constructor(private readonly schedule: MarketSchedule) {
    this.tradingWeekdays = new Set(schedule.tradingWeekdays);
    this.holidays = new Set(schedule.holidays);
  }

  /** Now when the market is open; otherwise the open of the next session. */
  nextExecutionTime(placedAt: Date): Date {
    const local = DateTime.fromJSDate(placedAt, { zone: this.schedule.timezone });
    if (this.isTradingDay(local)) {
      const open = this.at(local, this.schedule.open);
      if (local < open) {
        return open.toJSDate();
      }
      if (local < this.at(local, this.schedule.close)) {
        return placedAt;
      }
    }
    for (let offset = 1; offset <= MAX_LOOKAHEAD_DAYS; offset += 1) {
      const day = local.plus({ days: offset });
      if (this.isTradingDay(day)) {
        return this.at(day, this.schedule.open).toJSDate();
      }
    }
    throw new Error(`No trading session within ${String(MAX_LOOKAHEAD_DAYS)} days; check the market configuration`);
  }

  private isTradingDay(day: DateTime): boolean {
    return this.tradingWeekdays.has(day.weekday) && !this.holidays.has(day.toISODate() ?? '');
  }

  private at(day: DateTime, time: TimeOfDay): DateTime {
    return day.set({ hour: time.hour, minute: time.minute, second: 0, millisecond: 0 });
  }
}
