import {
  querySelectorAll,
  getAttribute,
  type Document,
  type Element,
} from "../../parser.js";

export const MAX_JSONLD_BYTES = 1_048_576;
export const MAX_JSONLD_DEPTH = 64;
export const MAX_JSONLD_ENTITIES = 10_000;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function getJsonLdScripts(doc: Document): Element[] {
  return querySelectorAll(doc, "script").filter((el) => {
    const type = getAttribute(el, "type");
    return type?.trim().toLowerCase() === "application/ld+json";
  });
}

export type SafeJsonParseResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

export function parseJsonLdSafe(text: string): SafeJsonParseResult {
  if (text.length > MAX_JSONLD_BYTES) {
    return {
      ok: false,
      error: `JSON-LD content exceeds maximum allowed size (${MAX_JSONLD_BYTES} bytes).`,
    };
  }

  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function normalizeSchemaType(rawType: string): string {
  return rawType.trim().replace(/^https?:\/\/schema\.org\//, "");
}

export function hasOwnProp(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function walkJsonLdEntities(
  root: unknown,
  callback: (obj: Record<string, unknown>, isTopLevel: boolean) => void,
): void {
  const stack: Array<{ value: unknown; isTopLevel: boolean; depth: number }> = [
    { value: root, isTopLevel: true, depth: 0 },
  ];
  let visited = 0;

  while (stack.length > 0 && visited < MAX_JSONLD_ENTITIES) {
    const frame = stack.pop();
    if (!frame) break;

    const { value, isTopLevel, depth } = frame;
    if (!value || typeof value !== "object" || depth > MAX_JSONLD_DEPTH) {
      continue;
    }

    if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) {
        stack.push({ value: value[i], isTopLevel: true, depth: depth + 1 });
      }
      continue;
    }

    const obj = value as Record<string, unknown>;

    if (hasOwnProp(obj, "@graph") && Array.isArray(obj["@graph"])) {
      const graph = obj["@graph"];
      for (let i = graph.length - 1; i >= 0; i--) {
        stack.push({ value: graph[i], isTopLevel: true, depth: depth + 1 });
      }
      continue;
    }

    visited++;
    callback(obj, isTopLevel);

    const entries = Object.entries(obj);
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (!entry) continue;
      const [key, nested] = entry;
      if (key === "@graph" || key === "@context" || UNSAFE_KEYS.has(key)) {
        continue;
      }
      if (typeof nested === "object" && nested !== null) {
        stack.push({ value: nested, isTopLevel: false, depth: depth + 1 });
      }
    }
  }
}
