'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './primitives';

/**
 * Dialog built on the native <dialog> element so focus trapping, Esc handling
 * and the top layer come from the platform rather than a custom focus manager.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  confirmClose = true,
  dirty: dirtyProp,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  /** Ask for confirmation when closing with unsaved changes (default true). */
  confirmClose?: boolean;
  /** Optional explicit dirty override; otherwise tracked from user edits inside the modal. */
  dirty?: boolean;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [internalDirty, setInternalDirty] = React.useState(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const isDirty = dirtyProp ?? internalDirty;

  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  React.useEffect(() => {
    setInternalDirty(false);
    setConfirmDiscard(false);
  }, [open]);

  const requestClose = React.useCallback(() => {
    if (confirmClose && isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [confirmClose, isDirty, onClose]);

  const widths = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    '2xl': 'max-w-6xl',
  } as const;

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (confirmDiscard) {
          setConfirmDiscard(false);
          return;
        }
        requestClose();
      }}
      className={cn(
        // `m-auto` is what centres the dialog: the browser's own stylesheet
        // centres a modal <dialog> with `margin: auto`, and Tailwind's preflight
        // resets every element to `margin: 0`, which was pinning it top-left.
        'relative m-auto w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-0 text-[var(--color-fg)] shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm',
        'open:animate-in-fade',
        widths[size],
      )}
    >
      {open ? (
        <div
          className="flex flex-col"
          onInputCapture={() => setInternalDirty(true)}
          onChangeCapture={() => setInternalDirty(true)}
          onClickCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('[role="option"], [role="switch"], [role="checkbox"], [role="radio"]')) {
              setInternalDirty(true);
            }
          }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border)] px-4 sm:px-6 py-3 sm:py-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">{title}</h2>
              {description ? (
                <p className="mt-0.5 text-xs text-[var(--color-fg-muted)]">{description}</p>
              ) : null}
            </div>
            <Button variant="ghost" size="icon" onClick={requestClose} aria-label="Хаах">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="max-h-[min(80vh,760px)] overflow-y-auto px-4 sm:px-6 py-3.5 sm:py-5 pb-6 sm:pb-7">{children}</div>

          {footer ? (
            <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 border-t border-[var(--color-border)] bg-[var(--color-surface-2)] px-4 sm:px-6 py-3 sm:py-3.5">
              {footer}
            </div>
          ) : null}

          {confirmDiscard ? (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="modal-discard-title"
              className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
            >
              <div className="w-full max-w-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl">
                <h3 id="modal-discard-title" className="text-sm font-semibold text-[var(--color-fg)]">
                  Хадгалаагүй өөрчлөлт байна
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-fg-muted)]">
                  Та өөрчлөлтөө хадгалаагүй байна. Хаахдаа итгэлтэй байна уу?
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirmDiscard(false)}
                  >
                    Үгүй, үргэлжлүүлэх
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => {
                      setConfirmDiscard(false);
                      setInternalDirty(false);
                      onClose();
                    }}
                  >
                    Тийм, хаах
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Confirmation prompt for destructive or irreversible operations. */
export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Батлах',
  tone = 'danger',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      confirmClose={false}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Цуцлах
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--color-fg-muted)]">{message}</p>
    </Modal>
  );
}
