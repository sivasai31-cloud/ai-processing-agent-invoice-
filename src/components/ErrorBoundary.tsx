import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Veriflow ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090B08] text-[#F7F8F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-white/[0.14] bg-[#11130F] p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold text-[#D5FF32]">
              Something went wrong
            </h1>
            <p className="text-xs text-[#A1A69C] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#e1ff63] cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
