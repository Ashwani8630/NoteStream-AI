export type MeetingPlatform =
  | "Google Meet"
  | "Zoom"
  | "Microsoft Teams"
  | "Webex"
  | "Web Call";

/**
 * Validates and normalizes an http/https meeting link.
 * Returns null if the input is not a valid URL.
 */
export function parseMeetingUrl(rawUrl: string): {
  normalizedUrl: string;
  platform: MeetingPlatform;
} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  let platform: MeetingPlatform = "Web Call";

  if (host.includes("meet.google.com")) {
    platform = "Google Meet";
  } else if (host.includes("zoom.us") || host.includes("zoom.com")) {
    platform = "Zoom";
  } else if (
    host.includes("teams.microsoft.com") ||
    host.includes("teams.live.com")
  ) {
    platform = "Microsoft Teams";
  } else if (host.includes("webex.com")) {
    platform = "Webex";
  }

  return {
    normalizedUrl: parsed.toString(),
    platform,
  };
}
