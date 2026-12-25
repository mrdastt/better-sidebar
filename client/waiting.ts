/** How long a permission request must stay open before its chat shows Needs you. */
export const SETTLE_MS = 1500;

export interface Timers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Open permission requests by chat. A request counts only once it has stayed open for
 * SETTLE_MS, so prompts another plugin answers at once never reach the sidebar.
 * `onChange` runs whenever the list of shown chats changes.
 */
export class WaitingAgents {
  private open = new Map<string, Map<string, unknown>>();
  private ready = new Map<string, Set<string>>();

  constructor(
    private onChange: () => void,
    private timers: Timers = realTimers,
    private delay = SETTLE_MS,
  ) {}

  /** The chat's open requests are now these; the others were answered. */
  sync(chat: string, requestIds: readonly string[]) {
    const before = [...(this.open.get(chat)?.keys() ?? []), ...(this.ready.get(chat) ?? [])];
    for (const id of requestIds) if (!before.includes(id)) this.request(chat, id);
    for (const id of before) if (!requestIds.includes(id)) this.settle(chat, id);
  }

  /** Every chat with a request open, shown or not yet. */
  known(): string[] {
    return [...new Set([...this.open.keys(), ...this.ready.keys()])];
  }

  /** Chats with a request open longer than the settle delay. */
  shown(): string[] {
    return [...this.ready.keys()];
  }

  /** Records a request; it shows once it stays open for the delay. */
  private request(chat: string, requestId: string) {
    const requests = this.open.get(chat) ?? new Map<string, unknown>();
    if (requests.has(requestId)) return;
    this.open.set(chat, requests);
    requests.set(
      requestId,
      this.timers.set(() => {
        requests.delete(requestId);
        if (requests.size === 0) this.open.delete(chat);
        const ready = this.ready.get(chat) ?? new Set<string>();
        const wasShown = ready.size > 0;
        this.ready.set(chat, ready.add(requestId));
        if (!wasShown) this.onChange();
      }, this.delay),
    );
  }

  private settle(chat: string, requestId: string) {
    const requests = this.open.get(chat);
    for (const [id, handle] of requests ?? []) {
      if (id !== requestId) continue;
      this.timers.clear(handle);
      requests!.delete(id);
    }
    if (requests?.size === 0) this.open.delete(chat);

    const ready = this.ready.get(chat);
    if (!ready) return;
    ready.delete(requestId);
    if (ready.size > 0) return;
    this.ready.delete(chat);
    this.onChange();
  }

  /** Cancels pending timers. */
  stop() {
    for (const requests of this.open.values())
      for (const handle of requests.values()) this.timers.clear(handle);
    this.open.clear();
  }
}
