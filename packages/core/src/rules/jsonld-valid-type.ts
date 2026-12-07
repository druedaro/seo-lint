import type { Rule, RuleContext, Finding } from "../types.js";
import { getTextContent, getLocation, type Document } from "../parser.js";
import { SCHEMA_ORG_TYPES } from "./data/schema-org-types.js";
import {
  getJsonLdScripts,
  hasOwnProp,
  normalizeSchemaType,
  parseJsonLdSafe,
  walkJsonLdEntities,
} from "./utils/jsonld-utils.js";

export const jsonldValidType: Rule = {
  meta: {
    id: "jsonld-valid-type",
    severity: "error",
    category: "structured-data",
    description: "JSON-LD entities must have a valid @type matching the Schema.org vocabulary.",
    docsUrl: "https://schema.org/docs/full.html",
  },

  check(doc: Document, ctx: RuleContext): Finding[] {
    const findings: Finding[] = [];
    const jsonLdScripts = getJsonLdScripts(doc);

    for (const script of jsonLdScripts) {
      const loc = getLocation(script);
      const text = getTextContent(script).trim();
      if (text.length === 0) continue;

      const parsed = parseJsonLdSafe(text);
      if (!parsed.ok) continue;

      walkJsonLdEntities(parsed.value, (obj, isTopLevel) => {
        if (!hasOwnProp(obj, "@type") || obj["@type"] === undefined) {
          if (isTopLevel) {
            findings.push({
              ruleId: "jsonld-valid-type",
              severity: jsonldValidType.meta.severity,
              category: jsonldValidType.meta.category,
              message: 'Top-level JSON-LD entity is missing a "@type" property.',
              filePath: ctx.filePath,
              ...loc,
            });
          }
          return;
        }

        const rawType = obj["@type"];
        const typesToCheck: string[] = [];

        if (typeof rawType === "string") {
          typesToCheck.push(rawType);
        } else if (Array.isArray(rawType)) {
          for (const t of rawType) {
            if (typeof t === "string") {
              typesToCheck.push(t);
            } else {
              findings.push({
                ruleId: "jsonld-valid-type",
                severity: jsonldValidType.meta.severity,
                category: jsonldValidType.meta.category,
                message: 'Invalid "@type" element: each item in @type array must be a string.',
                filePath: ctx.filePath,
                ...loc,
              });
            }
          }
        } else {
          findings.push({
            ruleId: "jsonld-valid-type",
            severity: jsonldValidType.meta.severity,
            category: jsonldValidType.meta.category,
            message: 'Invalid "@type" property: must be a string or array of strings.',
            filePath: ctx.filePath,
            ...loc,
          });
          return;
        }

        for (const type of typesToCheck) {
          const normalized = normalizeSchemaType(type);
          if (!SCHEMA_ORG_TYPES.has(normalized)) {
            findings.push({
              ruleId: "jsonld-valid-type",
              severity: jsonldValidType.meta.severity,
              category: jsonldValidType.meta.category,
              message: `Unknown Schema.org @type "${type}". Check spelling or Schema.org vocabulary.`,
              filePath: ctx.filePath,
              ...loc,
            });
          }
        }
      });
    }

    return findings;
  },
};
