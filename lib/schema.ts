import { z } from "zod";

export const ContentTypeEnum = z.enum([
  "Meeting",
  "Lecture",
  "Tutorial",
  "Podcast",
  "General Video",
]);

export const PriorityEnum = z.enum(["High", "Medium", "Low"]);

export const ChapterSchema = z.object({
  timestamp: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
});

export const ActionItemSchema = z.object({
  task: z.string().min(1),
  owner: z.string().min(1),
  priority: PriorityEnum,
  deadline: z.string().min(1),
});

export const TranscriptEntrySchema = z.object({
  timestamp: z.string().min(1),
  speaker: z.string().min(1),
  text: z.string().min(1),
});

export const MeetingNoteReportSchema = z.object({
  title: z.string().min(1),
  contentType: ContentTypeEnum,
  durationEstimate: z.string().min(1),
  executiveSummary: z.string().min(1),
  keyTakeaways: z.array(z.string().min(1)).min(1),
  chapters: z.array(ChapterSchema),
  actionItems: z.array(ActionItemSchema),
  decisions: z.array(z.string().min(1)),
  openQuestions: z.array(z.string().min(1)),
  transcriptEntries: z.array(TranscriptEntrySchema).default([]),
});

export const ChatRoleEnum = z.enum(["user", "assistant"]);

export const ChatMessageSchema = z.object({
  id: z.string().min(1),
  role: ChatRoleEnum,
  content: z.string().min(1),
});

export const AnalyzeYouTubeRequestSchema = z.object({
  url: z.string().trim().min(1, "Please enter a YouTube URL."),
});

export const ChatRequestSchema = z.object({
  report: MeetingNoteReportSchema,
  transcriptContext: z.string(),
  messages: z.array(ChatMessageSchema).min(1),
});

export type ContentType = z.infer<typeof ContentTypeEnum>;
export type Priority = z.infer<typeof PriorityEnum>;
export type Chapter = z.infer<typeof ChapterSchema>;
export type ActionItem = z.infer<typeof ActionItemSchema>;
export type TranscriptEntry = z.infer<typeof TranscriptEntrySchema>;
export type MeetingNoteReport = z.infer<typeof MeetingNoteReportSchema>;
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export type SourceCategory = "YouTube" | "Meeting" | "Upload";

export interface HistoryItem {
  id: string;
  createdAt: string;
  sourceType: SourceCategory;
  sourceLabel: string;
  videoId?: string;
  meetingUrl?: string;
  meetingPlatform?: string;
  hasAudio?: boolean;
  audioFilename?: string;
  report: MeetingNoteReport;
  transcriptContext: string;
  completedActionItems: boolean[];
}

export interface AnalysisApiResponse {
  report: MeetingNoteReport;
  transcriptContext: string;
  videoId?: string;
  meetingUrl?: string;
  meetingPlatform?: string;
}
