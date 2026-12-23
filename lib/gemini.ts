import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { MeetingNoteReportSchema, type MeetingNoteReport } from "@/lib/schema";

export const GEMINI_MODEL = "gemini-3.5-flash-lite";

function readApiKeyFromEnvFiles(): string | undefined {
  if (process.env.NODE_ENV === "production") {
    return undefined;
  }

  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(/*turbopackIgnore: true*/ process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;

    try {
      const content = fs.readFileSync(filePath, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIndex = line.indexOf("=");
        if (eqIndex === -1) continue;
        const key = line.slice(0, eqIndex).trim();
        if (key !== "GEMINI_API_KEY") continue;
        let value = line.slice(eqIndex + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1).trim();
        }
        if (value && value !== "your_api_key_here") {
          return value;
        }
      }
    } catch {
      // Ignore file read errors and continue checking fallback sources
    }
  }
  return undefined;
}

/**
 * Returns a configured GoogleGenAI client or throws a descriptive configuration error.
 */
export function getGeminiClient(): GoogleGenAI {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  const apiKey =
    envKey && envKey !== "your_api_key_here"
      ? envKey
      : readApiKeyFromEnvFiles();

  if (!apiKey || apiKey === "your_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your API key to .env.local and restart the server."
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Gemini structured JSON schema matching MeetingNoteReportSchema.
 */
export const MEETING_NOTE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: "Concise, executive-ready title for the video or meeting.",
    },
    contentType: {
      type: Type.STRING,
      enum: ["Meeting", "Lecture", "Tutorial", "Podcast", "General Video"],
      description: "Classification of the analyzed media.",
    },
    durationEstimate: {
      type: Type.STRING,
      description:
        "Estimated duration in MM:SS or HH:MM:SS format, or 'Unknown' if indeterminable.",
    },
    executiveSummary: {
      type: Type.STRING,
      description:
        "3-4 sentence high-level executive summary capturing context, key outcomes, and purpose.",
    },
    keyTakeaways: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "5-8 crisp, substantive bullet-point takeaways.",
    },
    chapters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timestamp: {
            type: Type.STRING,
            description: "Timestamp in MM:SS or HH:MM:SS format.",
          },
          title: {
            type: Type.STRING,
            description: "Short chapter or topic heading.",
          },
          summary: {
            type: Type.STRING,
            description: "Concise summary of what occurred in this segment.",
          },
        },
        required: ["timestamp", "title", "summary"],
      },
      description: "Chronological breakdown of major sections with timestamps.",
    },
    actionItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          task: {
            type: Type.STRING,
            description: "Concrete follow-up task or deliverable.",
          },
          owner: {
            type: Type.STRING,
            description: "Person or team responsible, or 'Unassigned' if not stated.",
          },
          priority: {
            type: Type.STRING,
            enum: ["High", "Medium", "Low"],
            description: "Urgency and impact level.",
          },
          deadline: {
            type: Type.STRING,
            description: "Stated due date or timeframe, or 'TBD' if not mentioned.",
          },
        },
        required: ["task", "owner", "priority", "deadline"],
      },
      description: "Actionable tasks identified during the recording or video.",
    },
    decisions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Explicit agreements, approvals, or conclusions reached.",
    },
    openQuestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Unresolved questions, risks, or topics requiring future follow-up.",
    },
    transcriptEntries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timestamp: {
            type: Type.STRING,
            description: "Timestamp in MM:SS or HH:MM:SS format.",
          },
          speaker: {
            type: Type.STRING,
            description:
              "Speaker label or name if identifiable (e.g. 'Speaker 1', 'Speaker 2', or 'Alex').",
          },
          text: {
            type: Type.STRING,
            description: "Spoken words / utterance for this segment.",
          },
        },
        required: ["timestamp", "speaker", "text"],
      },
      description:
        "Full chronological transcript capturing every voice and spoken utterance in text form.",
    },
  },
  required: [
    "title",
    "contentType",
    "durationEstimate",
    "executiveSummary",
    "keyTakeaways",
    "chapters",
    "actionItems",
    "decisions",
    "openQuestions",
    "transcriptEntries",
  ],
};

export const ANALYSIS_SYSTEM_INSTRUCTION = `You are NoteStream AI, an executive meeting analyst and video intelligence assistant.
Analyze the provided media or timestamped transcript carefully and produce structured, accurate, executive-ready notes AND a complete chronological voice transcript.

Rules:
- Ground every summary, timestamp, decision, action item, and transcript line strictly in the provided content. Do not invent facts or participants.
- Produce 5 to 8 crisp key takeaways when the content has sufficient substance.
- Provide chronological chapters with accurate MM:SS (or HH:MM:SS) timestamps.
- For action items: extract concrete tasks. If owner or deadline is not explicitly mentioned, use "Unassigned" and "TBD".
- If there are no explicit decisions or open questions (for instance, in a tutorial), return an empty array [] rather than fabricating items.
- For transcriptEntries: transcribe every voice chronologically with timestamps and speaker attribution (use real names if spoken, otherwise consistent labels like "Speaker 1", "Speaker 2"). For very long videos, group coherent utterances cleanly without omitting key statements.`;

/**
 * Parses and validates raw Gemini JSON output against MeetingNoteReportSchema.
 */
export function parseMeetingReport(rawText: string | undefined): MeetingNoteReport {
  if (!rawText) {
    throw new Error("The AI model returned an empty response.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("The AI model returned malformed JSON.");
  }

  const validated = MeetingNoteReportSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error(
      `AI response failed schema validation: ${validated.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`
    );
  }

  return validated.data;
}

/**
 * Builds a clean textual context from a MeetingNoteReport for follow-up chat grounding.
 */
export function formatReportAsContext(report: MeetingNoteReport): string {
  const sections: string[] = [
    `Title: ${report.title}`,
    `Type: ${report.contentType} | Estimated Duration: ${report.durationEstimate}`,
    `Executive Summary:\n${report.executiveSummary}`,
    `Key Takeaways:\n${report.keyTakeaways.map((item) => `- ${item}`).join("\n")}`,
  ];

  if (report.chapters.length > 0) {
    sections.push(
      `Chapters:\n${report.chapters
        .map((ch) => `[${ch.timestamp}] ${ch.title}: ${ch.summary}`)
        .join("\n")}`
    );
  }

  if (report.actionItems.length > 0) {
    sections.push(
      `Action Items:\n${report.actionItems
        .map(
          (item) =>
            `- [${item.priority}] ${item.task} (Owner: ${item.owner}, Deadline: ${item.deadline})`
        )
        .join("\n")}`
    );
  }

  if (report.decisions.length > 0) {
    sections.push(
      `Decisions:\n${report.decisions.map((d) => `- ${d}`).join("\n")}`
    );
  }

  if (report.openQuestions.length > 0) {
    sections.push(
      `Open Questions:\n${report.openQuestions.map((q) => `- ${q}`).join("\n")}`
    );
  }

  if (report.transcriptEntries.length > 0) {
    sections.push(
      `Full Voice Transcript:\n${report.transcriptEntries
        .map((entry) => `[${entry.timestamp}] ${entry.speaker}: ${entry.text}`)
        .join("\n")}`
    );
  }

  return sections.join("\n\n");
}

/**
 * Extracts a clean, user-readable message from Gemini SDK errors (which may wrap JSON).
 */
export function formatGeminiError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string };
        message?: string;
      };
      const nestedMsg = parsed.error?.message || parsed.message;
      if (nestedMsg) return nestedMsg;
    } catch {
      // Fall through to raw message
    }
  }
  return raw || fallback;
}
