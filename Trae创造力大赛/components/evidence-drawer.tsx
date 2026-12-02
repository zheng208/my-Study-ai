"use client";

import { useEffect, useRef } from "react";
import { Icon } from "./icons";

export type EvidenceItem = {
  sourceId: string;
  type: "slide" | "note";
  location: string;
  quote: string;
  note?: string;
};

export function SourceTag({
  item,
  expanded,
  onClick,
}: {
  item: EvidenceItem;
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-expanded={expanded}
      aria-haspopup="dialog"
      className="source-tag"
      data-source={item.type === "slide" ? "ppt" : "note"}
      onClick={onClick}
      type="button"
    >
      <Icon name={item.type === "slide" ? "ppt" : "note"} size={14} />
      <span className="src-label">{item.location}</span>
    </button>
  );
}

export function EvidenceDrawer({
  open,
  items,
  onClose,
}: {
  open: boolean;
  items: EvidenceItem[];
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKey);
    closeRef.current?.focus();

    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden={!open}
      className={`drawer-layer${open ? " is-open" : ""}`}
    >
      <button
        aria-label="关闭证据"
        className="drawer-backdrop"
        onClick={onClose}
        tabIndex={open ? 0 : -1}
        type="button"
      />
      <section
        aria-label="来源证据"
        aria-modal="true"
        className="drawer"
        role="dialog"
      >
        <div className="drawer__grab" />
        <div className="drawer__head">
          <div className="drawer__heading">
            <h2 className="drawer__title">来源证据</h2>
            <span className="drawer__sub">{items.length} 条</span>
          </div>
          <button
            aria-label="关闭"
            className="drawer__close"
            onClick={onClose}
            ref={closeRef}
            type="button"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer__body">
          {items.map((item) => (
            <article className="evidence" key={item.sourceId}>
              <div className="evidence__top">
                <span className="evidence__type">
                  <Icon name={item.type === "slide" ? "ppt" : "note"} size={14} />
                  {item.type === "slide" ? "课件原文" : "笔记原文"}
                </span>
                <span className="evidence__loc">{item.location}</span>
              </div>
              <blockquote className="evidence__quote">{item.quote}</blockquote>
              {item.note ? <p className="evidence__note">{item.note}</p> : null}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
