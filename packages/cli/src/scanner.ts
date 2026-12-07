import * as fs from "fs";
import * as path from "path";
import {
  getAttribute,
  getTextContent,
  lintFiles,
  parseHtml,
  querySelectorAll,
  resolveSafeDistPath,
  type LintResult,
  type SeoLintConfig,
} from "@seo-lint/core";

export interface ScanOptions {
  distDir: string;
  config?: SeoLintConfig;
  ignore?: string[];
}

const DEFAULT_IGNORES = [
  /^google[a-f0-9]{16}\.html$/i,
  /^BingSiteAuth\.xml$/i,
];

const MAX_PATTERN_LENGTH = 1024;

type GlobToken =
  | { type: "lit"; char: string }
  | { type: "star" }
  | { type: "globstar" };

function tokenizeGlob(pattern: string): GlobToken[] {
  const lower = pattern.toLowerCase();
  const tokens: GlobToken[] = [];
  let i = 0;
  while (i < lower.length) {
    const ch = lower[i];
    if (ch === "*") {
      let starCount = 0;
      while (i < lower.length && lower[i] === "*") {
        starCount++;
        i++;
      }
      const prev = tokens[tokens.length - 1];
      if (starCount >= 2) {
        if (!prev || prev.type !== "globstar") {
          tokens.push({ type: "globstar" });
        }
      } else if (!prev || (prev.type !== "star" && prev.type !== "globstar")) {
        tokens.push({ type: "star" });
      }
    } else if (ch !== undefined) {
      tokens.push({ type: "lit", char: ch });
      i++;
    }
  }
  return tokens;
}

function globMatch(text: string, pattern: string): boolean {
  const lowerText = text.toLowerCase();
  const tokens = tokenizeGlob(pattern);
  const n = lowerText.length;
  let dp = new Array<boolean>(n + 1).fill(false);
  dp[0] = true;

  for (const tok of tokens) {
    const next = new Array<boolean>(n + 1).fill(false);
    if (tok.type === "lit") {
      for (let j = 0; j < n; j++) {
        if (dp[j] && lowerText[j] === tok.char) {
          next[j + 1] = true;
        }
      }
    } else if (tok.type === "star") {
      let active = false;
      for (let j = 0; j <= n; j++) {
        if (dp[j]) active = true;
        if (active) next[j] = true;
        if (j < n && lowerText[j] === "/") active = false;
      }
    } else {
      let active = false;
      for (let j = 0; j <= n; j++) {
        if (dp[j]) active = true;
        if (active) next[j] = true;
      }
    }
    dp = next;
  }

  return dp[n] === true;
}

function isWithinRealRoot(realRoot: string, candidatePath: string): boolean {
  try {
    const realTarget = fs.realpathSync(candidatePath);
    if (realTarget === realRoot) return true;
    const prefix = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
    return realTarget.startsWith(prefix);
  } catch {
    return false;
  }
}

export function loadIgnoreFile(dir: string): string[] {
  const filePath = path.join(dir, ".seo-lintignore");
  if (!fs.existsSync(filePath)) return [];
  try {
    if (fs.lstatSync(filePath).isSymbolicLink()) return [];
    return fs
      .readFileSync(filePath, "utf-8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#"));
  } catch {
    return [];
  }
}

export function matchPattern(relPath: string, pattern: string): boolean {
  if (!pattern || pattern.length > MAX_PATTERN_LENGTH) return false;
  if (pattern.includes("\0") || /%00/i.test(pattern)) return false;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(pattern)) return false;

  const basename = path.posix.basename(relPath.replace(/\\/g, "/"));
  const normalizedRel = relPath.replace(/\\/g, "/");
  const normalizedPattern = pattern.replace(/\\/g, "/");

  if (normalizedPattern.includes("*")) {
    return globMatch(normalizedRel, normalizedPattern) || globMatch(basename, normalizedPattern);
  }

  return (
    normalizedRel === normalizedPattern ||
    basename === normalizedPattern ||
    normalizedRel.includes(normalizedPattern)
  );
}

function shouldIgnore(relPath: string, ignorePatterns: string[]): boolean {
  const basename = path.basename(relPath);
  if (DEFAULT_IGNORES.some((re) => re.test(basename))) {
    return true;
  }

  for (const pattern of ignorePatterns) {
    if (matchPattern(relPath, pattern)) {
      return true;
    }
  }
  return false;
}

function collectAllFiles(dir: string, realRoot: string, baseDir: string = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (!isWithinRealRoot(realRoot, full)) continue;

    if (entry.isDirectory()) {
      results.push(...collectAllFiles(full, realRoot, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, "/");
      if (resolveSafeDistPath(rel) !== null) {
        results.push(rel);
      }
    }
  }

  return results;
}

function isClientSpa(htmlFiles: Array<{ filePath: string; html: string }>): boolean {
  if (htmlFiles.length !== 1) return false;
  const first = htmlFiles[0];
  if (!first) return false;
  const normalizedPath = first.filePath.replace(/\\/g, "/");
  if (!normalizedPath.endsWith("index.html")) return false;

  const doc = parseHtml(first.html);
  const divs = querySelectorAll(doc, "div");
  return divs.some((div) => {
    const id = getAttribute(div, "id")?.trim().toLowerCase() ?? "";
    if (id !== "root" && id !== "app" && id !== "__next") return false;
    return getTextContent(div).trim().length === 0;
  });
}

function isValidHtmlSubdir(parentRealRoot: string, subdir: string): boolean {
  if (!fs.existsSync(subdir)) return false;
  try {
    const stat = fs.lstatSync(subdir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
    if (!isWithinRealRoot(parentRealRoot, subdir)) return false;
    return (
      fs.existsSync(path.join(subdir, "index.html")) ||
      fs.readdirSync(subdir).some((f) => f.endsWith(".html") || f.endsWith(".htm"))
    );
  } catch {
    return false;
  }
}

export function scanAndLint(options: ScanOptions): LintResult {
  let { distDir, config, ignore = [] } = options;
  if (!distDir || distDir.includes("\0")) {
    throw new Error("Invalid target directory path.");
  }

  let absDist = path.resolve(distDir);

  if (!fs.existsSync(absDist)) {
    throw new Error(`Target directory does not exist: "${distDir}" (resolved: ${absDist})`);
  }

  if (!fs.statSync(absDist).isDirectory()) {
    throw new Error(`Target path is not a directory: "${distDir}" (resolved: ${absDist})`);
  }

  let realRoot = fs.realpathSync(absDist);

  if (!fs.existsSync(path.join(absDist, "index.html"))) {
    const clientSubdir = path.join(absDist, "client");
    const publicSubdir = path.join(absDist, "public");

    if (isValidHtmlSubdir(realRoot, clientSubdir)) {
      absDist = clientSubdir;
      distDir = path.join(distDir, "client");
      realRoot = fs.realpathSync(absDist);
    } else if (isValidHtmlSubdir(realRoot, publicSubdir)) {
      absDist = publicSubdir;
      distDir = path.join(distDir, "public");
      realRoot = fs.realpathSync(absDist);
    }
  }

  const fileIgnores = [
    ...loadIgnoreFile(process.cwd()),
    ...(absDist !== path.resolve(process.cwd()) ? loadIgnoreFile(absDist) : []),
  ];
  const mergedIgnore = Array.from(new Set([...ignore, ...fileIgnores]));

  const allFiles = collectAllFiles(absDist, realRoot);
  const htmlRelPaths = allFiles
    .filter((f) => f.endsWith(".html") || f.endsWith(".htm"))
    .filter((f) => !shouldIgnore(f, mergedIgnore));

  const htmlFiles: Array<{ filePath: string; html: string }> = [];
  let isMultiLang = false;

  for (const rel of htmlRelPaths) {
    if (resolveSafeDistPath(rel) === null) continue;
    const full = path.resolve(absDist, rel);
    if (!isWithinRealRoot(realRoot, full)) continue;

    const content = fs.readFileSync(full, "utf-8");
    htmlFiles.push({ filePath: rel, html: content });

    if (!isMultiLang && /hreflang/i.test(content)) {
      isMultiLang = true;
    }
  }

  const isSpa = isClientSpa(htmlFiles);

  const result = lintFiles(htmlFiles, {
    allFiles,
    isMultiLang,
    config,
  });

  return {
    ...result,
    isSpa,
  };
}
