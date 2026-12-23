let mediaRecorder = null;
let activeStreams = [];
let audioContext = null;
let recordedChunks = [];
let timerId = null;
let elapsedSeconds = 0;
let currentConfig = null;
let lastAudioObjectUrl = null;

function stopTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}

function cleanupStreams() {
  for (const stream of activeStreams) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
  activeStreams = [];

  if (audioContext) {
    void audioContext.close().catch(() => {});
    audioContext = null;
  }
}

async function startRecording(msg) {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    throw new Error("Recorder is already active.");
  }

  const isDesktopSource = msg.captureSource === "desktop";
  const tabStream = await navigator.mediaDevices.getUserMedia(
    isDesktopSource
      ? {
          audio: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: msg.streamId,
            },
          },
          video: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: msg.streamId,
            },
          },
        }
      : {
          audio: {
            mandatory: {
              chromeMediaSource: "tab",
              chromeMediaSourceId: msg.streamId,
            },
          },
          video: false,
        }
  );

  // Stop any desktop video tracks immediately so only audio is recorded
  for (const videoTrack of tabStream.getVideoTracks()) {
    videoTrack.stop();
  }

  const audioTracks = tabStream.getAudioTracks();
  if (audioTracks.length === 0) {
    for (const track of tabStream.getTracks()) track.stop();
    throw new Error(
      'No audio was shared from the selected tab. Make sure "Also share tab audio" is enabled.'
    );
  }

  activeStreams = [tabStream];
  const ctx = new AudioContext();
  audioContext = ctx;

  const tabSource = ctx.createMediaStreamSource(new MediaStream(audioTracks));
  if (!isDesktopSource) {
    // tabCapture mutes the tab unless routed back to destination; desktopCapture stays audible natively
    tabSource.connect(ctx.destination);
  }

  const recordingDest = ctx.createMediaStreamDestination();
  tabSource.connect(recordingDest);

  if (msg.includeMic) {
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      activeStreams.push(micStream);
      const micSource = ctx.createMediaStreamSource(micStream);
      micSource.connect(recordingDest);
    } catch {
      // Continue recording tab audio if mic permission is not granted
    }
  }

  const preferredMimes = ["audio/webm;codecs=opus", "audio/webm"];
  const mimeType =
    preferredMimes.find((type) => MediaRecorder.isTypeSupported(type)) || "";

  recordedChunks = [];
  elapsedSeconds = 0;
  currentConfig = {
    serverUrl: (msg.serverUrl || "http://localhost:3000").replace(/\/+$/, ""),
    tabUrl: msg.tabUrl || "",
    tabTitle: msg.tabTitle || "meeting-recording",
  };

  mediaRecorder = mimeType
    ? new MediaRecorder(recordingDest.stream, { mimeType })
    : new MediaRecorder(recordingDest.stream);

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };

  mediaRecorder.onstop = async () => {
    stopTimer();
    cleanupStreams();

    try {
      const resolvedMime = mediaRecorder?.mimeType || "audio/webm";
      const blob = new Blob(recordedChunks, { type: resolvedMime });
      recordedChunks = [];
      mediaRecorder = null;

      if (blob.size === 0) {
        throw new Error("No audio was captured from the tab.");
      }

      if (lastAudioObjectUrl) {
        URL.revokeObjectURL(lastAudioObjectUrl);
      }
      lastAudioObjectUrl = URL.createObjectURL(blob);

      const safeStamp = new Date().toISOString().slice(0, 16).replace("T", "_");
      const filename = `notestream-meeting-${safeStamp}.webm`;

      void chrome.runtime.sendMessage({
        type: "OFFSCREEN_UPLOADING",
      });

      const formData = new FormData();
      formData.append("file", new File([blob], filename, { type: resolvedMime }));
      formData.append("sourceType", "Meeting");
      if (currentConfig?.tabUrl) {
        formData.append("meetingUrl", currentConfig.tabUrl);
      }

      const response = await fetch(
        `${currentConfig.serverUrl}/api/analyze-media`,
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();
      if (!response.ok || !data.report) {
        throw new Error(data.error || "Failed to analyze meeting audio.");
      }

      await chrome.runtime.sendMessage({
        type: "OFFSCREEN_ANALYSIS_COMPLETE",
        report: data.report,
        transcriptContext: data.transcriptContext || "",
        meetingUrl: data.meetingUrl || currentConfig.tabUrl,
        meetingPlatform: data.meetingPlatform || "Web Call",
        audioUrl: lastAudioObjectUrl,
        audioFilename: filename,
      });
    } catch (err) {
      await chrome.runtime.sendMessage({
        type: "OFFSCREEN_ERROR",
        error: err instanceof Error ? err.message : "Failed to process recording.",
      });
    }
  };

  mediaRecorder.start(1000);
  timerId = setInterval(() => {
    elapsedSeconds += 1;
    void chrome.runtime.sendMessage({
      type: "RECORDING_TICK",
      seconds: elapsedSeconds,
    });
  }, 1000);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type) return false;

  if (message.type === "OFFSCREEN_START_RECORDING") {
    (async () => {
      try {
        await startRecording(message);
        sendResponse({ ok: true });
      } catch (err) {
        cleanupStreams();
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Failed to start capture.",
        });
      }
    })();
    return true;
  }

  if (message.type === "OFFSCREEN_STOP_RECORDING") {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
