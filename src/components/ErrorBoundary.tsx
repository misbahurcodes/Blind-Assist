import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application error boundary caught:', error, info.componentStack);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-16">
          <section className="surface-card w-full rounded-2xl p-8 text-center">
            <h1 className="font-display text-2xl font-semibold text-white">
              Something went wrong
            </h1>
            <p className="mt-3 text-sm text-[#A1A1AA]">
              Please reload the page to continue using Blind Assist.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 min-h-[46px] rounded-xl bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Reload App
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
