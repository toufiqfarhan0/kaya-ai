"use client";

import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  preventClose?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  preventClose = false,
  children,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pointerDownTargetRef = useRef<EventTarget | null>(null);
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (open) {
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      if (typeof el.showModal === "function") {
        if (!el.open) el.showModal();
      } else {
        el.setAttribute("open", "");
        el.focus();
      }
      return () => {
        if (typeof el.close === "function" && el.open) {
          el.close();
        } else {
          el.removeAttribute("open");
        }
        const prev = previousFocusRef.current;
        if (prev && prev.isConnected && typeof prev.focus === "function") {
          prev.focus();
        }
      };
    }

    if (typeof el.close === "function" && el.open) {
      el.close();
    } else {
      el.removeAttribute("open");
    }
    return undefined;
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onCancel={(e) => {
        if (preventClose) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !preventClose && ref.current && typeof ref.current.showModal !== "function") {
          e.preventDefault();
          onClose();
        }
      }}
      onPointerDown={(e) => {
        pointerDownTargetRef.current = e.target;
      }}
      onClick={(e) => {
        if (
          !preventClose &&
          e.target === ref.current &&
          pointerDownTargetRef.current === ref.current
        ) {
          onClose();
        }
        pointerDownTargetRef.current = null;
      }}
      className={cn(
        "m-auto w-[min(820px,calc(100vw-2rem))] co-stock-cast p-0 text-sl-ink open:flex open:flex-col focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
        className
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-sl-hairline bg-sl-recessed px-6 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="font-display text-lg font-semibold text-sl-ink">
            {title}
          </h2>
          {subtitle && (
            <p id={subtitleId} className="mt-1 text-xs text-sl-mute tabular-figures">
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={preventClose}
          onClick={onClose}
          aria-label="Close dialog"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center co-btn-card text-sl-ink disabled:opacity-40"
        >
          <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <div
        tabIndex={0}
        className="max-h-[75vh] overflow-auto overscroll-contain p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--color-focus)]"
      >
        {children}
      </div>
    </dialog>
  );
}
