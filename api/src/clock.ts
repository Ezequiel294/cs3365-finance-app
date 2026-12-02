export interface Clock {
  now(): Date;
  /** Today's date as `yyyy-mm-dd` in an IANA time zone. */
  today(timeZone?: string): string;
}

export const COSTA_RICA = 'America/Costa_Rica';

export function localDate(date: Date, timeZone = COSTA_RICA): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  today(timeZone = COSTA_RICA): string {
    return localDate(this.now(), timeZone);
  }
}

export class FixedClock implements Clock {
  constructor(private readonly at: Date) {}

  now(): Date {
    return new Date(this.at);
  }

  today(timeZone = COSTA_RICA): string {
    return localDate(this.at, timeZone);
  }
}
