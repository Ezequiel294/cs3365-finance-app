import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * 006 research R9, R10 (FR-014, SC-005): every outbound call and runtime dependency is a
 * reviewed one, so no transaction data can reach a third party unreviewed, and the
 * Connections page keeps nothing on the device.
 */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** The only files that may call `fetch` or import a network module, and why. */
const ALLOWED_OUTBOUND = [
  "api/src/fx/bccr-rate-provider.ts", // the BCCR rate; sends no user data
  "api/src/prices/yahoo-chart-price-provider.ts", // 007 research R17: market prices; sends only a ticker
  "app/lib/api-client.ts", // the front end calling the product's own API
  "app/(app)/import/ImportWizard.tsx", // the presigned upload to the product's own bucket
  "api/src/gmail-script/code.ts", // the script text; runs in the user's Google account and calls only the product's API
];

/** Runtime dependencies, reviewed: none is an analytics, advertising, or tracking package. */
const REVIEWED_DEPENDENCIES: Record<string, string[]> = {
  "package.json": ["@aws-sdk/client-cognito-identity-provider", "next", "react", "react-dom", "zod"],
  "api/package.json": [
    "@aws-lambda-powertools/event-handler",
    "@aws-lambda-powertools/logger",
    "@aws-sdk/client-dynamodb",
    "@aws-sdk/client-s3",
    "@aws-sdk/client-ssm",
    "@aws-sdk/lib-dynamodb",
    "@aws-sdk/s3-presigned-post",
    "mailauth", // looks up the banks' public DKIM keys in DNS
    "mailparser",
    "ulid",
    "zod",
  ],
  "infra/package.json": ["aws-cdk-lib", "cdk-nextjs", "constructs"],
};

const NETWORK_IMPORT = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'](?:node:)?(?:https?|dns|net|undici)(?:\/[\w/]+)?["']/;
const FETCH = /\bfetch\b/;

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) continue;
    if (statSync(join(ROOT, path)).isDirectory()) out.push(...sources(path));
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

describe("outbound calls (FR-014, research R9)", () => {
  const files = ["api/src", "shared", "app"].flatMap(sources);

  it("finds the sources to check", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files).toContain("app/lib/api-client.ts");
  });

  it("finds the Yahoo price provider, which calls fetch (007 research R17)", () => {
    expect(files).toContain("api/src/prices/yahoo-chart-price-provider.ts");
    expect(FETCH.test(readFileSync(join(ROOT, "api/src/prices/yahoo-chart-price-provider.ts"), "utf8"))).toBe(true);
  });

  it("calls fetch or imports http, https, dns, net, or undici only in the reviewed files", () => {
    const hits = files.filter((f) => {
      const text = readFileSync(join(ROOT, f), "utf8");
      return FETCH.test(text) || NETWORK_IMPORT.test(text);
    });
    expect(hits.filter((f) => !ALLOWED_OUTBOUND.includes(f))).toEqual([]);
  });

  it("uses only reviewed runtime dependencies in the root, api, and infra packages", () => {
    for (const [file, reviewed] of Object.entries(REVIEWED_DEPENDENCIES)) {
      const pkg = JSON.parse(readFileSync(join(ROOT, file), "utf8")) as { dependencies?: Record<string, string> };
      expect(Object.keys(pkg.dependencies ?? {}).filter((d) => !reviewed.includes(d)), file).toEqual([]);
    }
  });
});

describe("the key is never kept on the device (SC-005, research R10)", () => {
  it("app/(app)/connections/ uses no localStorage, sessionStorage, or document.cookie", () => {
    const files = sources("app/(app)/connections");
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const text = readFileSync(join(ROOT, f), "utf8");
      expect(text, relative(ROOT, join(ROOT, f))).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    }
  });
});
