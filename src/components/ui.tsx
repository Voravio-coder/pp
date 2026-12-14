import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { authFetch } from '../lib/firebase';

// ==================== TOAST SYSTEM ====================
type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (title: string, variant?: ToastVariant, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((title: string, variant: ToastVariant = 'info', description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-6 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto bg-white border border-[#E4E2DC] rounded-lg shadow-sm px-4 py-3 flex items-start gap-3 transition-transform duration-150"
          >
            {t.variant === 'success' && <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />}
            {t.variant === 'error' && <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />}
            {t.variant === 'info' && <Info className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[#182026] leading-snug">{t.title}</p>
              {t.description && <p className="text-xs text-[#5C6770] mt-0.5">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              aria-label="Tutup notifikasi"
              className="text-[#5C6770] hover:text-[#182026] p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

// ==================== BUTTON ====================
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function InlinePulseDots({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden="true">
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
    </span>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#A91D22] text-white hover:bg-[#8E171B] border border-transparent',
    secondary: 'bg-[#1E3A34] text-white hover:bg-[#162C27] border border-transparent',
    outline: 'bg-white text-[#182026] border border-[#E4E2DC] hover:bg-[#F1EFE9]',
    ghost: 'bg-transparent text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] border border-transparent',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] border border-transparent',
  };
  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-9 px-3 text-xs',
    md: 'h-10 px-4 text-sm',
    lg: 'h-11 px-5 text-sm',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A91D22] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <InlinePulseDots />}
      {children}
    </button>
  );
}

// ==================== FORM CONTROLS ====================
interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function FormField({ label, hint, error, required, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-[#182026]">
        {label}
        {required && <span className="text-[#A91D22] ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-[#5C6770]">{hint}</p>}
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
}

export function Input({ className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full h-10 px-3 text-sm bg-white text-[#182026] border border-[#E4E2DC] rounded-md placeholder:text-[#8A949E] focus:outline-none focus:border-[#182026] transition-colors ${className}`}
      {...props}
    />
  );
}

export function Textarea({ className = '', ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full px-3 py-2 text-sm bg-white text-[#182026] border border-[#E4E2DC] rounded-md placeholder:text-[#8A949E] focus:outline-none focus:border-[#182026] transition-colors ${className}`}
      {...props}
    />
  );
}

export function Select({ className = '', children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full h-10 px-3 text-sm bg-white text-[#182026] border border-[#E4E2DC] rounded-md focus:outline-none focus:border-[#182026] transition-colors ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Cari data...',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-[#5C6770] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 pl-9 pr-3 text-sm bg-white text-[#182026] border border-[#E4E2DC] rounded-md placeholder:text-[#8A949E] focus:outline-none focus:border-[#182026]"
      />
    </div>
  );
}

// ==================== SEMANTIC STATUS TAG (NON-PILL, WITH EXPLICIT TEXT) ====================
type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function StatusText({ tone = 'neutral', children }: { tone?: StatusTone; children: React.ReactNode }) {
  const toneClasses: Record<StatusTone, string> = {
    neutral: 'text-[#5C6770] bg-[#F1EFE9] border-[#E4E2DC]',
    success: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
    warning: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
    danger: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    info: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}

// ==================== SEGMENTED TABS ====================
export function Tabs<T extends string>({
  items,
  active,
  onChange,
}: {
  items: Array<{ id: T; label: string; count?: number }>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE5] rounded-md border border-[#E4E2DC]">
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`h-8 px-3 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isActive ? 'bg-white text-[#182026] shadow-xs' : 'text-[#5C6770] hover:text-[#182026]'
            }`}
          >
            {item.label}
            {typeof item.count === 'number' && (
              <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-75">({item.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ==================== MODAL & DRAWER ====================
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 bg-[#182026]/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 w-full ${maxWidth} bg-white border border-[#E4E2DC] rounded-t-2xl md:rounded-lg shadow-lg max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E4E2DC]">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#182026]">{title}</h3>
            {subtitle && <p className="text-xs text-[#5C6770] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </motion.div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Hapus',
  variant = 'danger',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm text-[#5C6770] leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-2 mt-6">
        <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
          Batal
        </Button>
        <Button type="button" variant={variant} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

// ==================== PAGINATION ====================
export function Pagination({
  page,
  limit,
  total,
  onPageChange,
}: {
  page: number;
  limit: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (total <= limit && page === 1) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E4E2DC] text-xs text-[#5C6770]">
      <span className="font-mono tabular-nums">
        Halaman {page} dari {totalPages} · Total {total} data
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Sebelumnya
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

// ==================== STATES ====================
export function LoadingState({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Memuat konten">
      {/* Wireframe Header Card */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-3 w-40 rounded skeleton-shimmer" />
          <div className="h-6 w-64 max-w-full rounded skeleton-shimmer" />
        </div>
        <div className="flex gap-2 shrink-0">
          <div className="h-9 w-28 rounded-md skeleton-shimmer" />
          <div className="h-9 w-28 rounded-md skeleton-shimmer" />
        </div>
      </div>

      {/* Wireframe 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="bg-white border border-[#E4E2DC] rounded-lg p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded skeleton-shimmer" />
              <div className="h-4 w-4 rounded skeleton-shimmer" />
            </div>
            <div className="h-7 w-28 rounded skeleton-shimmer" />
            <div className="h-2.5 w-32 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>

      {/* Wireframe Table / Feed Rows */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E2DC] bg-[#FAF9F6] flex items-center justify-between">
          <div className="h-4 w-48 rounded skeleton-shimmer" />
          <div className="h-4 w-20 rounded skeleton-shimmer" />
        </div>
        <div className="divide-y divide-[#E4E2DC]">
          {Array.from({ length: Math.max(3, rows) }).map((_, i) => (
            <div key={i} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-9 h-9 rounded-md skeleton-shimmer shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-3/5 max-w-xs rounded skeleton-shimmer" />
                  <div className="h-2.5 w-2/5 max-w-[200px] rounded skeleton-shimmer" />
                </div>
              </div>
              <div className="h-5 w-20 rounded skeleton-shimmer shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div className="min-h-screen bg-[#F7F6F2] flex" aria-busy="true" aria-label="Memuat kerangka aplikasi">
      {/* Desktop Sidebar Skeleton */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E4E2DC] z-30">
        <div className="h-14 px-4 border-b border-[#E4E2DC] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded skeleton-shimmer shrink-0" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-28 rounded skeleton-shimmer" />
            <div className="h-2.5 w-36 rounded skeleton-shimmer" />
          </div>
        </div>
        <div className="flex-1 p-3 space-y-6">
          {[4, 4, 4, 3].map((count, gIdx) => (
            <div key={gIdx} className="space-y-2">
              <div className="h-2.5 w-20 mx-3 rounded skeleton-shimmer" />
              <div className="space-y-1">
                {Array.from({ length: count }).map((_, idx) => (
                  <div key={idx} className="h-9 px-3 rounded-md flex items-center gap-2.5">
                    <div className="w-4 h-4 rounded skeleton-shimmer shrink-0" />
                    <div className="h-3 w-28 rounded skeleton-shimmer" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-[#E4E2DC] space-y-2">
          <div className="h-11 rounded-md skeleton-shimmer" />
          <div className="h-9 rounded-md skeleton-shimmer" />
        </div>
      </aside>

      {/* Main Frame Skeleton */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-[52px] md:h-14 bg-white/95 border-b border-[#E4E2DC] px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded skeleton-shimmer md:hidden" />
            <div className="h-4 w-44 rounded skeleton-shimmer" />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-md skeleton-shimmer" />
            <div className="w-32 h-10 rounded-md skeleton-shimmer hidden sm:block" />
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 md:px-6 lg:px-8 py-5 md:py-7 pb-24 md:pb-10">
          <LoadingState rows={5} />
        </main>
      </div>

      {/* Mobile Floating Bottom Bar Skeleton */}
      <div className="md:hidden fixed bottom-2.5 left-3 right-3 z-40 bg-white/95 border border-[#E4E2DC] rounded-2xl shadow-lg px-3 h-[58px] grid grid-cols-5 items-center gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <div className="w-5 h-5 rounded skeleton-shimmer" />
            <div className="w-8 h-2 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="bg-white border border-[#E4E2DC] rounded-lg px-6 py-12 text-center"
    >
      <p className="text-base font-semibold text-[#182026]">{title}</p>
      <p className="text-sm text-[#5C6770] mt-1 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-4">
          <Button type="button" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </motion.div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3">
        <motion.div
          animate={{ x: [0, -3, 3, -2, 0] }}
          transition={{ duration: 0.4 }}
          className="shrink-0 mt-0.5"
        >
          <AlertCircle className="w-5 h-5 text-[#B91C1C]" />
        </motion.div>
        <div>
          <p className="text-sm font-semibold text-[#991B1B]">Terjadi kendala memuat data</p>
          <p className="text-xs text-[#B91C1C] mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Muat Ulang
        </Button>
      )}
    </motion.div>
  );
}

// ==================== SECURE FILE UPLOADER & IMAGE FALLBACK ====================
export function FileUploader({
  label = 'Unggah Berkas / Foto',
  accept = 'image/jpeg,image/png,image/webp,application/pdf',
  maxMb = 5,
  currentUrl,
  onUploaded,
}: {
  label?: string;
  accept?: string;
  maxMb?: number;
  currentUrl?: string | null;
  onUploaded: (url: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const { showToast } = useToast();

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      showToast(`Ukuran file maksimal ${maxMb} MB`, 'error');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await authFetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Gagal mengunggah berkas');
      }
      onUploaded(data.url);
      showToast('Berkas berhasil diunggah', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unggahan gagal', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-2">
      <label className="inline-flex items-center gap-2 h-10 px-3.5 text-xs font-medium bg-white border border-[#E4E2DC] rounded-md text-[#182026] hover:bg-[#F1EFE9] cursor-pointer">
        {uploading ? <InlinePulseDots className="text-[#A91D22]" /> : <Upload className="w-4 h-4" />}
        <span>{uploading ? 'Mengunggah...' : label}</span>
        <input type="file" accept={accept} onChange={handleFileChange} className="sr-only" disabled={uploading} />
      </label>
      {currentUrl && (
        <p className="text-xs text-[#5C6770] truncate">
          Berkas terlampir: <span className="font-mono text-[#182026]">{currentUrl}</span>
        </p>
      )}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackText = 'KR',
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={`bg-[#EFECE5] text-[#1E3A34] flex items-center justify-center font-display font-semibold select-none ${className}`}
      >
        <span className="text-xs tracking-tight">{fallbackText.slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
