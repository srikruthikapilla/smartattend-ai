import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-[100dvh] bg-[#0a0a0f] text-white flex items-center justify-center p-6">
          <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111118] p-6 text-center space-y-4">
            <img
              src="/assets/logos/logo.png"
              alt="Smart Attend"
              className="w-10 h-10 object-contain mx-auto"
            />
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-xs text-slate-400 break-words">
              {this.state.message || 'Please reload the page to continue.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0d9488] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#14b8a6] transition"
            >
              Reload page
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
