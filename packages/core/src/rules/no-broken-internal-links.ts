import type { Rule, RuleContext, Finding } from "../types.js";
import {
  querySelectorAll,
  getAttribute,
  getLocation,
  type Document,
} from "../parser.js";
import { resolveSafeDistPath } from "../path-utils.js";
import * as path from "path";

export const noBrokenInternalLinks: Rule = {
  meta: {
    id: "no-broken-internal-links",
    severity: "error",
    category: "links",
    description:
      "Internal <a> links must point to existing files in the analysed dist folder.",
    docsUrl: "https://github.com/druedaro/seo-lint#no-broken-internal-links",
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

      const normalizedPath = resolveSafeDistPath(cleanHref, ctx.filePath);
      if (normalizedPath === null) {
        const loc = getLocation(el);
        findings.push({
          ruleId: "no-broken-internal-links",
          severity: noBrokenInternalLinks.meta.severity,
          category: noBrokenInternalLinks.meta.category,
          message: `Internal link "${href}" resolves outside the analysed dist directory or contains invalid characters.`,
          filePath: ctx.filePath,
          ...loc,
        });
        continue;
      }

      const isHtml = normalizedPath.endsWith(".html") || normalizedPath.endsWith(".htm");
      const candidates =
        normalizedPath === "."
          ? ["index.html"]
          : isHtml
            ? [normalizedPath, path.posix.join(normalizedPath, "index.html")]
            : [normalizedPath, path.posix.join(normalizedPath, "index.html"), `${normalizedPath}.html`];

      const exists = ctx.allFilesSet
        ? candidates.some((cand) => ctx.allFilesSet!.has(cand))
        : candidates.some((cand) => ctx.allFiles.includes(cand));

      if (!exists) {
        const loc = getLocation(el);
        findings.push({
          ruleId: "no-broken-internal-links",
          severity: noBrokenInternalLinks.meta.severity,
          category: noBrokenInternalLinks.meta.category,
          message: `Internal link "${href}" points to a non‑existent file "${normalizedPath}".`,
          filePath: ctx.filePath,
          ...loc,
        });
      }
    }
    return findings;
  },
};
