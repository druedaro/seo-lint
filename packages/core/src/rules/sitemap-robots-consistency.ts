import type { Rule, RuleContext, Finding, RuleMeta } from "../types.js";
import {
  boundRobotsContent,
  extractSitemapUrls,
  normalizeSafeUrlPath,
} from "./utils/sitemap-utils.js";

const meta: RuleMeta = {
  id: "sitemap-robots-consistency",
  severity: "error",
  category: "sitemap",
  description: "URLs listed in sitemap.xml must not be blocked by robots.txt",
};

function extractDisallowPaths(content: string): string[] {
  const paths: string[] = [];
  const bounded = boundRobotsContent(content);
  const lines = bounded.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.split("#")[0]?.trim();
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    if (directive === "disallow") {
      const value = line.slice(colonIdx + 1).trim();
      if (value) paths.push(value);
    }
  }
  return paths;
}

function check(_: any, ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  if (!ctx.getFileContent) return findings;
  const sitemap = ctx.getFileContent("sitemap.xml");
  const robots = ctx.getFileContent("robots.txt");
  if (!sitemap || !robots) return findings;

  const sitemapUrls = extractSitemapUrls(sitemap);
  const disallow = extractDisallowPaths(robots);
  const disallowedSet = new Set<string>();
  for (const d of disallow) {
    const norm = normalizeSafeUrlPath(d);
    if (norm) disallowedSet.add(norm);
  }

  for (const url of sitemapUrls) {
    const normalizedPath = normalizeSafeUrlPath(url);
    if (normalizedPath && disallowedSet.has(normalizedPath)) {
      findings.push({
        ruleId: meta.id,
        severity: meta.severity,
        category: meta.category,
        message: `Sitemap URL "${url}" is blocked by robots.txt`,
        filePath: "sitemap.xml",
      });
    }
  }
  return findings;
}

export const sitemapRobotsConsistency: Rule = {
  meta,
  check,
};
