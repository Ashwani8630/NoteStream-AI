const OFFSCREEN_PATH = "offscreen/offscreen.html";

function isRestrictedBrowserUrl(url) {
  if (!url) return true;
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

function isExternalWebUrl(url) {
  if (!url || isRestrictedBrowserUrl(url)) return false;
  try {
    const parsed = new URL(url);
    const isLocalApp =
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      (parsed.port === "3000" || parsed.port === "3002" || parsed.port === "3001");
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") && !isLocalApp
    );
  } catch {
    return false;
  }
}

async function broadcastPrefillToWebApp(url, title) {
  if (!isExternalWebUrl(url)) return;
  try {
    await chrome.storage.local.set({
      lastSelectedPage: { url, title: title || "", updatedAt: Date.now() },
    });
    const localTabs = await chrome.tabs.query({
      url: ["http://localhost/*", "http://127.0.0.1/*"],
    });
    for (const localTab of localTabs) {
      if (!localTab.id) continue;
      try {
        await chrome.tabs.sendMessage(localTab.id, {
          type: "EXTENSION_PREFILL_URL",
          url,
          title: title || "",
        });
      } catch {
        // Ignore tabs without the bridge script ready
      }
    }
  } catch {
    // Non-fatal
  }
}

async function configureSidePanel() {
  try {
    // Keep action.onClicked active so clicking the extension icon grants activeTab on that page
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  } catch (err) {
    console.error("Failed to configure side panel behavior:", err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void configureSidePanel();
});

chrome.runtime.onStartup.addListener(() => {
  void configureSidePanel();
});

chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ windowId: tab.windowId });
  await broadcastPrefillToWebApp(tab.url || "", tab.title || "");
});

async function ensureOffscreenDocument() {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });

  if (existingContexts.length > 0) {
    return;
  }

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ["USER_MEDIA"],
    justification:
      "Record meeting tab audio and optional microphone audio for NoteStream AI transcription and notes.",
  });
}

async function setRecordingBadge(active) {
  if (active) {
    await chrome.action.setBadgeText({ text: "REC" });
    await chrome.action.setBadgeBackgroundColor({ color: "#DC2626" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }
}

async function startCaptureForTab(tab, serverUrl, includeMic, targetUrl) {
  const { recordingState = "idle" } = await chrome.storage.session.get(
    "recordingState"
  );

  if (recordingState === "starting" || recordingState === "stopping") {
    return { ok: false, error: "Capture transition already in progress." };
  }

  if (recordingState === "recording") {
    return { ok: false, error: "A meeting recording is already in progress." };
  }

  if (!tab?.id) {
    return { ok: false, error: "No browser tab found to capture." };
  }

  if (isRestrictedBrowserUrl(tab.url)) {
    return {
      ok: false,
      error:
        "Browser system pages (like chrome://extensions) cannot be recorded. Switch to a meeting or web tab (Google Meet, Zoom, Teams, or YouTube) and try again.",
    };
  }

  await chrome.storage.session.set({ recordingState: "starting" });

  try {
    let streamId;
    let captureSource = "tab";

    try {
      streamId = await chrome.tabCapture.getMediaStreamId({
        targetTabId: tab.id,
      });
    } catch (tabCaptureErr) {
      const msg =
        tabCaptureErr instanceof Error ? tabCaptureErr.message : String(tabCaptureErr);
      // Fallback to desktopCapture chooser when side panel was opened on another tab
      if (msg.includes("not been invoked") || msg.includes("activeTab")) {
        streamId = await new Promise((resolve, reject) => {
          chrome.desktopCapture.chooseDesktopMedia(
            ["tab", "window", "audio"],
            tab,
            (chosenStreamId) => {
              if (!chosenStreamId) {
                reject(
                  new Error(
                    "Capture cancelled. Alternatively, click the NoteStream AI extension icon directly on your meeting tab to record without a prompt."
                  )
                );
                return;
              }
              resolve(chosenStreamId);
            }
          );
        });
        captureSource = "desktop";
      } else {
        throw tabCaptureErr;
      }
    }

    await ensureOffscreenDocument();

    const effectiveUrl = targetUrl || tab.url || "";
    const response = await chrome.runtime.sendMessage({
      type: "OFFSCREEN_START_RECORDING",
      streamId,
      captureSource,
      tabUrl: effectiveUrl,
      tabTitle: tab.title || "Meeting Tab",
      serverUrl,
      includeMic: Boolean(includeMic),
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Offscreen recorder failed to start.");
    }

    await chrome.storage.session.set({
      recordingState: "recording",
      recordingMeta: {
        tabTitle: tab.title || "Meeting Tab",
        tabUrl: effectiveUrl,
        startedAt: Date.now(),
      },
    });
    await setRecordingBadge(true);
    return { ok: true };
  } catch (err) {
    await chrome.storage.session.set({ recordingState: "idle" });
    await setRecordingBadge(false);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to start tab capture.",
    };
  }
}

async function handleStartCapture(message) {
  const [activeTab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  return startCaptureForTab(
    activeTab,
    message.serverUrl,
    message.includeMic,
    message.targetUrl
  );
}

async function handleJoinAndRecordMeeting(message) {
  if (!message.meetingUrl) {
    return { ok: false, error: "Missing meeting URL." };
  }

  const createdTab = await chrome.tabs.create({
    url: message.meetingUrl,
    active: true,
  });

  await new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 6000);

    const listener = (tabId, changeInfo) => {
      if (tabId === createdTab.id && changeInfo.status === "complete") {
        clearTimeout(timeoutId);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });

  const [freshTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const targetTab = freshTab?.id === createdTab.id ? freshTab : createdTab;

  try {
    await chrome.sidePanel.open({ windowId: targetTab.windowId });
  } catch {
    // sidePanel.open may require a direct extension click gesture; capture continues
  }

  return startCaptureForTab(targetTab, message.serverUrl, message.includeMic);
}

async function handleStopCapture() {
  const { recordingState = "idle" } = await chrome.storage.session.get(
    "recordingState"
  );

  if (recordingState !== "recording") {
    return { ok: false, error: "No active recording to stop." };
  }

  await chrome.storage.session.set({ recordingState: "stopping" });
  try {
    await chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP_RECORDING" });
    return { ok: true };
  } catch (err) {
    await chrome.storage.session.set({ recordingState: "idle" });
    await setRecordingBadge(false);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to stop recording.",
    };
  }
}

async function handleOpenWebApp(serverUrl) {
  const cleanUrl = (serverUrl || "http://localhost:3002").replace(/\/+$/, "");
  const tabs = await chrome.tabs.query({ url: `${cleanUrl}/*` });
  if (tabs[0]?.id) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
    return { ok: true };
  }
  await chrome.tabs.create({ url: cleanUrl, active: true });
  return { ok: true };
}

async function handleSyncToWebApp(message) {
  const serverUrl = (message.serverUrl || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const item = message.historyItem;
  if (!item) {
    return { ok: false, error: "No analysis item to sync." };
  }

  const tabs = await chrome.tabs.query({ url: `${serverUrl}/*` });
  let targetTab = tabs[0];

  if (!targetTab) {
    targetTab = await chrome.tabs.create({ url: serverUrl });
    await new Promise((resolve) => {
      const listener = (tabId, changeInfo) => {
        if (tabId === targetTab.id && changeInfo.status === "complete") {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
    });
  } else {
    await chrome.tabs.update(targetTab.id, { active: true });
    await chrome.windows.update(targetTab.windowId, { focused: true });
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: targetTab.id },
      func: (newItem) => {
        const key = "notestream_ai_history_v1";
        let existing = [];
        try {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) existing = parsed;
          }
        } catch {
          existing = [];
        }
        const next = [
          newItem,
          ...existing.filter((entry) => entry && entry.id !== newItem.id),
        ].slice(0, 20);
        window.localStorage.setItem(key, JSON.stringify(next));
      },
      args: [item],
    });

    await chrome.tabs.reload(targetTab.id);
  } catch {
    // Tab is still opened/focused even if host scripting permission is not granted
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type) return false;

  if (message.type === "START_TAB_CAPTURE") {
    (async () => {
      const result = await handleStartCapture(message);
      sendResponse(result);
    })();
    return true;
  }

  if (message.type === "JOIN_AND_RECORD_MEETING") {
    (async () => {
      const result = await handleJoinAndRecordMeeting(message);
      sendResponse(result);
    })();
    return true;
  }

  if (message.type === "STOP_TAB_CAPTURE") {
    (async () => {
      const result = await handleStopCapture();
      sendResponse(result);
    })();
    return true;
  }

  if (message.type === "GET_CAPTURE_STATUS") {
    (async () => {
      const data = await chrome.storage.session.get([
        "recordingState",
        "recordingMeta",
      ]);
      sendResponse({
        recordingState: data.recordingState || "idle",
        recordingMeta: data.recordingMeta || null,
      });
    })();
    return true;
  }

  if (message.type === "OFFSCREEN_ANALYSIS_COMPLETE") {
    (async () => {
      await chrome.storage.session.set({ recordingState: "idle" });
      await setRecordingBadge(false);
      await chrome.storage.local.set({
        latestAnalysis: {
          report: message.report,
          transcriptContext: message.transcriptContext,
          meetingUrl: message.meetingUrl,
          meetingPlatform: message.meetingPlatform,
          audioUrl: message.audioUrl || null,
          audioFilename: message.audioFilename || "meeting-recording.webm",
          createdAt: new Date().toISOString(),
        },
      });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "OFFSCREEN_ERROR") {
    (async () => {
      await chrome.storage.session.set({ recordingState: "idle" });
      await setRecordingBadge(false);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "DOWNLOAD_FILE") {
    (async () => {
      try {
        await chrome.downloads.download({
          url: message.url,
          filename: message.filename,
          saveAs: false,
        });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Download failed.",
        });
      }
    })();
    return true;
  }

  if (message.type === "OPEN_WEB_APP") {
    (async () => {
      try {
        const result = await handleOpenWebApp(message.serverUrl);
        sendResponse(result);
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Failed to open web app.",
        });
      }
    })();
    return true;
  }

  if (message.type === "SYNC_TO_WEB_APP") {
    (async () => {
      try {
        const result = await handleSyncToWebApp(message);
        sendResponse(result);
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Failed to sync to web app.",
        });
      }
    })();
    return true;
  }

  return false;
});
