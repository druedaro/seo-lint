import { describe, it, expect } from "vitest";
import { lintFile, lintFiles } from "../src/engine.js";

const GOOD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>A Perfectly Valid Page Title Here</title>
  <meta name="description" content="This is a perfectly valid meta description that is long enough to pass the minimum threshold.">
  <link rel="canonical" href="https://example.com/">
  <meta property="og:title" content="A Perfectly Valid Page Title Here">
  <meta property="og:description" content="This is a perfectly valid meta description that is long enough to pass the minimum threshold.">
  <meta property="og:image" content="https://example.com/og-image.jpg">
</head>
<body>
  <main>
    <h1>Main Heading</h1>
    <p>Content goes here.</p>
  </main>
</body>
</html>`;

const BAD_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
</head>
<body>
  <h2>No h1, no title, no description</h2>
</body>
</html>`;

describe("engine", () => {
  describe("lintFile", () => {
    it("produces no findings for well-formed HTML", () => {
      const findings = lintFile({
        filePath: "index.html",
        html: GOOD_HTML,
        allFiles: ["index.html", "llms.txt"],
        isMultiLang: false,
        getFileContent: (p) => (p === "llms.txt" ? "# My Project\n\nDocs" : undefined),
      });
      expect(findings).toEqual([]);
    });

    it("produces findings for HTML missing title, description and h1", () => {
      const findings = lintFile({
        filePath: "bad.html",
        html: BAD_HTML,
        allFiles: ["bad.html"],
        isMultiLang: false,
      });

      const ruleIds = findings.map((f) => f.ruleId);
      expect(ruleIds).toContain("title-present");
      expect(ruleIds).toContain("description-present");
      expect(ruleIds).toContain("single-h1");
    });

    it("all findings reference the correct filePath", () => {
      const findings = lintFile({
        filePath: "pages/about.html",
        html: BAD_HTML,
        allFiles: ["pages/about.html"],
        isMultiLang: false,
      });

      for (const f of findings) {
        expect(f.filePath).toBe("pages/about.html");
      }
    });

    it("respects rule config: disable a rule with 'off'", () => {
      const findings = lintFile({
        filePath: "bad.html",
        html: BAD_HTML,
        allFiles: ["bad.html"],
        isMultiLang: false,
        config: {
          rules: { "title-present": "off" },
        },
      });

      const ruleIds = findings.map((f) => f.ruleId);
      expect(ruleIds).not.toContain("title-present");
      expect(ruleIds).toContain("description-present");
    });

    it("respects severity override from config", () => {
      const findings = lintFile({
        filePath: "bad.html",
        html: BAD_HTML,
        allFiles: ["bad.html"],
        isMultiLang: false,
        config: {
          rules: { "single-h1": "error" },
        },
      });

      const h1Finding = findings.find((f) => f.ruleId === "single-h1");
      expect(h1Finding).toBeDefined();
      expect(h1Finding!.severity).toBe("error");
    });
  });

  describe("lintFiles", () => {
    it("aggregates findings across multiple files", () => {
      const result = lintFiles(
        [
          { filePath: "good.html", html: GOOD_HTML },
          { filePath: "bad.html", html: BAD_HTML },
        ],
        {
          allFiles: ["good.html", "bad.html", "llms.txt"],
          isMultiLang: false,
        },
      );

      expect(result.filesAnalysed).toBe(2);
      expect(result.hasErrors).toBe(true);
      expect(result.findings.length).toBeGreaterThanOrEqual(3);
      expect(result.findings.every((f) => f.filePath === "bad.html")).toBe(
        true,
      );
    });

    it("reports hasErrors=false when only warnings exist", () => {
      const result = lintFiles(
        [{ filePath: "bad.html", html: BAD_HTML }],
        {
          allFiles: ["bad.html"],
          isMultiLang: false,
          config: {
            rules: {
              "title-present": "warning",
              "description-present": "warning",
              "single-h1": "warning",
              "canonical-present": "warning",
              "lang-attribute": "warning",
            },
          },
        },
      );

      expect(result.hasErrors).toBe(false);
      expect(result.findings.length).toBeGreaterThan(0);
    });

    it("rejects path traversal and malicious JSON-LD safely in full lintFiles run", () => {
      const htmlWithRisks = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Security Check Page</title>
  <meta name="description" content="Valid description length for testing security edge cases in engine.">
  <link rel="canonical" href="https://example.com/">
  <meta property="og:title" content="Security Check">
  <meta property="og:description" content="Valid description length for testing security edge cases.">
  <meta property="og:image" content="https://example.com/og.jpg">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"constructor"}</script>
</head>
<body>
  <main>
    <h1>Security Check</h1>
    <a href="../../etc/passwd">Escape</a>
    <a href="/about.html%00.png">NullByte</a>
  </main>
</body>
</html>`;

      const result = lintFiles(
        [{ filePath: "index.html", html: htmlWithRisks }],
        {
          allFiles: ["index.html", "llms.txt"],
          isMultiLang: false,
        },
      );

      expect(result.hasErrors).toBe(true);
      const broken = result.findings.filter((f) => f.ruleId === "no-broken-internal-links");
      expect(broken).toHaveLength(2);
      const invalidType = result.findings.filter((f) => f.ruleId === "jsonld-valid-type");
      expect(invalidType).toHaveLength(1);
    });
  });
});
