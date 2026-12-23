// Runs on local NoteStream AI pages to bridge extension actions & auto-filled URLs.
window.postMessage({ type: "NOTESTREAM_EXTENSION_READY" }, "*");

(async () => {
  try {
    const { lastSelectedPage } = await chrome.storage.local.get(
      "lastSelectedPage"
    );
    if (lastSelectedPage?.url) {
      window.postMessage(
        {
          type: "NOTESTREAM_PREFILL_URL",
          url: lastSelectedPage.url,
          title: lastSelectedPage.title || "",
        },
        "*"
      );
    }
  } catch {
    // Ignore storage read errors
  }
})();

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "EXTENSION_PREFILL_URL" && message.url) {
    window.postMessage(
      {
        type: "NOTESTREAM_PREFILL_URL",
        url: message.url,
        title: message.title || "",
      },
      "*"
    );
  }
});

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data?.type) return;

  if (event.data.type === "NOTESTREAM_PING_EXTENSION") {
    window.postMessage({ type: "NOTESTREAM_EXTENSION_READY" }, "*");
    return;
  }

  if (event.data.type === "NOTESTREAM_JOIN_AND_RECORD") {
    (async () => {
      try {
        const result = await chrome.runtime.sendMessage({
          type: "JOIN_AND_RECORD_MEETING",
          meetingUrl: event.data.meetingUrl,
          serverUrl: event.data.serverUrl,
          includeMic: Boolean(event.data.includeMic),
        });

        window.postMessage(
          {
            type: result?.ok
              ? "NOTESTREAM_EXTENSION_STARTED"
              : "NOTESTREAM_EXTENSION_FALLBACK",
            error: result?.error,
          },
          "*"
        );
      } catch (err) {
        window.postMessage(
          {
            type: "NOTESTREAM_EXTENSION_FALLBACK",
            error:
              err instanceof Error
                ? err.message
                : "Extension capture unavailable.",
          },
          "*"
        );
      }
    })();
  }
});
