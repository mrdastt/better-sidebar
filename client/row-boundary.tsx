import { Component, type ReactNode } from "react";

interface Props {
  /** What the row shows. A change of it draws a broken row again. */
  data: unknown;
  /** Drawn while the row is broken. */
  fallback: ReactNode;
  children: ReactNode;
}

interface State {
  data: unknown;
  broken: boolean;
}

/** Keeps a row that fails to draw from taking the whole sidebar down with it. */
export class RowBoundary extends Component<Props, State> {
  state: State = { data: this.props.data, broken: false };
  private logged = "";

  static getDerivedStateFromError(): Partial<State> {
    return { broken: true };
  }

  static getDerivedStateFromProps({ data }: Props, state: State): State | null {
    return Object.is(data, state.data) ? null : { data, broken: false };
  }

  componentDidCatch(error: unknown) {
    // A row whose data keeps changing fails again each time; the same error is said once.
    if (String(error) === this.logged) return;
    this.logged = String(error);
    console.error("[better-sidebar] a row failed to draw", error);
  }

  render() {
    return this.state.broken ? this.props.fallback : this.props.children;
  }
}
