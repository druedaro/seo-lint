import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { scanAndLint, matchPattern } from "../src/scanner.js";

describe("cli scanner", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "seo-lint-scanner-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("throws when target directory does not exist", () => {
    expect(() => {
      scanAndLint({ distDir: path.join(tmpDir, "non-existent") });
    }).toThrow(/Target directory does not exist/);
  });

  it("scans html files in directory and respects ignore patterns", () => {
    const dist = path.join(tmpDir, "dist");
    const sub = path.join(dist, "nested");
    const ignoredDir = path.join(dist, "admin");
    fs.mkdirSync(dist, { recursive: true });
    fs.mkdirSync(sub, { recursive: true });
    fs.mkdirSync(ignoredDir, { recursive: true });

    fs.writeFileSync(
      path.join(dist, "index.html"),
      "<!DOCTYPE html><html lang='en'><head><title>Home Page Title Here</title><meta name='description' content='Valid length meta description for the home page.'><link rel='canonical' href='https://example.com/'><meta property='og:title' content='Home Page Title Here'><meta property='og:description' content='Valid length meta description for the home page.'><meta property='og:image' content='https://example.com/og.jpg'></head><body><h1>Heading</h1><p>Content goes here.</p></body></html>"
    );

    fs.writeFileSync(
      path.join(sub, "page.html"),
      "<!DOCTYPE html><html lang='en'><head><title>Sub Page Title Here</title><meta name='description' content='Valid length meta description for the sub page.'><link rel='canonical' href='https://example.com/nested/page'><meta property='og:title' content='Sub Page Title Here'><meta property='og:description' content='Valid length meta description for the sub page.'><meta property='og:image' content='https://example.com/og.jpg'></head><body><h1>Heading</h1><p>Content goes here.</p></body></html>"
    );

    fs.writeFileSync(
      path.join(ignoredDir, "secret.html"),
      "<html><head></head><body>No title</body></html>"
    );

    const result = scanAndLint({
      distDir: dist,
      ignore: ["admin/"],
    });

    expect(result.filesAnalysed).toBe(2);
    expect(result.hasErrors).toBe(false);
  });

  it("auto-detects client subfolder for SSR/hybrid adapters (like Astro with Vercel)", () => {
    const dist = path.join(tmpDir, "dist");
    const client = path.join(dist, "client");
    const collections = path.join(client, "collections");
    const server = path.join(dist, "server");
    fs.mkdirSync(client, { recursive: true });
    fs.mkdirSync(collections, { recursive: true });
    fs.mkdirSync(server, { recursive: true });

    fs.writeFileSync(path.join(server, "entry.mjs"), "export const handler = () => {};");

    fs.writeFileSync(
      path.join(client, "index.html"),
      "<!DOCTYPE html><html lang='en'><head><title>Home Page Title Here</title><meta name='description' content='Valid length meta description for the home page.'><link rel='canonical' href='https://example.com/'><meta property='og:title' content='Home'><meta property='og:description' content='Valid length meta description for the home page.'><meta property='og:image' content='https://example.com/og.jpg'></head><body><h1>Heading</h1><a href='/collections'>Collections</a><a href='/'>Home</a></body></html>"
    );

    fs.writeFileSync(
      path.join(collections, "index.html"),
      "<!DOCTYPE html><html lang='en'><head><title>Collections Page Title</title><meta name='description' content='Valid length meta description for the collections.'><link rel='canonical' href='https://example.com/collections'><meta property='og:title' content='Collections'><meta property='og:description' content='Valid length meta description for the collections.'><meta property='og:image' content='https://example.com/og.jpg'></head><body><h1>Heading</h1><a href='/'>Home</a></body></html>"
    );

    const result = scanAndLint({ distDir: dist });

    expect(result.filesAnalysed).toBe(2);
    const brokenLinkFindings = result.findings.filter((f) => f.ruleId === "no-broken-internal-links");
    expect(brokenLinkFindings).toHaveLength(0);
    expect(result.hasErrors).toBe(false);
  });

  it("detects single client-rendered SPA with #root mount element", () => {
    const dist = path.join(tmpDir, "spa-dist");
    fs.mkdirSync(dist, { recursive: true });

    fs.writeFileSync(
      path.join(dist, "index.html"),
      "<!DOCTYPE html><html><head><title>SPA</title></head><body><div id=\"root\"></div><script src=\"/bundle.js\"></script></body></html>"
    );

    const result = scanAndLint({ distDir: dist });
    expect(result.filesAnalysed).toBe(1);
    expect(result.isSpa).toBe(true);
  });

  it("throws on null bytes in distDir path", () => {
    expect(() => {
      scanAndLint({ distDir: path.join(tmpDir, "dist\0evil") });
    }).toThrow(/Invalid target directory/);
  });

  it("skips symlinks inside dist pointing outside the target directory", () => {
    const outsideDir = path.join(tmpDir, "outside-secret");
    const dist = path.join(tmpDir, "dist");
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.mkdirSync(dist, { recursive: true });

    fs.writeFileSync(
      path.join(outsideDir, "secret.html"),
      "<html><head><title>Secret</title></head><body>Secret</body></html>"
    );
    fs.writeFileSync(
      path.join(dist, "index.html"),
      "<!DOCTYPE html><html lang='en'><head><meta name='viewport' content='width=device-width, initial-scale=1'><title>Home Page Title Here</title><meta name='description' content='Valid length meta description for the home page.'><link rel='canonical' href='https://example.com/'><meta property='og:title' content='Home'><meta property='og:description' content='Valid length meta description for the home page.'><meta property='og:image' content='https://example.com/og.jpg'></head><body><main><h1>Heading</h1><p>Content goes here.</p></main></body></html>"
    );

    fs.symlinkSync(path.join(outsideDir, "secret.html"), path.join(dist, "escape.html"));
    fs.symlinkSync(outsideDir, path.join(dist, "escape-dir"));

    const result = scanAndLint({ distDir: dist });
    expect(result.filesAnalysed).toBe(1);
    expect(result.findings.some((f) => f.filePath.includes("escape"))).toBe(false);
  });

  it("does not follow symlinked client subdirectory outside dist", () => {
    const outsideDir = path.join(tmpDir, "outside-client");
    const dist = path.join(tmpDir, "dist");
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.mkdirSync(dist, { recursive: true });

    fs.writeFileSync(
      path.join(outsideDir, "index.html"),
      "<html><head><title>Outside</title></head><body>Outside</body></html>"
    );
    fs.symlinkSync(outsideDir, path.join(dist, "client"));

    const result = scanAndLint({ distDir: dist });
    expect(result.filesAnalysed).toBe(0);
  });

  it("rejects path traversal and null bytes in ignore patterns and resists ReDoS", () => {
    expect(matchPattern("index.html", "../../etc/passwd")).toBe(false);
    expect(matchPattern("index.html", "index.html\0")).toBe(false);

    const evilPattern = "**/**/**/**/**/**/**/**/**/**/nope";
    const evilStars = "*".repeat(40) + "nope";
    const longPath = "a/".repeat(200) + "target.html";

    const start = performance.now();
    expect(matchPattern(longPath, evilPattern)).toBe(false);
    expect(matchPattern(longPath, evilStars)).toBe(false);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(100);
  });
});
