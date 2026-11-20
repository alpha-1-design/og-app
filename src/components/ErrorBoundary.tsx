import { Component, type ReactNode } from 'react';
import { recordCrash } from '../services/crashCapture';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  crashed: boolean;
}

/**
 * Keeps a render crash from blanking the whole app and logs it so the crash
 * shows up in a tester's issue report afterwards.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { crashed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { crashed: true };
  }

  override componentDidCatch(error: Error, info: { componentStack?: string | null }): void {
    const stack = [error.stack, info.componentStack ?? undefined].filter(Boolean).join('\n');
    recordCrash({ kind: 'react', message: error.message || 'Render error', stack });
  }

  override render() {
    if (this.state.crashed) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg)] px-6 text-center text-[var(--text)]">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="max-w-xs text-sm leading-relaxed text-[var(--muted)]">
            The error was saved on this device and can be sent from Settings → About → Report an issue.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-xl bg-[var(--accent-ink)] px-5 text-sm font-semibold text-[var(--bg)]"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
