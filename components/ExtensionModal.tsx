"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Puzzle, X } from "lucide-react";

interface ExtensionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ExtensionModal({ isOpen, onClose }: ExtensionModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [copiedFolder, setCopiedFolder] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleCopyFolder = async () => {
    try {
      await navigator.clipboard.writeText("chrome-extension");
      setCopiedFolder(true);
      setTimeout(() => setCopiedFolder(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Install NoteStream AI Browser Extension"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
          onClose();
        }
      }}
      className="fixed inset-0 m-0 h-dvh w-screen max-w-none max-h-none bg-transparent p-4 backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex h-full w-full items-center justify-center">
        <div
          ref={cardRef}
          className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-5 py-4">
            <div className="flex items-center gap-2">
              <Puzzle
                className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold">
                NoteStream AI Browser Extension (Chrome / Edge / Brave)
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close extension guide"
              autoFocus
              className="rounded-lg p-1.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-sm leading-relaxed">
            <p className="text-zinc-600 dark:text-zinc-400">
              Pin NoteStream AI to your browser side panel to capture active Google Meet, Zoom, Microsoft Teams, or YouTube tabs directly with one click — saving full audio and speaker-attributed text notes.
            </p>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-4 space-y-2.5 text-xs">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                Install in 4 steps (Manifest V3 Unpacked):
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-zinc-700 dark:text-zinc-300">
                <li>
                  Open <code className="rounded bg-zinc-200/70 dark:bg-zinc-800 px-1.5 py-0.5 font-mono">chrome://extensions</code> in Chrome, Edge, or Brave.
                </li>
                <li>
                  Enable <strong>Developer mode</strong> in the top-right corner.
                </li>
                <li>
                  Click <strong>Load unpacked</strong> and select the{" "}
                  <button
                    type="button"
                    onClick={handleCopyFolder}
                    className="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-1.5 py-0.5 font-mono text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 cursor-pointer"
                  >
                    chrome-extension
                    {copiedFolder ? (
                      <Check className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>{" "}
                  folder inside this project.
                </li>
                <li>
                  Click the NoteStream AI extension icon on any meeting or YouTube tab to open the Side Panel, set your server URL (e.g. <code className="font-mono">http://localhost:3002</code>), and record.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
