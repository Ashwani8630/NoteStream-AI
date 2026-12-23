"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  ExternalLink,
  FileAudio,
  FileVideo,
  Link2,
  Mic,
  MonitorSpeaker,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  Video,
  X,
} from "lucide-react";
import { extractYouTubeVideoId, getYouTubeThumbnailUrl } from "@/lib/youtube";
import { parseMeetingUrl } from "@/lib/meeting";

type InputTab = "upload" | "youtube" | "record";
type RecordingStatus = "idle" | "recording" | "paused";
type CaptureMode = "tab-and-mic" | "mic-only";

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB
const ACCEPTED_EXTENSIONS = [".mp3", ".wav", ".m4a", ".webm", ".mp4"];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface InputHubProps {
  onAnalyzeMedia: (
    file: File,
    sourceType: "Upload" | "Meeting",
    meetingUrl?: string
  ) => Promise<void>;
  onAnalyzeYouTube: (url: string) => Promise<void>;
  disabled?: boolean;
}

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isSupportedMediaFile(file: File): boolean {
  const nameLower = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
  const mimeBase = file.type.split(";")[0]?.toLowerCase() ?? "";
  const validMimes = [
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/webm",
    "video/webm",
    "video/mp4",
  ];
  return hasValidExt || validMimes.includes(mimeBase);
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function InputHub({
  onAnalyzeMedia,
  onAnalyzeYouTube,
  disabled = false,
}: InputHubProps) {
  const [activeTab, setActiveTab] = useState<InputTab>("upload");

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputId = useId();

  // YouTube state
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const youtubeInputId = useId();
  const detectedVideoId = extractYouTubeVideoId(youtubeUrl);

  // Recorder & Meeting Link state
  const [meetingUrlInput, setMeetingUrlInput] = useState("");
  const [captureMode, setCaptureMode] = useState<CaptureMode>("tab-and-mic");
  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recorderError, setRecorderError] = useState<string | null>(null);
  const [liveCaptions, setLiveCaptions] = useState<string[]>([]);
  const [interimCaption, setInterimCaption] = useState("");
  const [extensionReady, setExtensionReady] = useState(false);
  const [isLaunchingMeeting, setIsLaunchingMeeting] = useState(false);
  const [extensionRecordingNotice, setExtensionRecordingNotice] = useState<string | null>(
    null
  );
  const meetingUrlId = useId();

  const parsedMeeting = parseMeetingUrl(meetingUrlInput);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamsRef = useRef<MediaStream[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shouldSubmitOnStopRef = useRef(false);
  const meetingUrlForStopRef = useRef<string | undefined>(undefined);

  const stopTimer = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  const stopSpeechPreview = () => {
    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      speechRecognitionRef.current = null;
    }
  };

  const releaseMediaResources = () => {
    for (const stream of activeStreamsRef.current) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    activeStreamsRef.current = [];

    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || !event.data?.type) return;
      if (event.data.type === "NOTESTREAM_EXTENSION_READY") {
        setExtensionReady(true);
      } else if (
        event.data.type === "NOTESTREAM_PREFILL_URL" &&
        typeof event.data.url === "string"
      ) {
        const incomingUrl = event.data.url.trim();
        if (!incomingUrl) return;
        const ytId = extractYouTubeVideoId(incomingUrl);
        if (ytId) {
          setYoutubeUrl(incomingUrl);
          setYoutubeError(null);
          setActiveTab("youtube");
        } else if (parseMeetingUrl(incomingUrl)) {
          setMeetingUrlInput(incomingUrl);
          setRecorderError(null);
          setActiveTab("record");
        }
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ type: "NOTESTREAM_PING_EXTENSION" }, "*");

    return () => {
      window.removeEventListener("message", onMessage);
      stopTimer();
      stopSpeechPreview();
      releaseMediaResources();
    };
  }, []);

  const validateAndSetFile = (file: File | undefined) => {
    setUploadError(null);
    if (!file) return;

    if (!isSupportedMediaFile(file)) {
      setUploadError(
        "Unsupported file type. Please choose an .mp3, .wav, .m4a, .webm, or .mp4 file."
      );
      return;
    }

    if (file.size === 0) {
      setUploadError("The selected file is empty.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError(
        `File is ${formatFileSize(file.size)}, which exceeds the 25 MB upload limit.`
      );
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    validateAndSetFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    validateAndSetFile(event.dataTransfer.files?.[0]);
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile || disabled) return;
    setUploadError(null);
    await onAnalyzeMedia(selectedFile, "Upload");
  };

  const handleYouTubeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    setYoutubeError(null);

    if (!youtubeUrl.trim()) {
      setYoutubeError("Please enter a YouTube URL.");
      return;
    }

    if (!detectedVideoId) {
      setYoutubeError(
        "Could not recognize a valid YouTube link. Use youtube.com/watch?v=... or youtu.be/..."
      );
      return;
    }

    await onAnalyzeYouTube(youtubeUrl.trim());
  };

  const startLiveSpeechPreview = () => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) return;

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event) => {
        let interim = "";
        const finalized: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result[0]?.transcript?.trim() ?? "";
          if (!transcript) continue;
          if (result.isFinal) {
            finalized.push(transcript);
          } else {
            interim += `${transcript} `;
          }
        }
        if (finalized.length > 0) {
          setLiveCaptions((prev) => [...prev, ...finalized].slice(-30));
        }
        setInterimCaption(interim.trim());
      };

      recognition.onerror = () => {
        // Non-fatal: full Gemini transcript still runs on recorded audio
      };

      recognition.start();
      speechRecognitionRef.current = recognition;
    } catch {
      // Ignore if speech preview cannot initialize
    }
  };

  const startRecording = async (): Promise<boolean> => {
    setRecorderError(null);
    setExtensionRecordingNotice(null);
    setLiveCaptions([]);
    setInterimCaption("");

    if (meetingUrlInput.trim() && !parsedMeeting) {
      setRecorderError(
        "Please enter a valid http/https meeting URL or clear the meeting link field."
      );
      return false;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setRecorderError(
        "Live audio recording is not supported in this browser. Try Chrome, Edge, or Firefox."
      );
      return false;
    }

    try {
      const streamsToClean: MediaStream[] = [];
      let recordingStream: MediaStream;

      if (captureMode === "tab-and-mic") {
        if (!navigator.mediaDevices.getDisplayMedia) {
          setRecorderError(
            "Tab/system audio capture is unavailable in this browser. Switch to Microphone Only or use the Chrome Extension."
          );
          return false;
        }

        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        streamsToClean.push(displayStream);

        // Drop video tracks immediately; we only need the meeting's audio stream
        for (const videoTrack of displayStream.getVideoTracks()) {
          videoTrack.stop();
        }

        const displayAudioTracks = displayStream.getAudioTracks();
        if (displayAudioTracks.length === 0) {
          for (const track of displayStream.getTracks()) track.stop();
          setRecorderError(
            'No meeting audio was shared. When selecting your meeting tab, check "Also share tab audio" so remote voices are captured.'
          );
          return false;
        }

        let micStream: MediaStream | null = null;
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsToClean.push(micStream);
        } catch {
          // Continue with tab audio if mic permission is unavailable
        }

        const ctx = new AudioContext();
        audioContextRef.current = ctx;
        const destination = ctx.createMediaStreamDestination();

        const tabSource = ctx.createMediaStreamSource(
          new MediaStream(displayAudioTracks)
        );
        tabSource.connect(destination);

        if (micStream && micStream.getAudioTracks().length > 0) {
          const micSource = ctx.createMediaStreamSource(micStream);
          micSource.connect(destination);
        }

        recordingStream = destination.stream;
      } else {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamsToClean.push(micStream);
        recordingStream = micStream;
      }

      activeStreamsRef.current = streamsToClean;
      recordedChunksRef.current = [];
      shouldSubmitOnStopRef.current = false;
      meetingUrlForStopRef.current = parsedMeeting?.normalizedUrl;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ];
      const mimeType =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";

      const recorder = mimeType
        ? new MediaRecorder(recordingStream, { mimeType })
        : new MediaRecorder(recordingStream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopTimer();
        stopSpeechPreview();
        releaseMediaResources();

        const shouldSubmit = shouldSubmitOnStopRef.current;
        const savedMeetingUrl = meetingUrlForStopRef.current;
        shouldSubmitOnStopRef.current = false;
        meetingUrlForStopRef.current = undefined;
        setRecordingStatus("idle");
        setInterimCaption("");

        if (!shouldSubmit) {
          recordedChunksRef.current = [];
          setRecordingSeconds(0);
          setLiveCaptions([]);
          return;
        }

        const resolvedMime = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordedChunksRef.current, { type: resolvedMime });
        recordedChunksRef.current = [];
        setRecordingSeconds(0);
        setLiveCaptions([]);

        if (blob.size === 0) {
          setRecorderError("No audio was captured. Please check your audio sources.");
          return;
        }

        if (blob.size > MAX_FILE_SIZE_BYTES) {
          setRecorderError(
            `Recording size (${formatFileSize(blob.size)}) exceeds the 25 MB limit.`
          );
          return;
        }

        const extension = resolvedMime.includes("mp4") ? "m4a" : "webm";
        const timestamp = new Date().toISOString().slice(0, 16).replace("T", "_");
        const recordedFile = new File(
          [blob],
          `meeting-${timestamp}.${extension}`,
          { type: resolvedMime }
        );

        await onAnalyzeMedia(recordedFile, "Meeting", savedMeetingUrl);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setRecordingSeconds(0);
      setRecordingStatus("recording");
      startLiveSpeechPreview();

      stopTimer();
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
      return true;
    } catch (err) {
      releaseMediaResources();
      stopSpeechPreview();
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Permission was denied or screen sharing was cancelled."
          : "Unable to start audio capture. Ensure microphone and tab audio permissions are allowed.";
      setRecorderError(message);
      return false;
    }
  };

  const handleJoinAndRecord = async () => {
    if (!parsedMeeting || disabled || recordingStatus !== "idle" || isLaunchingMeeting) {
      return;
    }

    setRecorderError(null);
    setExtensionRecordingNotice(null);

    if (extensionReady) {
      setIsLaunchingMeeting(true);
      const extensionOutcome = await new Promise<{
        ok: boolean;
        error?: string;
      }>((resolve) => {
        const timeoutId = setTimeout(() => {
          window.removeEventListener("message", listener);
          resolve({ ok: false, error: "Extension timed out." });
        }, 7000);

        const listener = (event: MessageEvent) => {
          if (event.source !== window || !event.data?.type) return;
          if (event.data.type === "NOTESTREAM_EXTENSION_STARTED") {
            clearTimeout(timeoutId);
            window.removeEventListener("message", listener);
            resolve({ ok: true });
          } else if (event.data.type === "NOTESTREAM_EXTENSION_FALLBACK") {
            clearTimeout(timeoutId);
            window.removeEventListener("message", listener);
            resolve({ ok: false, error: event.data.error });
          }
        };

        window.addEventListener("message", listener);
        window.postMessage(
          {
            type: "NOTESTREAM_JOIN_AND_RECORD",
            meetingUrl: parsedMeeting.normalizedUrl,
            serverUrl: window.location.origin,
            includeMic: true,
          },
          "*"
        );
      });

      setIsLaunchingMeeting(false);
      if (extensionOutcome.ok) {
        setExtensionRecordingNotice(
          "Meeting opened and recording started automatically in the NoteStream AI extension (see the REC badge in your browser toolbar)."
        );
        return;
      }

      // Extension already opened the meeting tab; fall back to browser capture here
      await startRecording();
      return;
    }

    if (captureMode === "mic-only") {
      const started = await startRecording();
      if (started) {
        window.open(parsedMeeting.normalizedUrl, "_blank", "noopener,noreferrer");
      }
      return;
    }

    // Tab + Mic mode: open the meeting tab first so it appears in the share picker, then start capture
    window.open(parsedMeeting.normalizedUrl, "_blank", "noopener,noreferrer");
    await startRecording();
  };

  const togglePauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (recordingStatus === "recording" && recorder.state === "recording") {
      recorder.pause();
      stopTimer();
      stopSpeechPreview();
      setRecordingStatus("paused");
    } else if (recordingStatus === "paused" && recorder.state === "paused") {
      recorder.resume();
      setRecordingStatus("recording");
      startLiveSpeechPreview();
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    }
  };

  const stopAndAnalyzeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    shouldSubmitOnStopRef.current = true;
    recorder.stop();
  };

  const discardRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    shouldSubmitOnStopRef.current = false;
    recorder.stop();
  };

  const tabs: Array<{ id: InputTab; label: string; icon: React.ReactNode }> = [
    {
      id: "upload",
      label: "Upload Video / Audio",
      icon: <UploadCloud className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: "youtube",
      label: "YouTube URL",
      icon: <Video className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: "record",
      label: "Meeting Link & Record",
      icon: <Mic className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  return (
    <section className="w-full max-w-3xl mx-auto">
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-sm overflow-hidden">
        {/* Tabs Header */}
        <div
          role="tablist"
          aria-label="Media input mode"
          className="grid grid-cols-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/60 p-1.5 gap-1"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const isLocked = recordingStatus !== "idle" && tab.id !== "record";
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={disabled || isLocked}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isActive
                    ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs ring-1 ring-zinc-200/80 dark:ring-zinc-700/80"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-6 sm:p-8">
          {/* Tab 1: Upload Video/Audio */}
          {activeTab === "upload" && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!disabled) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`relative rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/20"
                    : "border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600 bg-zinc-50/50 dark:bg-zinc-950/30"
                }`}
              >
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept=".mp3,.wav,.m4a,.webm,.mp4,audio/*,video/*"
                  onChange={handleFileChange}
                  disabled={disabled}
                  className="sr-only"
                />
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                  <UploadCloud className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Drag and drop your video or audio file here
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Supports .mp4, .webm, .mp3, .wav, .m4a up to 25 MB
                </p>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Browse files
                </button>
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{uploadError}</span>
                </div>
              )}

              {selectedFile && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                      {selectedFile.type.startsWith("video") ||
                      selectedFile.name.toLowerCase().endsWith(".mp4") ? (
                        <FileVideo className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        <FileAudio className="w-5 h-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      aria-label="Remove selected file"
                      className="inline-flex items-center justify-center rounded-lg p-2 text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={handleUploadSubmit}
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Generate Notes
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: YouTube URL */}
          {activeTab === "youtube" && (
            <form onSubmit={handleYouTubeSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor={youtubeInputId}
                  className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
                >
                  Paste a YouTube video link
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <input
                      id={youtubeInputId}
                      type="url"
                      value={youtubeUrl}
                      onChange={(e) => {
                        setYoutubeUrl(e.target.value);
                        if (youtubeError) setYoutubeError(null);
                      }}
                      placeholder="https://www.youtube.com/watch?v=..."
                      disabled={disabled}
                      className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 pr-9 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    {youtubeUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setYoutubeUrl("");
                          setYoutubeError(null);
                        }}
                        aria-label="Clear URL"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={disabled || !youtubeUrl.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Summarize Video
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Works with standard watch links, youtu.be short links, and live streams with captions.
                </p>
              </div>

              {youtubeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{youtubeError}</span>
                </div>
              )}

              {detectedVideoId && (
                <div className="flex items-center gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
                  <div className="relative h-20 w-36 shrink-0 overflow-hidden rounded-lg bg-zinc-200 dark:bg-zinc-800">
                    <Image
                      src={getYouTubeThumbnailUrl(detectedVideoId)}
                      alt={`Thumbnail preview for YouTube video ${detectedVideoId}`}
                      fill
                      sizes="144px"
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-600 dark:text-red-400">
                      <Video className="w-3.5 h-3.5" aria-hidden="true" />
                      Video detected
                    </span>
                    <p className="mt-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      ID: {detectedVideoId}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Ready to extract transcript & generate structured notes
                    </p>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Tab 3: Meeting Link & Live Capture */}
          {activeTab === "record" && (
            <div className="space-y-6">
              {/* Meeting Link Input & Launch */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={meetingUrlId}
                    className="flex items-center gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    <Link2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    Meeting Link (optional sync)
                  </label>
                  {parsedMeeting && (
                    <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      {parsedMeeting.platform}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id={meetingUrlId}
                    type="url"
                    value={meetingUrlInput}
                    onChange={(e) => {
                      setMeetingUrlInput(e.target.value);
                      if (recorderError) setRecorderError(null);
                    }}
                    placeholder="https://meet.google.com/abc-defg-hij or Zoom / Teams link"
                    disabled={disabled || recordingStatus !== "idle"}
                    className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
                  />
                  {parsedMeeting && (
                    <button
                      type="button"
                      disabled={
                        disabled || recordingStatus !== "idle" || isLaunchingMeeting
                      }
                      onClick={() => void handleJoinAndRecord()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      {isLaunchingMeeting ? "Joining..." : "Join & Record"}
                    </button>
                  )}
                </div>

                {/* Capture Source Mode */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5">
                    <button
                      type="button"
                      disabled={recordingStatus !== "idle"}
                      onClick={() => setCaptureMode("tab-and-mic")}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                        captureMode === "tab-and-mic"
                          ? "bg-indigo-600 text-white"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      <MonitorSpeaker className="w-3.5 h-3.5" aria-hidden="true" />
                      Meeting Tab + Mic (All Voices)
                    </button>
                    <button
                      type="button"
                      disabled={recordingStatus !== "idle"}
                      onClick={() => setCaptureMode("mic-only")}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                        captureMode === "mic-only"
                          ? "bg-indigo-600 text-white"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      Microphone Only
                    </button>
                  </div>

                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {captureMode === "tab-and-mic"
                      ? 'Select your meeting tab and enable "Share tab audio" to record every participant.'
                      : "Records local microphone audio only."}
                  </p>
                </div>
              </div>

              {/* Recorder Status & Controls */}
              <div className="flex flex-col items-center text-center py-2 space-y-5">
                <div
                  className={`relative flex h-20 w-20 items-center justify-center rounded-full border transition-colors ${
                    recordingStatus === "recording"
                      ? "border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400"
                      : recordingStatus === "paused"
                      ? "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      : "border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {recordingStatus === "recording" && (
                    <span
                      className="absolute inset-0 rounded-full bg-red-500/20 animate-ping"
                      aria-hidden="true"
                    />
                  )}
                  <Mic className="w-8 h-8 relative" aria-hidden="true" />
                </div>

                <div>
                  <div
                    aria-live="polite"
                    className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50"
                  >
                    {formatTimer(recordingSeconds)}
                  </div>
                  <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                    {recordingStatus === "idle" &&
                      "Captures meeting voices in both audio (.webm) and full speaker text transcript."}
                    {recordingStatus === "recording" &&
                      "Recording audio & streaming live text preview..."}
                    {recordingStatus === "paused" && "Recording paused"}
                  </p>
                </div>

                {extensionRecordingNotice && (
                  <div
                    role="status"
                    className="w-full rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-left text-xs text-emerald-700 dark:text-emerald-300"
                  >
                    {extensionRecordingNotice}
                  </div>
                )}

                {recorderError && (
                  <div
                    role="alert"
                    className="w-full flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-left text-sm text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{recorderError}</span>
                  </div>
                )}

                {recordingStatus === "idle" ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 text-white px-6 py-3 text-sm font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    {captureMode === "tab-and-mic"
                      ? "Sync Meeting Tab & Record"
                      : "Start Microphone Recording"}
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={togglePauseRecording}
                      className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      {recordingStatus === "recording" ? (
                        <>
                          <Pause className="w-4 h-4" aria-hidden="true" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" aria-hidden="true" />
                          Resume
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={stopAndAnalyzeRecording}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                      Stop & Generate Notes + Transcript
                    </button>

                    <button
                      type="button"
                      onClick={discardRecording}
                      aria-label="Discard recording"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      Discard
                    </button>
                  </div>
                )}

                {/* Live Voice-to-Text Preview */}
                {recordingStatus !== "idle" &&
                  (liveCaptions.length > 0 || interimCaption) && (
                    <div className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 p-4 text-left">
                      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
                        Live Voice Preview
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        {liveCaptions.map((line, i) => (
                          <p key={`${i}-${line.slice(0, 12)}`}>{line}</p>
                        ))}
                        {interimCaption && (
                          <p className="italic text-zinc-500 dark:text-zinc-400">
                            {interimCaption}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
