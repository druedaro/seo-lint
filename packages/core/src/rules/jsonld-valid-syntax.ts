import type { Rule, RuleContext, Finding } from "../types.js";
import { getTextContent, getLocation, type Document } from "../parser.js";
import { getJsonLdScripts, parseJsonLdSafe } from "./utils/jsonld-utils.js";

export const jsonldValidSyntax: Rule = {
  meta: {
    id: "jsonld-valid-syntax",
    severity: "error",
    category: "structured-data",
    description: "All <script type=\"application/ld+json\"> blocks must contain valid JSON.",
    docsUrl: "https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data",
  },

  check(doc: Document, ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const jsonLdScripts = getJsonLdScripts(doc);

    for (const script of jsonLdScripts) {
      const loc = getLocation(script);
      const text = getTextContent(script).trim();

      if (text.length === 0) {
        findings.push({
          ruleId: "jsonld-valid-syntax",
          severity: jsonldValidSyntax.meta.severity,
          category: jsonldValidSyntax.meta.category,
          message: "The <script type=\"application/ld+json\"> element is empty.",
          filePath: ctx.filePath,
          ...loc,
        });
        continue;
      }

      const parsed = parseJsonLdSafe(text);
      if (!parsed.ok) {
        findings.push({
          ruleId: "jsonld-valid-syntax",
          severity: jsonldValidSyntax.meta.severity,
          category: jsonldValidSyntax.meta.category,
          message: `Malformed JSON-LD syntax: ${parsed.error}`,
          filePath: ctx.filePath,
          ...loc,
        });
        continue;
      }

      if (parsed.value === null || typeof parsed.value !== "object") {
        findings.push({
          ruleId: "jsonld-valid-syntax",
          severity: jsonldValidSyntax.meta.severity,
          category: jsonldValidSyntax.meta.category,
          message: "JSON-LD content must be a JSON object or array.",
          filePath: ctx.filePath,
          ...loc,
        });
      }
    }

    return findings;
  },
};
