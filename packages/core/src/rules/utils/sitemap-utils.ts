import { resolveSafeDistPath } from "../../path-utils.js";

export const MAX_SITEMAP_BYTES = 10 * 1024 * 1024;
export const MAX_SITEMAP_URLS = 50_000;
export const MAX_ROBOTS_BYTES = 512 * 1024;

export function extractSitemapUrls(content: string): string[] {
  const bounded =
    content.length > MAX_SITEMAP_BYTES ? content.slice(0, MAX_SITEMAP_BYTES) : content;
  const urls: string[] = [];
  const urlRegex = /<loc>([^<]*)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(bounded)) !== null) {
    const url = match[1]?.trim();
    if (url) {
      urls.push(url);
      if (urls.length >= MAX_SITEMAP_URLS) break;
    }
  }
  return urls;
}

export function normalizeSafeUrlPath(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("\0") || /%00/i.test(trimmed)) {
    return null;
  }

  let rawPath = trimmed;
  try {
    const u = new URL(trimmed);
    const afterHost = trimmed.slice(u.origin.length);
    if (afterHost.includes("..") || /%2e%2e/i.test(afterHost) || afterHost.includes("\\")) {
      return null;
    }
    rawPath = u.pathname;
  } catch {
    rawPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }

  const safe = resolveSafeDistPath(rawPath);
  if (safe === null) return null;
  return safe === "." ? "/" : `/${safe}`;
}

export function boundRobotsContent(content: string): string {
  return content.length > MAX_ROBOTS_BYTES ? content.slice(0, MAX_ROBOTS_BYTES) : content;
}
