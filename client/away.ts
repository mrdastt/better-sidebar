import { realTimers, type Timers } from "./waiting";

/** How often, and how many times in a row, a machine must be found offline before it counts as away. */
export const AWAY_STEP_MS = 2_000;
export const AWAY_STEPS = 5;

/**
 * The machines that have been offline for ten seconds without a break. A phone drops every machine
 * when it sleeps and has them back seconds after it wakes, so shorter gaps change nothing. Counted
 * in short steps: a phone's timers stand still in its sleep, and one long timer would be over the
 * moment it wakes, before any machine had time to come back.
 */
export class AwayMachines {
  private steps = new Map<string, unknown>();
  private away = new Set<string>();

  constructor(
    private onChange: () => void,
    private timers: Timers = realTimers,
  ) {}

  has(hostId: string): boolean {
    return this.away.has(hostId);
  }

  /** Offline at this moment, also for less than ten seconds. */
  isOffline(hostId: string): boolean {
    return this.away.has(hostId) || this.steps.has(hostId);
  }

  /** The registered machines that are not online now; every other one is back, or gone. */
  sync(offline: readonly string[]) {
    for (const hostId of [...this.steps.keys()]) if (!offline.includes(hostId)) this.forget(hostId);
    const back = [...this.away].filter((hostId) => !offline.includes(hostId));
    for (const hostId of back) this.away.delete(hostId);
    for (const hostId of offline)
      if (!this.away.has(hostId) && !this.steps.has(hostId)) this.step(hostId, AWAY_STEPS);
    if (back.length > 0) this.onChange();
  }

  private step(hostId: string, left: number) {
    const next = () => {
      if (left > 1) return this.step(hostId, left - 1);
      this.steps.delete(hostId);
      this.away.add(hostId);
      this.onChange();
    };
    this.steps.set(hostId, this.timers.set(next, AWAY_STEP_MS));
  }

  private forget(hostId: string) {
    this.timers.clear(this.steps.get(hostId));
    this.steps.delete(hostId);
  }

  /** Cancels pending timers. */
  stop() {
    for (const hostId of [...this.steps.keys()]) this.forget(hostId);
  }
}
