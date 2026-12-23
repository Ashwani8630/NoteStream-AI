import {
  YoutubeTranscript,
  YoutubeTranscriptDisabledError,
  YoutubeTranscriptNotAvailableError,
  YoutubeTranscriptNotAvailableLanguageError,
  YoutubeTranscriptTooManyRequestError,
  YoutubeTranscriptVideoUnavailableError,
  type TranscriptResponse,
} from "youtube-transcript";
import { AnalyzeYouTubeRequestSchema } from "@/lib/schema";
import {
  ANALYSIS_SYSTEM_INSTRUCTION,
  GEMINI_MODEL,
  MEETING_NOTE_RESPONSE_SCHEMA,
  formatGeminiError,
  getGeminiClient,
  parseMeetingReport,
} from "@/lib/gemini";
import { createOptionsResponse, jsonWithCors } from "@/lib/cors";
import { extractYouTubeVideoId, formatSecondsToTimestamp } from "@/lib/youtube";

const MAX_TRANSCRIPT_CHARS = 45000;

/**
 * youtube-transcript returns offset/duration in milliseconds for srv3 XML
 * and in seconds for classic <text start="..."> XML. Detect unit safely.
 */
function detectOffsetsInMilliseconds(segments: TranscriptResponse[]): boolean {
  if (segments.length === 0) return false;

  const hasFractionalValues = segments.some(
    (seg) => !Number.isInteger(seg.offset) || !Number.isInteger(seg.duration)
  );
  if (hasFractionalValues) return false;

  const sampleDurations = segments
    .slice(0, 20)
    .map((seg) => seg.duration)
    .filter((d) => d > 0);
  const avgDuration =
    sampleDurations.length > 0
      ? sampleDurations.reduce((acc, d) => acc + d, 0) / sampleDurations.length
      : 0;

  return avgDuration >= 100;
}

function buildFormattedTranscript(segments: TranscriptResponse[]): {
  formatted: string;
  durationEstimate: string;
} {
  const isMs = detectOffsetsInMilliseconds(segments);
  const lines = segments.map((seg) => {
    const startSeconds = isMs ? seg.offset / 1000 : seg.offset;
    return `[${formatSecondsToTimestamp(startSeconds)}] ${seg.text.trim()}`;
  });

  const last = segments[segments.length - 1];
  const totalSeconds = last
    ? isMs
      ? (last.offset + last.duration) / 1000
      : last.offset + last.duration
    : 0;

  const joined = lines.join("\n");
  const truncated =
    joined.length > MAX_TRANSCRIPT_CHARS
      ? `${joined.slice(0, MAX_TRANSCRIPT_CHARS)}\n...[Transcript truncated for length]`
      : joined;

  return {
    formatted: truncated,
    durationEstimate:
      totalSeconds > 0 ? formatSecondsToTimestamp(totalSeconds) : "Unknown",
  };
}

export async function OPTIONS(request: Request) {
  return createOptionsResponse(request);
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsedBody = AnalyzeYouTubeRequestSchema.safeParse(body);

    if (!parsedBody.success) {
      return jsonWithCors(
        request,
        { error: parsedBody.error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeVideoId(parsedBody.data.url);
    if (!videoId) {
      return jsonWithCors(
        request,
        {
          error:
            "Invalid YouTube URL. Please enter a valid youtube.com/watch?v=... or youtu.be/... link.",
        },
        { status: 400 }
      );
    }

    let segments: TranscriptResponse[];
    try {
      segments = await YoutubeTranscript.fetchTranscript(videoId);
    } catch (transcriptError) {
      if (transcriptError instanceof YoutubeTranscriptDisabledError) {
        return jsonWithCors(
          request,
          {
            error:
              "Transcripts are disabled for this YouTube video. Try uploading the video/audio file directly instead.",
          },
          { status: 422 }
        );
      }
      if (transcriptError instanceof YoutubeTranscriptVideoUnavailableError) {
        return jsonWithCors(
          request,
          {
            error:
              "This YouTube video is unavailable, private, or could not be found.",
          },
          { status: 404 }
        );
      }
      if (
        transcriptError instanceof YoutubeTranscriptNotAvailableError ||
        transcriptError instanceof YoutubeTranscriptNotAvailableLanguageError
      ) {
        return jsonWithCors(
          request,
          {
            error:
              "No captions or transcript could be found for this YouTube video.",
          },
          { status: 422 }
        );
      }
      if (transcriptError instanceof YoutubeTranscriptTooManyRequestError) {
        return jsonWithCors(
          request,
          {
            error:
              "YouTube rate-limited transcript requests from this server. Please try again shortly or upload the media file.",
          },
          { status: 429 }
        );
      }
      return jsonWithCors(
        request,
        {
          error:
            "Unable to fetch the transcript for this YouTube video. The video may not have captions enabled.",
        },
        { status: 422 }
      );
    }

    if (!segments || segments.length === 0) {
      return jsonWithCors(
        request,
        {
          error:
            "This YouTube video returned an empty transcript. Try uploading the video/audio directly.",
        },
        { status: 422 }
      );
    }

    const { formatted, durationEstimate } = buildFormattedTranscript(segments);

    const ai = getGeminiClient();
    const prompt = `Analyze the following timestamped YouTube video transcript (Video ID: ${videoId}, Estimated Duration: ${durationEstimate}).
Produce structured, executive-ready notes with accurate chapter timestamps matching the transcript, plus structured transcriptEntries capturing the key spoken segments.

Transcript:
${formatted}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: ANALYSIS_SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: MEETING_NOTE_RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const report = parseMeetingReport(response.text);

    return jsonWithCors(request, {
      report,
      transcriptContext: formatted,
      videoId,
    });
  } catch (error) {
    const message = formatGeminiError(error, "Failed to analyze YouTube video.");
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
