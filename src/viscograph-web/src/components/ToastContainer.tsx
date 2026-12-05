import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { useGraphStore, type ToastItem } from '../store/useGraphStore';

const TOAST_AUTO_DISMISS_MS = 4000;

interface ToastRowProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

function ToastRow({ toast, onDismiss }: ToastRowProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, TOAST_AUTO_DISMISS_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast.id, onDismiss]);

  const Icon =
    toast.kind === 'error'
      ? AlertCircle
      : toast.kind === 'success'
        ? CheckCircle2
        : Info;

  return (
    <div
      className={`vg-toast vg-glass is-${toast.kind}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
    >
      <Icon size={16} className="vg-toast-icon" aria-hidden="true" />
      <span className="vg-toast-message">{toast.message}</span>
      <button
        type="button"
        className="vg-toast-close"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useGraphStore((state) => state.toasts);
  const dismissToast = useGraphStore((state) => state.dismissToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="vg-toast-container"
      aria-live="polite"
      aria-label="Notifications"
    >
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} onDismiss={dismissToast} />
      ))}
    </div>
  );
}
