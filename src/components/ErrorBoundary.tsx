import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'حدث خطأ غير متوقع.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#090A0F] text-[#F8FAFC] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#11131B] border border-white/10 rounded-2xl p-6 text-center space-y-4">
            <h1 className="text-xl font-bold font-display">تعذر تحميل الواجهة</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              واجه التطبيق خطأ مؤقتاً. يمكنك إعادة تحميل الصفحة للمتابعة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#F43F5E] text-white text-sm font-semibold hover:bg-[#E11D48] transition-colors"
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
