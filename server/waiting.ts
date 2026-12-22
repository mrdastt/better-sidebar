/** How long a permission request must stay open before its chat shows Needs you. */
export const SETTLE_MS = 1500;

export interface Timers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Open permission requests by agent id. A request counts only once it has stayed open for
 * SETTLE_MS, so prompts another plugin answers at once never reach the sidebar.
 * `onChange` runs whenever the list of shown agents changes.
 */
export class WaitingAgents {
  private open = new Map<string, Map<string, unknown>>();
  private ready = new Map<string, Set<string>>();

  constructor(
    private onChange: () => void,
    private timers: Timers = realTimers,
    private delay = SETTLE_MS,
  ) {}

  /** Agents with a request open longer than the settle delay. */
  shown(): string[] {
    return [...this.ready.keys()];
  }

  /** Records a request; it shows once it stays open for the delay. */
  request(agentId: string, requestId: string) {
    const requests = this.open.get(agentId) ?? new Map<string, unknown>();
    if (requests.has(requestId)) return;
    this.open.set(agentId, requests);
    requests.set(
      requestId,
      this.timers.set(() => {
        requests.delete(requestId);
        if (requests.size === 0) this.open.delete(agentId);
        const ready = this.ready.get(agentId) ?? new Set<string>();
        const wasShown = ready.size > 0;
        this.ready.set(agentId, ready.add(requestId));
        if (!wasShown) this.onChange();
      }, this.delay),
    );
  }

  /** Closes one request, or every request of the agent when `requestId` is null. */
  settle(agentId: string, requestId: string | null) {
    const requests = this.open.get(agentId);
    for (const [id, handle] of requests ?? []) {
      if (requestId && id !== requestId) continue;
      this.timers.clear(handle);
      requests!.delete(id);
    }
    if (requests?.size === 0) this.open.delete(agentId);

    const ready = this.ready.get(agentId);
    if (!ready) return;
    if (requestId) ready.delete(requestId);
    else ready.clear();
    if (ready.size > 0) return;
    this.ready.delete(agentId);
    this.onChange();
  }

  /** Cancels pending timers. */
  stop() {
    for (const requests of this.open.values())
      for (const handle of requests.values()) this.timers.clear(handle);
    this.open.clear();
  }
}
