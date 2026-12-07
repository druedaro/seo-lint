import type { Rule, RuleContext, Finding } from "../types.js";
import {
  querySelectorAll,
  getAttribute,
  getLocation,
  parseHtml,
  type Document,
} from "../parser.js";
import { resolveSafeDistPath } from "../path-utils.js";

export const noRedirectChains: Rule = {
  meta: {
    id: "no-redirect-chains",
    severity: "error",
    category: "links",
    description:
      "Internal links must not point to pages that perform a client‑side redirect (meta refresh).",
    docsUrl: "https://github.com/druedaro/seo-lint#no-redirect-chains",
  },

  check(doc: Document, ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const anchors = querySelectorAll(doc, "a");
    for (const el of anchors) {
      const href = getAttribute(el, "href");
      if (!href) continue;
      const raw = href.trim();

      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !raw.startsWith("/")) continue;
      if (raw.startsWith("//")) continue;

      const cleanHref = raw.split(/[?#]/)[0];
      if (!cleanHref) continue;

      const resolvedPath = resolveSafeDistPath(cleanHref, ctx.filePath);
      if (!resolvedPath) continue;

      const inFiles = ctx.allFilesSet
        ? ctx.allFilesSet.has(resolvedPath)
        : ctx.allFiles.includes(resolvedPath);
      if (!inFiles) continue;

      const targetContent = ctx.getFileContent?.(resolvedPath);
      if (!targetContent) continue;

      const targetDoc = parseHtml(targetContent);
      const metas = querySelectorAll(targetDoc, "meta");
      const hasMetaRefresh = metas.some(
        (m) => getAttribute(m, "http-equiv")?.trim().toLowerCase() === "refresh"
      );

      if (hasMetaRefresh) {
        const loc = getLocation(el);
        findings.push({
          ruleId: "no-redirect-chains",
          severity: noRedirectChains.meta.severity,
          category: noRedirectChains.meta.category,
          message: `Internal link "${href}" points to a page that redirect via meta refresh.`,
          filePath: ctx.filePath,
          ...loc,
        });
      }
    }
    return findings;
  },
};
