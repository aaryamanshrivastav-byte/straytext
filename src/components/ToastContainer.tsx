import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastNotice } from '../network/messengerEngine';

interface ToastContainerProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
  onOpenConversation: (conversationId: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  onOpenConversation,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed top-3 right-3 z-50 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'error' || t.tone === 'warning'
              ? AlertCircle
              : Info;
        const iconColor =
          t.tone === 'success'
            ? 'text-[#34C759]'
            : t.tone === 'error'
              ? 'text-red-500'
              : t.tone === 'warning'
                ? 'text-amber-500'
                : 'text-[#007AFF]';

        return (
          <div
            key={t.id}
            onClick={() => {
              if (t.conversationId) {
                onOpenConversation(t.conversationId);
                onDismiss(t.id);
              }
            }}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-black/10 bg-white/92 p-3 shadow-xl backdrop-blur-2xl transition dark:border-white/15 dark:bg-zinc-900/92 ${
              t.conversationId ? 'cursor-pointer hover:scale-[1.01]' : ''
            }`}
          >
            <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{t.title}</p>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                {t.body}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(t.id);
              }}
              className="rounded-full p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
