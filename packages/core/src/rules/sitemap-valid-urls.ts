import type { Rule, RuleContext, Finding, RuleMeta } from "../types.js";
import { extractSitemapUrls, normalizeSafeUrlPath } from "./utils/sitemap-utils.js";

const meta: RuleMeta = {
  id: "sitemap-valid-urls",
  severity: "error",
  category: "sitemap",
  description: "All URLs in sitemap.xml must map to an existing file in the analysed dist folder",
};

function check(_: any, ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  if (!ctx.getFileContent) return findings;
  const sitemap = ctx.getFileContent("sitemap.xml");
  if (!sitemap) return findings;

  const sitemapUrls = extractSitemapUrls(sitemap);
  const allFilesSet = new Set<string>();
  for (const file of ctx.allFiles) {
    const norm = normalizeSafeUrlPath(file);
    if (norm) allFilesSet.add(norm);
  }

  for (const url of sitemapUrls) {
    const normalizedPath = normalizeSafeUrlPath(url);
    if (!normalizedPath || !allFilesSet.has(normalizedPath)) {
      findings.push({
        ruleId: meta.id,
        severity: meta.severity,
        category: meta.category,
        message: `Sitemap URL "${url}" does not correspond to any file in the dist folder`,
        filePath: "sitemap.xml",
      });
    }
  }
  return findings;
}

export const sitemapValidUrls: Rule = {
  meta,
  check,
};
