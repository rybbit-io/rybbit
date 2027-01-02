// Matches the user_id limit on /identify and /track.
export const MAX_USER_ID_LENGTH = 255;

export function readStoredUserId(namespace: string): string | null {
  const key = `${namespace}-user-id`;
  const userId = localStorage.getItem(key);
  if (!userId) return null;
  if (userId.length <= MAX_USER_ID_LENGTH) return userId;

  localStorage.removeItem(key);
  return null;
}

/**
 * Convert wildcard pattern to regex
 */
export function patternToRegex(pattern: string): RegExp {
  const REGEX_PREFIX = "re:";
  if (pattern.startsWith(REGEX_PREFIX)) {
    const rawRegex = pattern.slice(REGEX_PREFIX.length);
    if (!rawRegex) {
      throw new Error("Empty regex pattern");
    }
    return new RegExp(rawRegex);
  }

  const DOUBLE_WILDCARD_TOKEN = "__DOUBLE_ASTERISK_TOKEN__";
  const SINGLE_WILDCARD_TOKEN = "__SINGLE_ASTERISK_TOKEN__";

  // Replace wildcards with tokens
  let tokenized = pattern.replace(/\*\*/g, DOUBLE_WILDCARD_TOKEN).replace(/\*/g, SINGLE_WILDCARD_TOKEN);

  // Escape special regex characters (except our tokens)
  let escaped = tokenized.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

  // Handle ** patterns specially before escaping slashes
  // Replace /**/ with a pattern that matches / or /anything/
  escaped = escaped.replace(new RegExp(`/${DOUBLE_WILDCARD_TOKEN}/`, "g"), "/(?:.+/)?");

  // Replace remaining ** (at start or end)
  escaped = escaped.replace(new RegExp(DOUBLE_WILDCARD_TOKEN, "g"), ".*");

  // Now escape forward slashes
  escaped = escaped.replace(/\//g, "\\/");

  // Replace single wildcards
  let regexPattern = escaped.replace(new RegExp(SINGLE_WILDCARD_TOKEN, "g"), "[^/]+");

  return new RegExp("^" + regexPattern + "$");
}

/**
 * Find matching pattern from a list of patterns
 */
export function findMatchingPattern(path: string, patterns: string[]): string | null {
  for (const pattern of patterns) {
    try {
      const regex = patternToRegex(pattern);
      if (regex.test(path)) {
        return pattern;
      }
    } catch (e) {
      console.error(`Invalid pattern: ${pattern}`, e);
    }
  }
  return null;
}

/**
 * Debounce function implementation
 */
export function debounce<T extends (...args: any[]) => any>(func: T, wait: number): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;

  return (...args: Parameters<T>) => {
    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * Check if a URL is an outbound link
 */
export function isOutboundLink(url: string): boolean {
  try {
    const currentHost = window.location.hostname;
    const linkHost = new URL(url).hostname;
    return linkHost !== currentHost && linkHost !== "";
  } catch (e) {
    return false;
  }
}

/**
 * Cut a string to at most `maxLength` UTF-16 units without splitting a
 * surrogate pair: half an emoji serializes to an escape ClickHouse refuses,
 * which loses the event at insert.
 */
export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const lastCode = value.charCodeAt(maxLength - 1);
  return value.slice(0, lastCode >= 0xd800 && lastCode <= 0xdbff ? maxLength - 1 : maxLength);
}

/**
 * Parse JSON safely with fallback
 */
export function parseJsonSafely<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(fallback) && !Array.isArray(parsed) ? fallback : parsed;
  } catch (e) {
    console.error("Error parsing JSON:", e);
    return fallback;
  }
}
