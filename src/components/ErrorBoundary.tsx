import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
      message: error?.message || 'Terjadi kesalahan yang tidak terduga.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      let friendlyHint =
        'Silakan muat ulang aplikasi. Data lokal Anda tetap aman di perangkat ini.';
      if (this.state.message.includes('Quota exceeded')) {
        friendlyHint =
          'Batas kuota harian database tercapai. Kuota akan otomatis pulih keesokan harinya.';
      } else if (this.state.message.includes('permission') || this.state.message.includes('Missing or insufficient permissions')) {
        friendlyHint =
          'Akses sinkronisasi cloud ditolak. Pastikan Anda login dengan akun Google yang benar dan terverifikasi.';
      }

      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-bold text-slate-100">
                Terjadi Kendala pada Aplikasi
              </h1>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{friendlyHint}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
            >
              <RotateCcw className="h-4 w-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
