import type { Rule, RuleContext, Finding } from "../types.js";
import { getTextContent, getLocation, type Document } from "../parser.js";
import {
  getJsonLdScripts,
  hasOwnProp,
  normalizeSchemaType,
  parseJsonLdSafe,
  walkJsonLdEntities,
} from "./utils/jsonld-utils.js";

type FieldSpec = readonly string[];

const REQUIRED_FIELDS = new Map<string, FieldSpec>([
  ["Article", ["headline", "author", "datePublished"]],
  ["NewsArticle", ["headline", "author", "datePublished"]],
  ["BlogPosting", ["headline", "author", "datePublished"]],
  ["ScholarlyArticle", ["headline", "author", "datePublished"]],
  ["TechArticle", ["headline", "author", "datePublished"]],
  ["Product", ["name"]],
  ["Offer", ["price", "priceCurrency"]],
  ["AggregateOffer", ["lowPrice", "priceCurrency"]],
  ["AggregateRating", ["ratingValue", "ratingCount"]],
  ["Recipe", ["name", "recipeIngredient", "recipeInstructions"]],
  ["Event", ["name", "startDate", "location"]],
  ["BreadcrumbList", ["itemListElement"]],
  ["ListItem", ["position", "name"]],
  ["FAQPage", ["mainEntity"]],
  ["Question", ["name", "acceptedAnswer"]],
  ["Answer", ["text"]],
  ["HowTo", ["name", "step"]],
  ["Review", ["itemReviewed", "reviewRating", "author"]],
  ["JobPosting", ["title", "description", "datePosted", "hiringOrganization", "jobLocation"]],
  ["Course", ["name", "description"]],
  ["VideoObject", ["name", "description", "thumbnailUrl", "uploadDate"]],
  ["ImageObject", ["url"]],
  ["Person", ["name"]],
  ["Organization", ["name"]],
  ["LocalBusiness", ["name", "address"]],
  ["WebSite", ["name", "url"]],
  ["WebPage", ["name"]],
  ["Blog", ["name"]],
  ["SoftwareApplication", ["name", "operatingSystem", "applicationCategory"]],
]);

function extractTypes(rawType: unknown): string[] {
  if (typeof rawType === "string") return [normalizeSchemaType(rawType)];
  if (Array.isArray(rawType)) {
    return rawType.flatMap((t) =>
      typeof t === "string" ? [normalizeSchemaType(t)] : []
    );
  }
  return [];
}

function hasField(obj: Record<string, unknown>, field: string): boolean {
  return hasOwnProp(obj, field) && obj[field] !== undefined && obj[field] !== null;
}

export const jsonldRequiredFields: Rule = {
  meta: {
    id: "jsonld-required-fields",
    severity: "error",
    category: "structured-data",
    description:
      "JSON-LD entities must include the required fields for their @type per Google Rich Results requirements.",
    docsUrl: "https://developers.google.com/search/docs/appearance/structured-data/search-gallery",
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

      walkJsonLdEntities(parsed.value, (entity) => {
        if (!hasOwnProp(entity, "@type")) return;
        const types = extractTypes(entity["@type"]);

        for (const typeName of types) {
          const required = REQUIRED_FIELDS.get(typeName);
          if (!required) continue;

          for (const field of required) {
            if (!hasField(entity, field)) {
              findings.push({
                ruleId: "jsonld-required-fields",
                severity: jsonldRequiredFields.meta.severity,
                category: jsonldRequiredFields.meta.category,
                message: `JSON-LD entity of type "${typeName}" is missing required field "${field}".`,
                filePath: ctx.filePath,
                ...loc,
              });
            }
          }
        }
      });
    }

    return findings;
  },
};
