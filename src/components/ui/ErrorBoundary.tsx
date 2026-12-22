import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error, info.componentStack);
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] bg-[var(--background,#0a0a0a)] text-[var(--foreground,#f3f5f7)] flex items-center justify-center p-6">
        <div className="w-full max-w-[380px] rounded-[20px] bg-[var(--surface,#121212)] border border-[var(--border,rgba(255,255,255,0.12))] p-6 text-center space-y-4">
          <h1 className="text-[18px] font-bold">Произошла ошибка</h1>
          <p className="text-[14px] text-[var(--muted,#888888)] leading-relaxed">
            Не удалось отобразить интерфейс. Попробуйте перезагрузить страницу.
          </p>
          {this.state.errorMessage && (
            <p className="text-[12px] text-[var(--muted,#888888)] break-words font-mono bg-black/20 rounded-[10px] px-3 py-2">
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full h-[44px] rounded-[12px] bg-[var(--primary-btn-bg,#f3f5f7)] text-[var(--primary-btn-text,#0a0a0a)] text-[14.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            Перезагрузить
          </button>
        </div>
      </div>
    );
  }
}
