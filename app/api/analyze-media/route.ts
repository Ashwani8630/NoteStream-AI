import {
  FileState,
  createPartFromBase64,
  createPartFromText,
  createPartFromUri,
  createUserContent,
  type Part,
} from "@google/genai";
import {
  ANALYSIS_SYSTEM_INSTRUCTION,
  GEMINI_MODEL,
  MEETING_NOTE_RESPONSE_SCHEMA,
  formatGeminiError,
  formatReportAsContext,
  getGeminiClient,
  parseMeetingReport,
} from "@/lib/gemini";
import { createOptionsResponse, jsonWithCors } from "@/lib/cors";
import { parseMeetingUrl } from "@/lib/meeting";

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const INLINE_THRESHOLD_BYTES = 10 * 1024 * 1024; // 10 MB
const FILE_POLL_INTERVAL_MS = 1500;
const FILE_POLL_MAX_ATTEMPTS = 40; // ~60s max

const EXTENSION_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  webm: "audio/webm",
  mp4: "video/mp4",
};

const ALLOWED_MIME_PREFIXES = [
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

function resolveMimeType(file: File): string | null {
  const baseMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = file.name.split(".").pop()?.trim().toLowerCase() ?? "";

  if (baseMime === "video/webm" && ext === "webm") {
    return "video/webm";
  }
  if (baseMime && ALLOWED_MIME_PREFIXES.includes(baseMime)) {
    if (baseMime === "audio/mp3") return "audio/mpeg";
    if (baseMime === "audio/m4a" || baseMime === "audio/x-m4a") return "audio/mp4";
    if (baseMime === "audio/wave" || baseMime === "audio/x-wav") return "audio/wav";
    return baseMime;
  }

  return EXTENSION_TO_MIME[ext] ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function OPTIONS(request: Request) {
  return createOptionsResponse(request);
}

export async function POST(request: Request) {
  let uploadedFileName: string | undefined;

  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");
    const sourceTypeEntry = formData.get("sourceType");
    const meetingUrlEntry = formData.get("meetingUrl");

    if (!(fileEntry instanceof File)) {
      return jsonWithCors(
        request,
        { error: "No media file was provided." },
        { status: 400 }
      );
    }

    if (fileEntry.size === 0) {
      return jsonWithCors(
        request,
        { error: "The uploaded file is empty." },
        { status: 400 }
      );
    }

    if (fileEntry.size > MAX_FILE_SIZE_BYTES) {
      return jsonWithCors(
        request,
        { error: "File exceeds the 25MB size limit." },
        { status: 413 }
      );
    }

    const mimeType = resolveMimeType(fileEntry);
    if (!mimeType) {
      return jsonWithCors(
        request,
        {
          error:
            "Unsupported media format. Supported formats: .mp3, .wav, .m4a, .webm, .mp4.",
        },
        { status: 400 }
      );
    }

    const parsedMeeting =
      typeof meetingUrlEntry === "string" && meetingUrlEntry.trim()
        ? parseMeetingUrl(meetingUrlEntry)
        : null;

    const ai = getGeminiClient();
    const arrayBuffer = await fileEntry.arrayBuffer();
    let mediaPart: Part;

    if (fileEntry.size < INLINE_THRESHOLD_BYTES) {
      const base64Data = Buffer.from(arrayBuffer).toString("base64");
      mediaPart = createPartFromBase64(base64Data, mimeType);
    } else {
      const blob = new Blob([arrayBuffer], { type: mimeType });
      const uploaded = await ai.files.upload({
        file: blob,
        config: {
          mimeType,
          displayName: fileEntry.name || "notestream-media",
        },
      });

      if (!uploaded.name) {
        throw new Error("Gemini File API upload did not return a file identifier.");
      }

      uploadedFileName = uploaded.name;
      let currentFile = uploaded;
      let attempts = 0;

      while (
        currentFile.state === FileState.PROCESSING &&
        attempts < FILE_POLL_MAX_ATTEMPTS
      ) {
        await sleep(FILE_POLL_INTERVAL_MS);
        currentFile = await ai.files.get({ name: uploadedFileName });
        attempts += 1;
      }

      if (currentFile.state === FileState.FAILED) {
        throw new Error(
          currentFile.error?.message || "Gemini failed to process the uploaded media."
        );
      }

      if (currentFile.state === FileState.PROCESSING) {
        throw new Error("Timed out while waiting for Gemini to process the media file.");
      }

      if (!currentFile.uri) {
        throw new Error("Processed Gemini file is missing a URI.");
      }

      mediaPart = createPartFromUri(
        currentFile.uri,
        currentFile.mimeType ?? mimeType
      );
    }

    const isLiveMeeting = sourceTypeEntry === "Meeting";
    const meetingContextLine = parsedMeeting
      ? `Meeting platform: ${parsedMeeting.platform} (${parsedMeeting.normalizedUrl}).`
      : "";

    const prompt = isLiveMeeting
      ? `Analyze this recorded meeting audio (${fileEntry.name || "meeting-recording.webm"}). ${meetingContextLine} Extract a clear title, executive summary, key takeaways, chronological chapters with timestamps, concrete action items (with owner, priority, deadline), decisions made, open questions, AND a full chronological voice-by-voice transcript in transcriptEntries capturing every speaker.`
      : `Analyze this uploaded media file (${fileEntry.name}). ${meetingContextLine} Extract a clear title, classify its contentType, estimate duration, write an executive summary, list key takeaways, break down chronological chapters with timestamps, identify action items, decisions, open questions, AND provide a chronological voice-by-voice transcript in transcriptEntries.`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [createUserContent([mediaPart, createPartFromText(prompt)])],
      config: {
        systemInstruction: ANALYSIS_SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: MEETING_NOTE_RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const report = parseMeetingReport(response.text);
    const transcriptContext = formatReportAsContext(report);

    return jsonWithCors(request, {
      report,
      transcriptContext,
      meetingUrl: parsedMeeting?.normalizedUrl,
      meetingPlatform: parsedMeeting?.platform,
    });
  } catch (error) {
    const message = formatGeminiError(error, "Failed to analyze media file.");
    return jsonWithCors(request, { error: message }, { status: 500 });
  } finally {
    if (uploadedFileName) {
      try {
        const ai = getGeminiClient();
        await ai.files.delete({ name: uploadedFileName });
      } catch {
        // Ignore cleanup errors so primary response or error is preserved
      }
    }
  }
}
