/**
 * Unified human-readable timestamp formatting for Threads UI.
 * Safely handles PostgreSQL UTC/timestamptz, ISO 8601, and microsecond precision
 * (e.g. "2026-12-21T13:16:57.611279+00:00" or "2026-12-21 13:16:57.611279+00")
 * without mutating source timestamps or ever rendering "Invalid Date".
 */

const ISO_LIKE_RE = /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/;

export function parseSafeTimestamp(input?: string | number | Date | null): Date | null {
  if (input === null || input === undefined || input === '') return null;

  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Normalize PostgreSQL timestamptz strings for maximum JS engine compatibility:
  // 1) space separator -> 'T'
  // 2) truncate fractional seconds > 3 digits (microseconds -> milliseconds)
  // 3) normalize "+00" / "-05" short offset to "+00:00" / "-05:00"
  let normalized = trimmed
    .replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2')
    .replace(/\.(\d{3})\d+/, '.$1')
    .replace(/([+-]\d{2})$/, '$1:00')
    .replace(/([+-]\d{2})(\d{2})$/, '$1:$2');

  // If ISO-like without timezone designator, treat as UTC
  if (ISO_LIKE_RE.test(normalized) && !/(Z|[+-]\d{2}:\d{2})$/i.test(normalized)) {
    normalized += 'Z';
  }

  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;

  // Fallback parse for non-ISO date strings
  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isYesterdayLocal(target: Date, now: Date): boolean {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return isSameLocalDay(target, yesterday);
}

function formatLocalTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Formats a post/activity/conversation timestamp into clean, localized UI text:
 * - Today (< 1 min): "только что" / "now"
 * - Today (< 60 min): "N мин." / "Nm"
 * - Today (>= 60 min): "HH:mm" in local timezone (e.g. "16:45")
 * - Yesterday: "Вчера" / "Yesterday"
 * - Same year: "21 дек." / "Dec 21"
 * - Previous years: "21.12.2025" / "12/21/2025"
 * Never outputs "Invalid Date" or raw ISO strings.
 */
export function formatPostDate(
  input?: string | number | Date | null,
  locale: 'ru' | 'en' = 'ru',
  now: Date = new Date()
): string {
  if (input === null || input === undefined || input === '') return '';

  const date = parseSafeTimestamp(input);
  if (!date) {
    // If input is a raw broken ISO string, never leak it to UI
    if (typeof input === 'string' && !ISO_LIKE_RE.test(input.trim()) && input.trim().length <= 16) {
      return input.trim();
    }
    return '';
  }

  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);

  if (isSameLocalDay(date, now)) {
    // Future skew up to 2 minutes or within last minute
    if (diffSec >= -120 && diffSec < 60) {
      return locale === 'ru' ? 'только что' : 'now';
    }
    if (diffMin >= 1 && diffMin < 60) {
      return locale === 'ru' ? `${diffMin} мин.` : `${diffMin}m`;
    }
    return formatLocalTime(date);
  }

  if (isYesterdayLocal(date, now)) {
    return locale === 'ru' ? 'Вчера' : 'Yesterday';
  }

  if (date.getFullYear() === now.getFullYear()) {
    try {
      const formatted = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-US', {
        day: 'numeric',
        month: 'short',
      }).format(date);
      return formatted;
    } catch {
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      return `${dd}.${mm}`;
    }
  }

  if (locale === 'ru') {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    return `${dd}.${mm}.${date.getFullYear()}`;
  }

  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${mm}/${dd}/${date.getFullYear()}`;
}

/**
 * Formats a Direct message timestamp as local HH:mm without ever returning "Invalid Date".
 */
export function formatMessageTime(
  input?: string | number | Date | null,
  _locale: 'ru' | 'en' = 'ru'
): string {
  const date = parseSafeTimestamp(input);
  if (!date) return '';
  return formatLocalTime(date);
}

/**
 * Full localized date + time string for accessible tooltips (<time title="...">).
 */
export function formatFullDateTime(
  input?: string | number | Date | null,
  locale: 'ru' | 'en' = 'ru'
): string {
  const date = parseSafeTimestamp(input);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-US', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()} ${formatLocalTime(date)}`;
  }
}
