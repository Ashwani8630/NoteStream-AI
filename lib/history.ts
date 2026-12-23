import type { HistoryItem } from "@/lib/schema";

const STORAGE_KEY = "notestream_ai_history_v1";
const MAX_HISTORY_ITEMS = 20;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function writeHistory(items: HistoryItem[]): HistoryItem[] {
  const capped = items.slice(0, MAX_HISTORY_ITEMS);
  if (isBrowser()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Ignore quota or storage-restricted browser errors
    }
  }
  return capped;
}

/**
 * Safely reads saved NoteStream AI history items from localStorage.
 */
export function getHistory(): HistoryItem[] {
  if (!isBrowser()) return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is HistoryItem =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as HistoryItem).id === "string" &&
        typeof (entry as HistoryItem).report?.title === "string"
    );
  } catch {
    return [];
  }
}

/**
 * Saves or updates a history item at the top of the list, capped at 20 items.
 */
export function saveToHistory(item: HistoryItem): HistoryItem[] {
  const existing = getHistory().filter((entry) => entry.id !== item.id);
  return writeHistory([item, ...existing]);
}

/**
 * Updates the completed action-item checkbox state for a stored history item.
 */
export function updateHistoryItemCheckboxes(
  id: string,
  completedActionItems: boolean[]
): HistoryItem[] {
  const existing = getHistory();
  const updated = existing.map((item) =>
    item.id === id ? { ...item, completedActionItems } : item
  );
  return writeHistory(updated);
}

/**
 * Deletes a single item from history by ID.
 */
export function deleteHistoryItem(id: string): HistoryItem[] {
  const existing = getHistory();
  return writeHistory(existing.filter((item) => item.id !== id));
}

/**
 * Clears all stored history items.
 */
export function clearHistory(): HistoryItem[] {
  if (isBrowser()) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
