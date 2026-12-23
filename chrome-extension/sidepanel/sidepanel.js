const tabTitleEl = document.getElementById("tab-title");
const targetUrlInput = document.getElementById("target-url");
const tabHintEl = document.getElementById("tab-hint");
const platformBadgeEl = document.getElementById("platform-badge");
const openWebappBtn = document.getElementById("open-webapp-btn");
const serverUrlInput = document.getElementById("server-url");
const preset3000Btn = document.getElementById("preset-3000");
const preset3002Btn = document.getElementById("preset-3002");

const recorderSection = document.getElementById("recorder-section");
const timerEl = document.getElementById("timer");
const statusTextEl = document.getElementById("status-text");
const includeMicCheckbox = document.getElementById("include-mic");
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");
const errorBox = document.getElementById("error-box");

const youtubeSection = document.getElementById("youtube-section");
const ytStatusTextEl = document.getElementById("yt-status-text");
const ytHelperEl = document.getElementById("yt-helper");
const youtubeBtn = document.getElementById("youtube-btn");
const ytErrorBox = document.getElementById("yt-error-box");

const resultsCard = document.getElementById("results-card");
const resultTitleEl = document.getElementById("result-title");
const resultSummaryEl = document.getElementById("result-summary");
const resultActionsEl = document.getElementById("result-actions");
const resultDecisionsEl = document.getElementById("result-decisions");
const resultTranscriptEl = document.getElementById("result-transcript");
const copyMdBtn = document.getElementById("copy-md-btn");
const downloadMdBtn = document.getElementById("download-md-btn");
const downloadAudioBtn = document.getElementById("download-audio-btn");
const syncAppBtn = document.getElementById("sync-app-btn");

let currentTabUrl = "";
let latestAnalysis = null;
let isRecordingActive = false;

function formatSeconds(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function isYouTubeDomain(url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtu.be"
    );
  } catch {
    return false;
  }
}

function isYouTubeVideoUrl(url) {
  if (!isYouTubeDomain(url)) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      return parsed.pathname.split("/").filter(Boolean).length > 0;
    }
    if (parsed.searchParams.get("v")) return true;
    const segments = parsed.pathname.split("/").filter(Boolean);
    return (
      segments.length >= 2 &&
      ["shorts", "live", "embed", "v"].includes(segments[0])
    );
  } catch {
    return false;
  }
}

function detectPlatformLabel(url) {
  if (!url) return "Ready";
  const lower = url.toLowerCase();
  if (lower.includes("meet.google.com")) return "Google Meet";
  if (lower.includes("zoom.us") || lower.includes("zoom.com")) return "Zoom";
  if (lower.includes("teams.microsoft.com")) return "MS Teams";
  if (isYouTubeDomain(url)) return "YouTube";
  return "Web Tab";
}

function isRestrictedBrowserUrl(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.startsWith("chrome://") ||
    lower.startsWith("chrome-extension://") ||
    lower.startsWith("edge://") ||
    lower.startsWith("brave://") ||
    lower.startsWith("about:") ||
    lower.startsWith("devtools://") ||
    lower.startsWith("https://chromewebstore.google.com") ||
    lower.startsWith("https://chrome.google.com/webstore")
  );
}

function showError(msg) {
  if (!msg) {
    errorBox.hidden = true;
    errorBox.textContent = "";
    return;
  }
  errorBox.textContent = msg;
  errorBox.hidden = false;
}

function showYtError(msg) {
  if (!msg) {
    ytErrorBox.hidden = true;
    ytErrorBox.textContent = "";
    return;
  }
  ytErrorBox.textContent = msg;
  ytErrorBox.hidden = false;
}

function updateUrlIndicators(url) {
  const label = detectPlatformLabel(url);
  platformBadgeEl.textContent = label;

  const onYouTube = isYouTubeDomain(url) && !isRecordingActive;
  recorderSection.hidden = onYouTube;
  youtubeSection.hidden = !onYouTube;

  if (onYouTube) {
    const hasVideo = isYouTubeVideoUrl(url);
    youtubeBtn.disabled = !hasVideo;
    ytHelperEl.textContent = hasVideo
      ? "Ready to summarize this YouTube video into structured notes, timestamps, and Q&A."
      : "Open any YouTube video (or paste a video watch link above) to enable Summarize Video.";
  }

  const restricted = isRestrictedBrowserUrl(url);
  if (restricted) {
    tabHintEl.textContent =
      "Browser system pages (like chrome://extensions) cannot be recorded. Switch to a meeting, YouTube, or web tab.";
    tabHintEl.hidden = false;
  } else {
    tabHintEl.hidden = true;
    tabHintEl.textContent = "";
  }
  startBtn.disabled = restricted;
}

function toMarkdown(analysis) {
  const { report, meetingUrl } = analysis;
  const lines = [
    `# ${report.title}`,
    "",
    `**Type:** ${report.contentType} | **Duration:** ${report.durationEstimate}`,
  ];
  if (meetingUrl) lines.push(`**Meeting Link:** ${meetingUrl}`);
  lines.push("", "## Executive Summary", report.executiveSummary, "");

  if (report.actionItems?.length) {
    lines.push("## Action Items");
    for (const item of report.actionItems) {
      lines.push(
        `- [ ] **${item.task}** (Owner: ${item.owner} | Priority: ${item.priority} | Deadline: ${item.deadline})`
      );
    }
    lines.push("");
  }

  if (report.decisions?.length) {
    lines.push("## Key Decisions");
    for (const d of report.decisions) lines.push(`- ${d}`);
    lines.push("");
  }

  if (report.transcriptEntries?.length) {
    lines.push("## Full Voice Transcript");
    for (const entry of report.transcriptEntries) {
      lines.push(`- **[${entry.timestamp}] ${entry.speaker}:** ${entry.text}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function renderAnalysis(analysis) {
  if (!analysis?.report) return;
  latestAnalysis = analysis;
  const { report } = analysis;

  resultsCard.hidden = false;
  resultTitleEl.textContent = report.title;
  resultSummaryEl.textContent = report.executiveSummary;

  resultActionsEl.innerHTML = "";
  if (report.actionItems?.length) {
    for (const item of report.actionItems) {
      const li = document.createElement("li");
      li.textContent = `${item.task} — ${item.owner} (${item.priority}, ${item.deadline})`;
      resultActionsEl.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.textContent = "No action items detected.";
    resultActionsEl.appendChild(li);
  }

  resultDecisionsEl.innerHTML = "";
  if (report.decisions?.length) {
    for (const decision of report.decisions) {
      const li = document.createElement("li");
      li.textContent = decision;
      resultDecisionsEl.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.textContent = "No explicit decisions detected.";
    resultDecisionsEl.appendChild(li);
  }

  resultTranscriptEl.innerHTML = "";
  if (report.transcriptEntries?.length) {
    for (const entry of report.transcriptEntries) {
      const item = document.createElement("div");
      item.className = "transcript-item";

      const meta = document.createElement("div");
      meta.className = "transcript-meta";
      meta.textContent = `[${entry.timestamp}] ${entry.speaker}`;

      const body = document.createElement("div");
      body.textContent = entry.text;

      item.appendChild(meta);
      item.appendChild(body);
      resultTranscriptEl.appendChild(item);
    }
  } else {
    const empty = document.createElement("p");
    empty.className = "prose";
    empty.textContent = "No verbatim speaker entries returned.";
    resultTranscriptEl.appendChild(empty);
  }

  downloadAudioBtn.hidden = !analysis.audioUrl;
}

async function refreshActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabUrl = tab?.url || "";
  tabTitleEl.textContent = tab?.title || "Active Tab";
  targetUrlInput.value = currentTabUrl;
  updateUrlIndicators(currentTabUrl);
}

function setRecordingUi(isRecording, statusLabel) {
  isRecordingActive = isRecording;
  startBtn.hidden = isRecording;
  stopBtn.hidden = !isRecording;
  includeMicCheckbox.disabled = isRecording;
  statusTextEl.textContent = statusLabel;
  if (isRecording) {
    recorderSection.hidden = false;
    youtubeSection.hidden = true;
  } else {
    updateUrlIndicators(targetUrlInput.value.trim() || currentTabUrl);
  }
}

async function init() {
  const stored = await chrome.storage.local.get([
    "serverUrl",
    "latestAnalysis",
  ]);
  if (stored.serverUrl) {
    serverUrlInput.value = stored.serverUrl;
  }
  if (stored.latestAnalysis) {
    renderAnalysis(stored.latestAnalysis);
  }

  const status = await chrome.runtime.sendMessage({ type: "GET_CAPTURE_STATUS" });
  if (status?.recordingState === "recording") {
    setRecordingUi(true, "Recording tab audio...");
  } else {
    setRecordingUi(false, "Idle");
  }

  await refreshActiveTab();
}

targetUrlInput.addEventListener("input", () => {
  currentTabUrl = targetUrlInput.value.trim();
  updateUrlIndicators(currentTabUrl);
});

serverUrlInput.addEventListener("change", async () => {
  await chrome.storage.local.set({ serverUrl: serverUrlInput.value.trim() });
});

preset3000Btn.addEventListener("click", async () => {
  serverUrlInput.value = "http://localhost:3000";
  await chrome.storage.local.set({ serverUrl: "http://localhost:3000" });
});

preset3002Btn.addEventListener("click", async () => {
  serverUrlInput.value = "http://localhost:3002";
  await chrome.storage.local.set({ serverUrl: "http://localhost:3002" });
});

openWebappBtn.addEventListener("click", async () => {
  const serverUrl = serverUrlInput.value.trim() || "http://localhost:3002";
  await chrome.storage.local.set({ serverUrl });
  await chrome.runtime.sendMessage({
    type: "OPEN_WEB_APP",
    serverUrl,
  });
});

startBtn.addEventListener("click", async () => {
  showError(null);
  startBtn.disabled = true;
  const serverUrl = serverUrlInput.value.trim() || "http://localhost:3002";
  await chrome.storage.local.set({ serverUrl });

  const result = await chrome.runtime.sendMessage({
    type: "START_TAB_CAPTURE",
    serverUrl,
    includeMic: includeMicCheckbox.checked,
    targetUrl: targetUrlInput.value.trim() || currentTabUrl,
  });

  if (result?.ok) {
    timerEl.textContent = "00:00";
    setRecordingUi(true, "Recording every voice...");
  } else {
    updateUrlIndicators(targetUrlInput.value.trim() || currentTabUrl);
    showError(result?.error || "Unable to start tab recording.");
  }
});

stopBtn.addEventListener("click", async () => {
  stopBtn.disabled = true;
  statusTextEl.textContent = "Finalizing & generating notes...";
  const result = await chrome.runtime.sendMessage({ type: "STOP_TAB_CAPTURE" });
  stopBtn.disabled = false;
  if (!result?.ok) {
    showError(result?.error || "Failed to stop recording.");
    setRecordingUi(false, "Idle");
  }
});

youtubeBtn.addEventListener("click", async () => {
  const targetUrl = targetUrlInput.value.trim() || currentTabUrl;
  if (!isYouTubeVideoUrl(targetUrl)) {
    showYtError("Please open or paste a specific YouTube video URL.");
    return;
  }
  showYtError(null);
  youtubeBtn.disabled = true;
  ytStatusTextEl.textContent = "Summarizing...";

  try {
    const serverUrl = (serverUrlInput.value.trim() || "http://localhost:3002").replace(
      /\/+$/,
      ""
    );
    const response = await fetch(`${serverUrl}/api/analyze-youtube`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: targetUrl }),
    });
    const data = await response.json();
    if (!response.ok || !data.report) {
      throw new Error(data.error || "Failed to summarize YouTube video.");
    }

    const analysis = {
      report: data.report,
      transcriptContext: data.transcriptContext || "",
      videoId: data.videoId,
      meetingUrl: targetUrl,
      meetingPlatform: "YouTube",
      createdAt: new Date().toISOString(),
    };
    await chrome.storage.local.set({ latestAnalysis: analysis });
    renderAnalysis(analysis);
    ytStatusTextEl.textContent = "Completed";
  } catch (err) {
    showYtError(err instanceof Error ? err.message : "Failed to summarize YouTube.");
    ytStatusTextEl.textContent = "Ready";
  } finally {
    updateUrlIndicators(targetUrlInput.value.trim() || currentTabUrl);
  }
});

copyMdBtn.addEventListener("click", async () => {
  if (!latestAnalysis) return;
  await navigator.clipboard.writeText(toMarkdown(latestAnalysis));
  copyMdBtn.textContent = "Copied!";
  setTimeout(() => {
    copyMdBtn.textContent = "Copy Markdown";
  }, 1800);
});

downloadMdBtn.addEventListener("click", async () => {
  if (!latestAnalysis) return;
  const md = toMarkdown(latestAnalysis);
  const dataUrl = `data:text/markdown;charset=utf-8,${encodeURIComponent(md)}`;
  const slug = latestAnalysis.report.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  await chrome.runtime.sendMessage({
    type: "DOWNLOAD_FILE",
    url: dataUrl,
    filename: `${slug || "notestream"}-notes.md`,
  });
});

downloadAudioBtn.addEventListener("click", async () => {
  if (!latestAnalysis?.audioUrl) return;
  await chrome.runtime.sendMessage({
    type: "DOWNLOAD_FILE",
    url: latestAnalysis.audioUrl,
    filename: latestAnalysis.audioFilename || "meeting-recording.webm",
  });
});

syncAppBtn.addEventListener("click", async () => {
  if (!latestAnalysis) return;
  const serverUrl = serverUrlInput.value.trim() || "http://localhost:3002";

  try {
    const origin = new URL(serverUrl).origin;
    if (origin.startsWith("https://") && !origin.endsWith(".vercel.app")) {
      await chrome.permissions.request({ origins: [`${origin}/*`] });
    }
  } catch {
    // Continue even if optional host permission is skipped
  }

  const historyItem = {
    id: `${Date.now()}-ext`,
    createdAt: latestAnalysis.createdAt || new Date().toISOString(),
    sourceType: latestAnalysis.videoId ? "YouTube" : "Meeting",
    sourceLabel:
      latestAnalysis.meetingUrl || latestAnalysis.report.title || "Browser Tab",
    videoId: latestAnalysis.videoId,
    meetingUrl: latestAnalysis.meetingUrl,
    meetingPlatform: latestAnalysis.meetingPlatform,
    report: latestAnalysis.report,
    transcriptContext: latestAnalysis.transcriptContext || "",
    completedActionItems: (latestAnalysis.report.actionItems || []).map(
      () => false
    ),
  };

  const result = await chrome.runtime.sendMessage({
    type: "SYNC_TO_WEB_APP",
    serverUrl,
    historyItem,
  });
  if (!result?.ok) {
    showError(result?.error || "Could not open NoteStream Web App.");
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "RECORDING_TICK") {
    timerEl.textContent = formatSeconds(message.seconds || 0);
  } else if (message?.type === "OFFSCREEN_UPLOADING") {
    statusTextEl.textContent = "Transcribing & structuring notes...";
  } else if (message?.type === "OFFSCREEN_ANALYSIS_COMPLETE") {
    setRecordingUi(false, "Notes ready");
    renderAnalysis(message);
  } else if (message?.type === "OFFSCREEN_ERROR") {
    setRecordingUi(false, "Idle");
    showError(message.error || "Recording analysis failed.");
  }
});

chrome.tabs.onActivated.addListener(() => {
  void refreshActiveTab();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab?.active && (changeInfo.url || changeInfo.status === "complete")) {
    void refreshActiveTab();
  }
});

void init();
