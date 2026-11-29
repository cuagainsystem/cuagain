import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../../services/errorReporter';

type ErrorBoundaryProps = {
  children: ReactNode;
  /** When this changes (for example the page address), a shown error is cleared. */
  resetKey?: string;
};

type ErrorBoundaryState = { failed: boolean; resetKey?: string };

/*
  Catches a screen that crashes while drawing, so the person sees a calm message instead of a
  blank page, and an administrator sees the fault in the error log. Only the error's name and
  message are sent, never the component data or what the person typed.
*/
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: ErrorBoundaryState): ErrorBoundaryState | null {
    return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    reportError({ source: 'ui.render', severity: 'error', message: `${error.name}: ${error.message}`, context: { kind: 'render' } });
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="container" role="alert" style={{ paddingBlock: 'var(--space-9)', display: 'grid', gap: 'var(--space-4)', justifyItems: 'start' }}>
        <h1 style={{ fontSize: 'var(--text-2xl)' }}>Something went wrong on this page</h1>
        <p style={{ color: 'var(--color-text-muted)', maxWidth: '55ch' }}>
          The problem was recorded and the team can see it. You can try again, or go back to the start.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: '12px 20px', borderRadius: 'var(--radius-md)', border: 0, background: 'var(--color-primary)', color: 'var(--color-on-primary)', fontWeight: 700, cursor: 'pointer' }}>
            Reload this page
          </button>
          <a href="/" style={{ padding: '12px 20px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', fontWeight: 700 }}>
            Go to the home page
          </a>
        </div>
      </div>
    );
  }
}
