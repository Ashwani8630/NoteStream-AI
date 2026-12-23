"use client";

import { useEffect, useRef } from "react";
import {
  History,
  Mic,
  Trash2,
  UploadCloud,
  Video,
  X,
} from "lucide-react";
import type { HistoryItem, SourceCategory } from "@/lib/schema";

interface HistorySidebarProps {
  id: string;
  isOpen: boolean;
  items: HistoryItem[];
  activeItemId?: string;
  onClose: () => void;
  onSelectItem: (item: HistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

const SOURCE_BADGE: Record<
  SourceCategory,
  { className: string; icon: React.ReactNode }
> = {
  YouTube: {
    className: "bg-red-500/10 text-red-700 dark:text-red-300",
    icon: <Video className="w-3 h-3" aria-hidden="true" />,
  },
  Meeting: {
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: <Mic className="w-3 h-3" aria-hidden="true" />,
  },
  Upload: {
    className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    icon: <UploadCloud className="w-3 h-3" aria-hidden="true" />,
  },
};

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function HistorySidebar({
  id,
  isOpen,
  items,
  activeItemId,
  onClose,
  onSelectItem,
  onDeleteItem,
  onClearAll,
}: HistorySidebarProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label="Analysis history drawer"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
          onClose();
        }
      }}
      className="fixed inset-0 m-0 h-dvh w-screen max-w-none max-h-none bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-[1px]"
    >
      <div className="flex h-full w-full justify-end">
        <div
          ref={sheetRef}
          className="flex h-full w-full max-w-sm flex-col border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-5 py-4">
            <div className="flex items-center gap-2">
              <History
                className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold">Saved History</h2>
              <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 tabular-nums">
                {items.length}/20
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history drawer"
              autoFocus
              className="rounded-lg p-1.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-14 px-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-400 mb-3">
                  <History className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No saved notes yet
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Your last 20 analyzed videos and meetings are stored privately in your browser.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const badge = SOURCE_BADGE[item.sourceType];
                const isSelected = item.id === activeItemId;
                return (
                  <div
                    key={item.id}
                    className={`group relative rounded-xl border transition-colors ${
                      isSelected
                        ? "border-indigo-500/60 bg-indigo-50/60 dark:bg-indigo-950/30"
                        : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 hover:bg-zinc-100/70 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectItem(item);
                        onClose();
                      }}
                      className="w-full text-left p-3.5 pr-10 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.icon}
                          {item.sourceType}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {formatShortDate(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">
                        {item.report.title}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {item.sourceLabel}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteItem(item.id);
                      }}
                      aria-label={`Delete ${item.report.title}`}
                      className="absolute right-2.5 top-3 rounded-lg p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Drawer Footer */}
          {items.length > 0 && (
            <div className="border-t border-zinc-200 dark:border-zinc-800 p-3">
              <button
                type="button"
                onClick={onClearAll}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/60 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear all history
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
