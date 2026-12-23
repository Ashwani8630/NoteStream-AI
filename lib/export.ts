import type { MeetingNoteReport } from "@/lib/schema";

/**
 * Sanitizes a report title into a safe lowercase filename slug.
 */
export function sanitizeFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  return slug || "notestream-summary";
}

/**
 * Converts a MeetingNoteReport into clean Markdown (.md).
 */
export function toMarkdown(
  report: MeetingNoteReport,
  completedActionItems: boolean[] = [],
  meetingUrl?: string
): string {
  const lines: string[] = [
    `# ${report.title}`,
    "",
    `**Type:** ${report.contentType} | **Estimated Duration:** ${report.durationEstimate}`,
  ];

  if (meetingUrl) {
    lines.push(`**Meeting Link:** ${meetingUrl}`);
  }

  lines.push(
    "",
    "## Executive Summary",
    report.executiveSummary,
    "",
    "## Key Takeaways",
    ...report.keyTakeaways.map((point) => `- ${point}`),
    ""
  );

  if (report.actionItems.length > 0) {
    lines.push("## Action Items");
    report.actionItems.forEach((item, index) => {
      const checked = completedActionItems[index] ? "x" : " ";
      lines.push(
        `- [${checked}] **${item.task}** — *Owner:* ${item.owner} | *Priority:* ${item.priority} | *Deadline:* ${item.deadline}`
      );
    });
    lines.push("");
  }

  if (report.decisions.length > 0) {
    lines.push("## Key Decisions");
    report.decisions.forEach((decision) => {
      lines.push(`- ${decision}`);
    });
    lines.push("");
  }

  if (report.chapters.length > 0) {
    lines.push("## Timestamped Chapters");
    report.chapters.forEach((chapter) => {
      lines.push(`- **[${chapter.timestamp}] ${chapter.title}**: ${chapter.summary}`);
    });
    lines.push("");
  }

  if (report.openQuestions.length > 0) {
    lines.push("## Open Questions");
    report.openQuestions.forEach((question) => {
      lines.push(`- ${question}`);
    });
    lines.push("");
  }

  if (report.transcriptEntries.length > 0) {
    lines.push("## Full Voice Transcript");
    report.transcriptEntries.forEach((entry) => {
      lines.push(`- **[${entry.timestamp}] ${entry.speaker}:** ${entry.text}`);
    });
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

/**
 * Formats a MeetingNoteReport into plain-text transcript lines.
 */
export function toTranscriptText(report: MeetingNoteReport): string {
  if (report.transcriptEntries.length === 0) {
    return `${report.title}\n\nNo detailed voice transcript available.`;
  }
  const lines = [
    report.title,
    "=".repeat(Math.min(report.title.length, 60)),
    "",
    ...report.transcriptEntries.map(
      (entry) => `[${entry.timestamp}] ${entry.speaker}: ${entry.text}`
    ),
  ];
  return lines.join("\n") + "\n";
}

/**
 * Formats a MeetingNoteReport for clean pasting into Notion or Slack.
 */
export function toNotionSlackText(
  report: MeetingNoteReport,
  completedActionItems: boolean[] = [],
  meetingUrl?: string
): string {
  return toMarkdown(report, completedActionItems, meetingUrl);
}

/**
 * Converts a MeetingNoteReport into formatted JSON.
 */
export function toJson(report: MeetingNoteReport): string {
  return JSON.stringify(report, null, 2);
}

/**
 * Triggers a browser download for text-based exports.
 */
export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
