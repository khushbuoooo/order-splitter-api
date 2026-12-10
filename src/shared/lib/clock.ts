/** Source of the current time, injected so time-dependent rules can be tested. */
export interface Clock {
  now(): Date;
}

/** The real wall clock. */
export const systemClock: Clock = { now: () => new Date() };
