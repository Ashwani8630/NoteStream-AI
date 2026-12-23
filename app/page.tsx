"use client";

import { useEffect, useId, useState } from "react";
import {
  AlertCircle,
  FileText,
  History,
  MessageSquare,
  Plus,
  Puzzle,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AnalysisApiResponse,
  ChatMessage,
  HistoryItem,
  SourceCategory,
} from "@/lib/schema";
import {
  clearHistory,
  deleteHistoryItem,
  getHistory,
  saveToHistory,
  updateHistoryItemCheckboxes,
} from "@/lib/history";
import {
  clearAudioRecordings,
  deleteAudioRecording,
  getAudioRecording,
  saveAudioRecording,
} from "@/lib/audio-store";
import { InputHub } from "@/components/InputHub";
import { ProcessingState } from "@/components/ProcessingState";
import { NotesDashboard } from "@/components/NotesDashboard";
import { MeetingChat } from "@/components/MeetingChat";
import { HistorySidebar } from "@/components/HistorySidebar";
import { ExtensionModal } from "@/components/ExtensionModal";

type ViewState = "input" | "processing" | "results";
type MobileResultTab = "notes" | "chat";

export default function HomePage() {
  const [viewState, setViewState] = useState<ViewState>("input");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isExtensionModalOpen, setIsExtensionModalOpen] = useState(false);

  const [activeItem, setActiveItem] = useState<HistoryItem | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [mobileTab, setMobileTab] = useState<MobileResultTab>("notes");

  const [processingMeta, setProcessingMeta] = useState<{
    sourceLabel: string;
    sourceType: SourceCategory;
  }>({ sourceLabel: "", sourceType: "Upload" });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const historyDrawerId = useId();

  // Hydrate private history safely on client mount to prevent SSR hydration mismatch
  useEffect(() => {
    const timer = setTimeout(() => {
      setHistory(getHistory());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Load persisted audio recording for the active history item and clean up object URLs
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    if (!activeItem?.id || !activeItem.hasAudio) {
      const clearTimer = setTimeout(() => setActiveAudioUrl(null), 0);
      return () => clearTimeout(clearTimer);
    }

    void getAudioRecording(activeItem.id).then((record) => {
      if (cancelled) return;
      if (record) {
        objectUrl = URL.createObjectURL(record.blob);
        setActiveAudioUrl(objectUrl);
      } else {
        setActiveAudioUrl(null);
      }
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [activeItem?.id, activeItem?.hasAudio]);

  const createAndStoreHistoryItem = async (
    payload: AnalysisApiResponse,
    sourceType: SourceCategory,
    sourceLabel: string,
    audioFile?: File
  ) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    if (audioFile) {
      await saveAudioRecording(id, audioFile, audioFile.name);
    }

    const newItem: HistoryItem = {
      id,
      createdAt: new Date().toISOString(),
      sourceType,
      sourceLabel,
      videoId: payload.videoId,
      meetingUrl: payload.meetingUrl,
      meetingPlatform: payload.meetingPlatform,
      hasAudio: Boolean(audioFile),
      audioFilename: audioFile?.name,
      report: payload.report,
      transcriptContext: payload.transcriptContext,
      completedActionItems: payload.report.actionItems.map(() => false),
    };

    const updatedHistory = saveToHistory(newItem);
    setHistory(updatedHistory);
    setActiveItem(newItem);
    setChatMessages([]);
    setMobileTab("notes");
    setViewState("results");
  };

  const handleAnalyzeMedia = async (
    file: File,
    sourceType: "Upload" | "Meeting",
    meetingUrl?: string
  ) => {
    setErrorMessage(null);
    setProcessingMeta({ sourceLabel: meetingUrl || file.name, sourceType });
    setViewState("processing");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sourceType", sourceType);
      if (meetingUrl) {
        formData.append("meetingUrl", meetingUrl);
      }

      const response = await fetch("/api/analyze-media", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as Partial<AnalysisApiResponse> & {
        error?: string;
      };

      if (!response.ok || !data.report) {
        throw new Error(data.error || "Failed to analyze the media file.");
      }

      await createAndStoreHistoryItem(
        {
          report: data.report,
          transcriptContext: data.transcriptContext ?? "",
          meetingUrl: data.meetingUrl ?? meetingUrl,
          meetingPlatform: data.meetingPlatform,
        },
        sourceType,
        file.name,
        file
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while analyzing the media."
      );
      setViewState(activeItem ? "results" : "input");
    }
  };

  const handleAnalyzeYouTube = async (url: string) => {
    setErrorMessage(null);
    setProcessingMeta({ sourceLabel: url, sourceType: "YouTube" });
    setViewState("processing");

    try {
      const response = await fetch("/api/analyze-youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      const data = (await response.json()) as Partial<AnalysisApiResponse> & {
        error?: string;
      };

      if (!response.ok || !data.report) {
        throw new Error(data.error || "Failed to analyze the YouTube video.");
      }

      await createAndStoreHistoryItem(
        {
          report: data.report,
          transcriptContext: data.transcriptContext ?? "",
          videoId: data.videoId,
        },
        "YouTube",
        url
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while analyzing the YouTube URL."
      );
      setViewState(activeItem ? "results" : "input");
    }
  };

  const handleToggleActionItem = (index: number) => {
    if (!activeItem) return;
    const nextChecked = [...activeItem.completedActionItems];
    nextChecked[index] = !nextChecked[index];

    const updatedItem: HistoryItem = {
      ...activeItem,
      completedActionItems: nextChecked,
    };
    setActiveItem(updatedItem);
    setHistory(updateHistoryItemCheckboxes(activeItem.id, nextChecked));
  };

  const handleSelectHistoryItem = (item: HistoryItem) => {
    setErrorMessage(null);
    setActiveItem(item);
    setChatMessages([]);
    setMobileTab("notes");
    setViewState("results");
  };

  const handleDeleteHistoryItem = (id: string) => {
    void deleteAudioRecording(id);
    const updated = deleteHistoryItem(id);
    setHistory(updated);
    if (activeItem?.id === id) {
      setActiveItem(null);
      setChatMessages([]);
      setViewState("input");
    }
  };

  const handleClearHistory = () => {
    void clearAudioRecordings();
    setHistory(clearHistory());
    setActiveItem(null);
    setChatMessages([]);
    setViewState("input");
    setIsHistoryOpen(false);
  };

  const handleNewAnalysis = () => {
    setErrorMessage(null);
    setActiveItem(null);
    setChatMessages([]);
    setViewState("input");
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={handleNewAnalysis}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs group-hover:bg-indigo-500 transition-colors">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                NoteStream AI
              </span>
              <span className="hidden sm:inline-block ml-2 rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
                Gemini 3.5 Flash-Lite
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {viewState !== "input" && (
              <button
                type="button"
                disabled={viewState === "processing"}
                onClick={handleNewAnalysis}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                New Summary
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsExtensionModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              <Puzzle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span className="hidden sm:inline">Browser Extension</span>
            </button>

            <button
              type="button"
              aria-expanded={isHistoryOpen}
              aria-controls={historyDrawerId}
              onClick={() => {
                setHistory(getHistory());
                setIsHistoryOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>History</span>
              {history.length > 0 && (
                <span className="rounded-full bg-indigo-500/10 px-1.5 py-0.2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {history.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-8">
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 mx-auto max-w-3xl flex items-start justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {viewState === "input" && (
          <div className="space-y-8 py-4 sm:py-8">
            <div className="max-w-2xl mx-auto text-center space-y-3">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
                Executive meeting notes & video intelligence in seconds
              </h1>
              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Upload a recording, paste a YouTube link, or sync a live meeting link to capture every voice in both audio and text with action items and Q&A.
              </p>
            </div>

            <InputHub
              onAnalyzeMedia={handleAnalyzeMedia}
              onAnalyzeYouTube={handleAnalyzeYouTube}
            />
          </div>
        )}

        {viewState === "processing" && (
          <div className="py-12">
            <ProcessingState
              sourceLabel={processingMeta.sourceLabel}
              sourceType={processingMeta.sourceType}
            />
          </div>
        )}

        {viewState === "results" && activeItem && (
          <div className="space-y-5">
            {/* Mobile view switcher */}
            <div className="lg:hidden grid grid-cols-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 p-1 gap-1">
              <button
                type="button"
                onClick={() => setMobileTab("notes")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
                  mobileTab === "notes"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-xs"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Structured Notes
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("chat")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
                  mobileTab === "chat"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-xs"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                Follow-up Q&A
              </button>
            </div>

            {/* Desktop 2-column split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div
                className={`lg:col-span-8 ${
                  mobileTab === "notes" ? "block" : "hidden lg:block"
                }`}
              >
                <NotesDashboard
                  report={activeItem.report}
                  sourceType={activeItem.sourceType}
                  sourceLabel={activeItem.sourceLabel}
                  meetingUrl={activeItem.meetingUrl}
                  meetingPlatform={activeItem.meetingPlatform}
                  audioUrl={activeAudioUrl}
                  audioFilename={activeItem.audioFilename}
                  completedActionItems={activeItem.completedActionItems}
                  onToggleActionItem={handleToggleActionItem}
                />
              </div>

              <div
                className={`lg:col-span-4 ${
                  mobileTab === "chat" ? "block" : "hidden lg:block"
                }`}
              >
                <MeetingChat
                  report={activeItem.report}
                  transcriptContext={activeItem.transcriptContext}
                  messages={chatMessages}
                  onMessagesChange={setChatMessages}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <HistorySidebar
        id={historyDrawerId}
        isOpen={isHistoryOpen}
        items={history}
        activeItemId={activeItem?.id}
        onClose={() => setIsHistoryOpen(false)}
        onSelectItem={handleSelectHistoryItem}
        onDeleteItem={handleDeleteHistoryItem}
        onClearAll={handleClearHistory}
      />

      <ExtensionModal
        isOpen={isExtensionModalOpen}
        onClose={() => setIsExtensionModalOpen(false)}
      />
    </div>
  );
}
