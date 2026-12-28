import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level safety boundary preventing an uncaught React render error
 * from collapsing the desktop/web view into an unrecoverable blank white screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    try {
      localStorage.removeItem('grid_update_cache');
      localStorage.removeItem('grid_update_last_check');
    } catch {
      // ignore storage access errors
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let isEn = false;
    try {
      isEn = localStorage.getItem('grid_app_lang') === 'en';
    } catch {
      isEn = false;
    }

    return (
      <div className="min-h-screen w-full bg-zinc-950 text-zinc-100 flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl space-y-4">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-rose-400">
              {isEn ? 'Screen Rendering Error' : '화면 렌더링 오류가 발생했습니다'}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {isEn
                ? 'The interface encountered an unexpected error. Reload to recover safely.'
                : '예기치 않은 UI 오류로 화면을 안전하게 일시 중지했습니다. 새로 고침으로 복구할 수 있습니다.'}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-[11px] font-mono text-zinc-300 break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              {isEn ? 'Clear Update Cache & Reload' : '업데이트 캐시 초기화 후 새로 고침'}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer"
            >
              {isEn ? 'Reload' : '새로 고침'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
