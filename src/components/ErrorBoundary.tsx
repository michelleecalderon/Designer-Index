import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Warm-paper React ErrorBoundary so unexpected component render errors
 * present a clean recovery card instead of crashing the directory.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught an error:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="my-6 bg-card border border-hairline-strong rounded-[24px] p-8 text-center max-w-lg mx-auto"
      >
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-[12px] bg-danger/10 text-danger mb-3">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="font-display text-lg font-semibold text-ink mb-1.5">
          {this.props.fallbackTitle ?? 'Something interrupted this view'}
        </h2>
        <p className="text-sm text-ink-secondary mb-5 leading-relaxed">
          Your saved entries are safe. Reset this view or reload the page to continue.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={this.handleReset}
            className="motion-press pad-btn-md inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium bg-ink text-card rounded-[10px] hover:bg-ink-secondary cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset view</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="motion-press pad-btn-md min-h-[40px] text-xs font-medium text-ink border border-hairline-strong bg-card rounded-[10px] hover:bg-raised cursor-pointer"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
