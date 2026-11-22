import { Component, type ReactNode } from 'react';
import { recordCrash } from '../services/crashCapture';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  crashed: boolean;
  message: string;
  stack?: string;
  showDetails: boolean;
  copied: boolean;
}

/**
 * Keeps a render crash from blanking the whole app and logs it so the crash
 * shows up in a tester's issue report afterwards. The screen also shows what
 * broke and can copy the trace, because "Something went wrong" with no detail
 * makes a device-only crash impossible to fix.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    crashed: false,
    message: '',
    showDetails: false,
    copied: false,
  };

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return {
      crashed: true,
      message: error instanceof Error ? error.message || 'Render error' : String(error),
    };
  }

  override componentDidCatch(error: Error, info: { componentStack?: string | null }): void {
    const stack = [error.stack, info.componentStack ?? undefined].filter(Boolean).join('\n');
    this.setState({ stack });
    recordCrash({ kind: 'react', message: error.message || 'Render error', stack });
  }

  private retry = (): void => {
    // Most render crashes come from one bad item or one failed lazy import;
    // trying again is cheaper than reloading the whole app.
    this.setState({ crashed: false, message: '', stack: undefined, copied: false });
  };

  private copyDetails = async (): Promise<void> => {
    const details = [
      `Message: ${this.state.message}`,
      this.state.stack ?? '',
      `Version: ${import.meta.env.MODE}`,
      `At: ${new Date().toISOString()}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
    } catch {
      this.setState({ copied: false });
    }
  };

  override render() {
    if (this.state.crashed) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto bg-[var(--bg)] px-6 py-10 text-center text-[var(--text)]">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="max-w-sm text-sm leading-relaxed text-[var(--muted)]">
            The error was saved on this device and can be sent from Settings → About → Report an issue.
          </p>
          {this.state.message && (
            <button
              type="button"
              onClick={() => this.setState({ showDetails: !this.state.showDetails })}
              className="max-w-sm break-words rounded-lg px-2 py-1 font-mono text-xs text-[var(--danger)] underline decoration-dotted"
            >
              {this.state.message}
            </button>
          )}
          {this.state.showDetails && this.state.stack && (
            <pre className="max-h-52 w-full max-w-lg overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-left font-mono text-[10px] leading-relaxed text-[var(--muted)]">
              {this.state.stack}
            </pre>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.retry}
              className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold hover:bg-[var(--hover)]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => void this.copyDetails()}
              className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold hover:bg-[var(--hover)]"
            >
              {this.state.copied ? 'Copied' : 'Copy details'}
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-11 rounded-xl bg-[var(--accent-ink)] px-5 text-sm font-semibold text-[var(--bg)]"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
