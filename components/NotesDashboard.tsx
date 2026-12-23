"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileJson,
  FileText,
  HelpCircle,
  ListChecks,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { MeetingNoteReport, Priority, SourceCategory } from "@/lib/schema";
import {
  sanitizeFilename,
  toJson,
  toMarkdown,
  toNotionSlackText,
  toTranscriptText,
  triggerFileDownload,
} from "@/lib/export";

interface NotesDashboardProps {
  report: MeetingNoteReport;
  sourceType: SourceCategory;
  sourceLabel: string;
  meetingUrl?: string;
  meetingPlatform?: string;
  audioUrl?: string | null;
  audioFilename?: string;
  completedActionItems: boolean[];
  onToggleActionItem: (index: number) => void;
}

const PRIORITY_STYLES: Record<Priority, string> = {
  High: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60",
  Medium:
    "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60",
  Low: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60",
};

function legacyCopyFallback(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    textarea.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function NotesDashboard({
  report,
  sourceType,
  sourceLabel,
  meetingUrl,
  meetingPlatform,
  audioUrl,
  audioFilename,
  completedActionItems,
  onToggleActionItem,
}: NotesDashboardProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [transcriptCopied, setTranscriptCopied] = useState(false);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (transcriptCopyTimerRef.current) clearTimeout(transcriptCopyTimerRef.current);
    };
  }, []);

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      return legacyCopyFallback(text);
    } catch {
      return legacyCopyFallback(text);
    }
  };

  const handleCopyForNotionSlack = async () => {
    const markdown = toNotionSlackText(report, completedActionItems, meetingUrl);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    const ok = await copyText(markdown);
    setCopyState(ok ? "copied" : "failed");
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), 2200);
  };

  const handleCopyTranscript = async () => {
    if (transcriptCopyTimerRef.current) clearTimeout(transcriptCopyTimerRef.current);
    const ok = await copyText(toTranscriptText(report));
    if (ok) {
      setTranscriptCopied(true);
      transcriptCopyTimerRef.current = setTimeout(
        () => setTranscriptCopied(false),
        2200
      );
    }
  };

  const handleDownloadMarkdown = () => {
    const filename = `${sanitizeFilename(report.title)}-notes.md`;
    triggerFileDownload(
      filename,
      toMarkdown(report, completedActionItems, meetingUrl),
      "text/markdown;charset=utf-8"
    );
  };

  const handleDownloadTranscriptTxt = () => {
    const filename = `${sanitizeFilename(report.title)}-transcript.txt`;
    triggerFileDownload(
      filename,
      toTranscriptText(report),
      "text/plain;charset=utf-8"
    );
  };

  const handleDownloadJson = () => {
    const filename = `${sanitizeFilename(report.title)}-notes.json`;
    triggerFileDownload(filename, toJson(report), "application/json;charset=utf-8");
  };

  const completedCount = report.actionItems.filter(
    (_, index) => Boolean(completedActionItems[index])
  ).length;

  const filteredTranscript = report.transcriptEntries.filter((entry) => {
    if (!transcriptQuery.trim()) return true;
    const q = transcriptQuery.toLowerCase();
    return (
      entry.speaker.toLowerCase().includes(q) ||
      entry.text.toLowerCase().includes(q) ||
      entry.timestamp.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="inline-flex items-center rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
            {report.contentType}
          </span>
          <span className="inline-flex items-center rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            {sourceType}
          </span>
          {meetingPlatform && (
            <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {meetingPlatform}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            <Clock className="w-3 h-3" aria-hidden="true" />
            {report.durationEstimate}
          </span>
        </div>

        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
          {report.title}
        </h1>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="truncate max-w-full">Source: {sourceLabel}</span>
          {meetingUrl && (
            <a
              href={meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              Open meeting link
            </a>
          )}
        </div>

        {/* Export Toolbar */}
        <div className="mt-5 flex flex-wrap items-center gap-2 pt-4 border-t border-zinc-100 dark:border-zinc-800">
          <button
            type="button"
            onClick={handleCopyForNotionSlack}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer"
          >
            {copyState === "copied" ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy for Notion / Slack
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download .md
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
            Download .json
          </button>

          <span role="status" className="text-xs text-zinc-500 dark:text-zinc-400">
            {copyState === "failed" ? "Copy failed — try Download .md" : ""}
          </span>
        </div>
      </div>

      {/* Audio Form Recording Player & Download */}
      {audioUrl && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <FileAudio
                className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Recorded Audio
              </h2>
            </div>
            <a
              href={audioUrl}
              download={
                audioFilename || `${sanitizeFilename(report.title)}-audio.webm`
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download Audio
            </a>
          </div>
          <audio controls src={audioUrl} className="w-full h-10" />
        </section>
      )}

      {/* Executive Summary */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles
            className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Executive Summary
          </h2>
        </div>
        <p className="text-sm sm:text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
          {report.executiveSummary}
        </p>
      </section>

      {/* Action Items */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <ListChecks
              className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Action Items
            </h2>
          </div>
          {report.actionItems.length > 0 && (
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              {completedCount} / {report.actionItems.length} completed
            </span>
          )}
        </div>

        {report.actionItems.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            No explicit action items were identified in this recording.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {report.actionItems.map((item, index) => {
              const isChecked = Boolean(completedActionItems[index]);
              return (
                <li key={`${item.task}-${index}`}>
                  <label className="flex items-start gap-3 py-3 min-h-[44px] cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleActionItem(index)}
                      className="ns-checkbox mt-0.5 shrink-0 rounded"
                    />
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm font-medium transition-colors ${
                          isChecked
                            ? "line-through text-zinc-400 dark:text-zinc-500"
                            : "text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400"
                        }`}
                      >
                        {item.task}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-zinc-700 dark:text-zinc-300">
                          <UserCheck className="w-3 h-3" aria-hidden="true" />
                          {item.owner}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${
                            PRIORITY_STYLES[item.priority]
                          }`}
                        >
                          {item.priority}
                        </span>
                        <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {item.deadline}
                        </span>
                      </div>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Key Takeaways & Key Decisions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3.5">
            Key Takeaways
          </h2>
          <ul className="space-y-2.5">
            {report.keyTakeaways.map((point, index) => (
              <li
                key={`${point.slice(0, 24)}-${index}`}
                className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed"
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Key Decisions
            </h2>
          </div>
          {report.decisions.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              No explicit decisions recorded.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.decisions.map((decision, index) => (
                <li
                  key={`${decision.slice(0, 24)}-${index}`}
                  className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed"
                >
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  <span>{decision}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Timestamped Chapters */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-4">
          Timestamped Chapters
        </h2>
        {report.chapters.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            No chapter breakdown generated.
          </p>
        ) : (
          <div className="space-y-3">
            {report.chapters.map((chapter, index) => (
              <div
                key={`${chapter.timestamp}-${index}`}
                className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 rounded-xl border border-zinc-100 dark:border-zinc-800/90 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5"
              >
                <span className="inline-flex w-fit shrink-0 items-center rounded-md bg-indigo-500/10 px-2.5 py-1 font-mono text-xs font-medium text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {chapter.timestamp}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {chapter.title}
                  </h3>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {chapter.summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Full Voice Transcript (Every Voice in Text Form) */}
      {report.transcriptEntries.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <FileText
                className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Full Voice Transcript ({report.transcriptEntries.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyTranscript}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                {transcriptCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Text
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadTranscriptTxt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download .txt
              </button>
            </div>
          </div>

          <div className="relative mb-3">
            <Search
              className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={transcriptQuery}
              onChange={(e) => setTranscriptQuery(e.target.value)}
              placeholder="Filter transcript by speaker or keyword..."
              aria-label="Filter transcript"
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 pl-8 pr-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
            {filteredTranscript.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                No matching transcript segments found.
              </p>
            ) : (
              filteredTranscript.map((entry, index) => (
                <div
                  key={`${entry.timestamp}-${entry.speaker}-${index}`}
                  className="rounded-xl border border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-950/50 p-3 text-sm"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-[11px] font-medium text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {entry.timestamp}
                    </span>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {entry.speaker}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {entry.text}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Open Questions */}
      {report.openQuestions.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5">
            <HelpCircle
              className="w-4 h-4 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Open Questions & Follow-ups
            </h2>
          </div>
          <ul className="space-y-2">
            {report.openQuestions.map((question, index) => (
              <li
                key={`${question.slice(0, 24)}-${index}`}
                className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed"
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                  aria-hidden="true"
                />
                <span>{question}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
