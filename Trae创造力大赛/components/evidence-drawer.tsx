"use client";

import { useEffect, useRef } from "react";

export type EvidenceSource = {
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  sources: EvidenceSource[];
  label: string;
};

export function EvidenceDrawer({ open, onClose, sources, label }: Props) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const focusable = drawer.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    const t = setTimeout(() => closeBtnRef.current?.focus(), 0);
    return () => {
      window.removeEventListener("keydown", handleKey);
      clearTimeout(t);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open) return;
    const prev = previouslyFocusedRef.current;
    if (prev && typeof prev.focus === "function") {
      prev.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40">
      <div
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="来源证据"
        tabIndex={-1}
        className="absolute bottom-0 left-0 right-0 mx-auto flex max-w-[430px] flex-col rounded-t-lg border-t border-line bg-surface"
        style={{
          maxHeight: "88vh",
          minHeight: "55vh",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <p className="font-mono text-xs text-ink-secondary">{label}</p>
            <h2 className="text-base font-semibold">来源证据</h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded border border-line flex items-center justify-center text-ink-secondary hover:bg-surface-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {sources.map((source, i) => (
            <div
              key={`${source.type}-${source.pageNumber ?? source.paragraphIndex}-${i}`}
              className="rounded border border-line p-3 bg-surface-raised"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="rounded-sm border border-line bg-surface-subtle px-2 py-0.5 font-mono text-xs text-ink-secondary">
                  {source.type === "slide"
                    ? `PPT ${source.pageNumber}`
                    : `笔记 ${(source.paragraphIndex ?? 0) + 1}`}
                </span>
                {source.title && (
                  <span className="text-xs text-ink-secondary truncate">
                    {source.title}
                  </span>
                )}
              </div>
              <p className="text-sm leading-[22px] text-ink whitespace-pre-wrap">
                {source.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
