import { FastifyRequest } from "fastify";
import * as psl from "psl";

const desktopOS = new Set([
  "AIX",
  "Amiga OS",
  "macOS",
  "Windows",
  "Windows RT",
  "Linux",
  "FreeBSD",
  "OpenBSD",
  "NetBSD",
  "DragonFly",
  "Solaris",
  "Unix",
  "HP-UX",
  "QNX",
  "BeOS",
  "Haiku",
  "OS/2",
  "ArcaOS",
  "OpenVMS",
  "RISC OS",
  "Plan9",
  "Hurd",
  "GNU",
  "Minix",
  "SerenityOS",
  "GhostBSD",
  "PC-BSD",
  "Arch",
  "CentOS",
  "Debian",
  "Deepin",
  "elementary OS",
  "Fedora",
  "Gentoo",
  "Knoppix",
  "Kubuntu",
  "Linpus",
  "Linspire",
  "Mageia",
  "Mandriva",
  "Manjaro",
  "Mint",
  "PCLinuxOS",
  "RedHat",
  "Sabayon",
  "Slackware",
  "SUSE",
  "Ubuntu",
  "Xubuntu",
  "VectorLinux",
  "Zenwalk",
  "Chrome OS",
  "Android-x86",
  "Fuchsia",
]);

const mobileOS = new Set([
  "Android",
  "iOS",
  "watchOS",
  "Windows Phone",
  "Windows Mobile",
  "Windows CE",
  "BlackBerry",
  "Symbian",
  "Palm",
  "Bada",
  "Firefox OS",
  "KaiOS",
  "MeeGo",
  "Maemo",
  "Sailfish",
  "Tizen",
  "WebOS",
  "HarmonyOS",
  "OpenHarmony",
  "RIM Tablet OS",
  "Series40",
  "Ubuntu Touch",
  "Joli",
]);

const tvOS = new Set([
  "Chromecast",
  "Chromecast Android",
  "Chromecast Fuchsia",
  "Chromecast Linux",
  "Chromecast SmartSpeaker",
  "NetTV",
  "Vega OS",
]);

const gamingOS = new Set(["PlayStation", "Xbox", "Nintendo"]);

const embeddedOS = new Set(["Windows IoT", "Contiki", "Raspbian", "Morph OS", "Pico", "NetRange"]);

// ua-parser's own device classification. It is the only signal that tells a
// tablet or TV apart from a phone running the same OS (Android, Tizen), so it
// is consulted before the OS lists below.
const uaDeviceTypes: Record<string, string> = {
  mobile: "Mobile",
  tablet: "Tablet",
  smarttv: "TV",
  console: "Console",
  wearable: "Wearable",
  xr: "XR",
  embedded: "Embedded",
};

export function getDeviceType(screenWidth: number, screenHeight: number, ua: UAParser.IResult): string {
  const uaDeviceType = ua.device.type ? uaDeviceTypes[ua.device.type] : undefined;
  if (uaDeviceType) {
    return uaDeviceType;
  }

  if (ua.os.name) {
    if (desktopOS.has(ua.os.name)) {
      return "Desktop";
    } else if (mobileOS.has(ua.os.name)) {
      return "Mobile";
    } else if (tvOS.has(ua.os.name)) {
      return "TV";
    } else if (gamingOS.has(ua.os.name)) {
      return "Console";
    } else if (embeddedOS.has(ua.os.name)) {
      return "Embedded";
    }
  }

  const largerDimension = Math.max(screenWidth, screenHeight);
  const smallerDimension = Math.min(screenWidth, screenHeight);
  if (largerDimension > 1024) {
    return "Desktop";
  } else if (smallerDimension >= 600) {
    return "Tablet";
  }
  return "Mobile";
}

// RFC 7231 §5.5.3 User-Agent parser for SDK clients.
// 3-part: AppName/Version (packageName; Platform OS; deviceModel) SDKName/Version
// 2-part: AppName/Version (Platform OS; deviceModel) SDKName/Version
export function parseSDKUserAgent(userAgent: string): {
  browser: string;
  browserVersion: string;
  os: string;
  osVersion: string;
  deviceModel: string;
} | null {
  // Matches the 512 B payload limit.
  if (userAgent.length > 512) return null;
  // The patterns give every position a single reading, so an input that does
  // not match is rejected without backtracking over whitespace or slashes.
  // Captures keep their surrounding whitespace and are trimmed below.
  // 3-part format (with packageName)
  const match3 = userAgent.match(
    /^(.+?)\/(\S+)\s+\([^;]+;\s*(\w+)\s([^;]+);([^)]+)\)\s+\S[^\s\/]*\/\S+$/
  );
  if (match3) {
    return {
      browser: match3[1],
      browserVersion: match3[2],
      os: match3[3],
      osVersion: match3[4].trim(),
      deviceModel: match3[5].trim(),
    };
  }

  // 2-part format (without packageName)
  const match2 = userAgent.match(
    /^(.+?)\/(\S+)\s+\((\w+)\s([^;]+);([^)]+)\)\s+\S[^\s\/]*\/\S+$/
  );
  if (match2) {
    return {
      browser: match2[1],
      browserVersion: match2[2],
      os: match2[3],
      osVersion: match2[4].trim(),
      deviceModel: match2[5].trim(),
    };
  }

  return null;
}

// Extract site ID from path
export const extractSiteId = (path: string) => {
  // Remove query parameters if present
  const pathWithoutQuery = path.split("?")[0];

  // Handle route patterns:
  // /route/:site
  // /route/:sessionId/:site
  // /route/:userId/:site
  const segments = pathWithoutQuery.split("/").filter(Boolean);
  if (segments.length >= 2) {
    return segments[segments.length - 1];
  }
  return null;
};

// Replace site ID in URL path with numeric ID
export const replacePathSiteId = (path: string, numericId: number): string => {
  const [pathPart, queryPart] = path.split("?");
  const segments = pathPart.split("/");

  // Replace the last segment (which is the site ID)
  if (segments.length >= 2) {
    segments[segments.length - 1] = String(numericId);
  }

  return queryPart ? `${segments.join("/")}?${queryPart}` : segments.join("/");
};

// Normalizes a domain/hostname by removing all subdomain prefixes.
// Accepts either a full URL or just a hostname.
export const normalizeOrigin = (input: string): string => {
  try {
    let hostname: string;

    // If input looks like a URL, extract hostname; otherwise treat as hostname
    if (input.includes("://")) {
      hostname = new URL(input).hostname;
    } else {
      hostname = input;
    }

    hostname = hostname.toLowerCase();

    // Handle IP addresses and localhost - return as-is
    if (hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
      return hostname;
    }

    // Use Public Suffix List to get the registrable domain
    const parsed = psl.parse(hostname);

    // If parsing failed or no domain found, fall back to simple logic
    if (parsed.error || !parsed.domain) {
      const parts = hostname.split(".");
      if (parts.length < 2) {
        return hostname;
      }
      // Default fallback: take last 2 parts
      return parts.slice(-2).join(".");
    }

    // Return the registrable domain (domain + public suffix)
    return parsed.domain;
  } catch {
    // Fallback for any errors: try simple domain extraction
    try {
      let hostname = input.includes("://") ? new URL(input).hostname : input;
      hostname = hostname.toLowerCase();

      if (hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
        return hostname;
      }

      const parts = hostname.split(".");
      return parts.length >= 2 ? parts.slice(-2).join(".") : hostname;
    } catch {
      return input;
    }
  }
};

// Helper function to get IP address
//
// NOTE: production request paths resolve client IPs via `resolveClientIp()`
// (resolveClientIp.ts), which wraps this with ASN-based proxy detection. This
// function is the simple header-precedence primitive it falls back to when no
// Cloudflare edge is present, and remains the building block for that decision.
//
// Header precedence is tuned for first-party proxies (Cloudflare Workers, AWS
// CloudFront, Fastly, nginx, ...) that front Rybbit and forward the original
// visitor IP. The hard constraint: when such a proxy sits in front of our
// Cloudflare edge, `CF-Connecting-IP` is the *proxy's* egress IP, not the
// visitor — so it must rank BELOW the forwarded headers, otherwise proxied
// traffic geolocates to the proxy's exit node. (CloudFront, for one, cannot
// forward `X-Real-IP` at all — it's on AWS's origin custom-header denylist —
// so `X-Forwarded-For` is the only channel many proxies have.)
//
// For the non-proxied path these forwarded headers are client-spoofable, which
// only lets a visitor corrupt their own (anonymous) geo — acceptable. See
// resolveClientIp.ts for the ASN-aware variant that removes even that exposure.
export const getIpAddress = (request: FastifyRequest): string => {
  // Priority 1: X-Real-IP. First-party proxies (e.g. nginx, Cloudflare Workers)
  // set this to the single original visitor IP.
  const realIp = request.headers["x-real-ip"];
  if (realIp && typeof realIp === "string") {
    return realIp.trim();
  }

  // Priority 2: X-Forwarded-For - use the first IP, which should be the original
  // client. Ranks above CF-Connecting-IP so proxied traffic is attributed to the
  // visitor rather than the proxy's edge node.
  const forwardedFor = request.headers["x-forwarded-for"];
  if (forwardedFor && typeof forwardedFor === "string") {
    const ips = forwardedFor
      .split(",")
      .map(ip => ip.trim())
      .filter(Boolean);
    if (ips.length > 0) {
      return ips[0];
    }
  }

  // Priority 3: Cloudflare header. Authoritative on the direct Cloudflare-fronted
  // path; only reached when no forwarded header is present.
  const cfConnectingIp = request.headers["cf-connecting-ip"];
  if (cfConnectingIp && typeof cfConnectingIp === "string") {
    return cfConnectingIp.trim();
  }

  return request.ip;
};

// The request's user agent as a single string. Node exposes a repeated header as
// an array; take the first rather than the joined form so parsing sees one UA.
export const getRequestUserAgent = (headers: FastifyRequest["headers"]): string => {
  const userAgentHeader = headers["user-agent"];
  if (Array.isArray(userAgentHeader)) {
    return userAgentHeader[0] || "";
  }
  return userAgentHeader || "";
};
