import * as path from "path";

function hasNullByte(value: string): boolean {
  return value.includes("\0") || value.includes("\ufffd") || /%00/i.test(value);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeCandidate(variant: string, currentFilePath: string): string | null {
  if (/^[a-z]:/i.test(variant) || /^\/+[a-z]:/i.test(variant)) {
    return null;
  }

  if (variant.startsWith("/")) {
    const rel = variant.slice(1);
    if (rel.startsWith("/")) return null;
    const norm = path.posix.normalize(rel);
    if (norm === ".." || norm.startsWith("../") || path.posix.isAbsolute(norm)) {
      return null;
    }
    return norm;
  }

  const normalizedCurrent = currentFilePath.replace(/\\/g, "/");
  const baseDir = normalizedCurrent ? path.posix.dirname(normalizedCurrent) : ".";
  const norm = path.posix.normalize(path.posix.join(baseDir, variant));
  if (norm === ".." || norm.startsWith("../") || path.posix.isAbsolute(norm)) {
    return null;
  }
  return norm;
}

export function resolveSafeDistPath(rawTarget: string, currentFilePath = ""): string | null {
  if (!rawTarget || hasNullByte(rawTarget)) {
    return null;
  }

  const decoded = safeDecode(rawTarget);
  if (hasNullByte(decoded)) {
    return null;
  }

  const rawSlashed = rawTarget.replace(/\\/g, "/");
  const decodedSlashed = decoded.replace(/\\/g, "/");

  if (normalizeCandidate(decodedSlashed, currentFilePath) === null) {
    return null;
  }

  return normalizeCandidate(rawSlashed, currentFilePath);
}
