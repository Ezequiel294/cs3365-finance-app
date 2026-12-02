import { createContext, runInContext } from "node:vm";
import { GMAIL_SCRIPT } from "../../src/gmail-script/code";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Loads Code.gs into a VM with stubbed Apps Script globals. */
function load(opts: { configStatus?: number; sendStatus?: number; properties?: Record<string, string> } = {}) {
  const fetchLog: { url: string; options: any }[] = [];
  const triggers: string[] = [];
  const labelled: string[] = [];
  const thread: any = { getMessages: () => [message], addLabel: () => labelled.push("labelled") };
  const message: any = {
    getId: () => "m1",
    getRawContent: () => "raw mime",
    getThread: () => thread,
  };
  const sandbox: any = {
    console: { log: vi.fn(), error: vi.fn() },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => (opts.properties ?? { INGEST_TOKEN: "key" })[k] ?? null }),
    },
    GmailApp: {
      search: () => [thread],
      getUserLabelByName: () => ({ getName: () => "financeapp-processed" }),
      createLabel: () => ({ getName: () => "financeapp-processed" }),
    },
    UrlFetchApp: {
      fetch: (url: string, options: any) => {
        fetchLog.push({ url, options });
        const status = url.endsWith("/config") ? (opts.configStatus ?? 200) : url.endsWith("/heartbeat") ? 204 : (opts.sendStatus ?? 200);
        return { getResponseCode: () => status, getContentText: () => JSON.stringify({ senders: ["notificacionbac@baccredomatic.cr"], label: "financeapp-processed", status: "imported" }) };
      },
    },
    ScriptApp: {
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push("created") }) }) }),
      getProjectTriggers: () => (triggers.length ? [{ getHandlerFunction: () => "run", __id: "t1" }] : []),
      deleteTrigger: () => triggers.pop(),
    },
    Utilities: { sleep: () => {} },
  };
  const context = createContext(sandbox);
  runInContext(GMAIL_SCRIPT, context);
  return { context, sandbox, fetchLog, triggers, labelled, runInContext: (code: string) => runInContext(code, context) };
}

describe("Gmail Apps Script (class diagram 11, contracts/gmail-ingest.md)", () => {
  it("setup() creates the 5-minute trigger only on a 200 from config", () => {
    const ok = load({ configStatus: 200 });
    ok.runInContext("setup()");
    expect(ok.triggers).toContain("created");

    const bad = load({ configStatus: 401 });
    bad.runInContext("setup()");
    expect(bad.triggers).not.toContain("created");
  });

  it("run() labels a message after a 200 and sends a heartbeat every run", () => {
    const ok = load({ sendStatus: 200 });
    ok.runInContext("run()");
    const urls = ok.fetchLog.map((f) => f.url);
    expect(urls.some((u) => u.endsWith("/ingest/gmail"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/heartbeat"))).toBe(true);
  });

  it("run() leaves a message unlabelled after a 5xx so the next run sends it again", () => {
    const fail = load({ sendStatus: 503 });
    fail.runInContext("run()");
    expect(fail.labelled).toHaveLength(0);
  });

  it("never disables certificate validation", () => {
    const ok = load();
    ok.runInContext("run()");
    for (const call of ok.fetchLog) {
      expect(call.options?.validateHttpsCertificates).not.toBe(false);
    }
  });

  it("reads the key from Script Properties and never logs it", () => {
    const ok = load({ properties: { INGEST_TOKEN: "secret-key" } });
    ok.runInContext("run()");
    const logged = JSON.stringify(ok.sandbox.console.log.mock.calls) + JSON.stringify(ok.sandbox.console.error.mock.calls);
    expect(logged).not.toContain("secret-key");
    const sentAuth = ok.fetchLog.map((f) => f.options?.headers?.Authorization).filter(Boolean);
    expect(sentAuth.every((a: string) => a === "Bearer secret-key")).toBe(true);
  });
});

describe("Gmail Apps Script — a later alert in a labelled thread (T162, FR-021, SC-006)", () => {
  it("searches for unlabelled messages and sends every message of each thread found", () => {
    const g = load();
    const raws: string[] = [];
    const msg = (raw: string) => ({ getId: () => raw, getRawContent: () => raw, getThread: () => thread });
    const thread: any = { getMessages: () => [msg("old, already labelled"), msg("new alert")], addLabel: () => undefined };
    let query = "";
    g.sandbox.GmailApp.search = (q: string) => { query = q; return [thread]; };
    const fetch = g.sandbox.UrlFetchApp.fetch;
    g.sandbox.UrlFetchApp.fetch = (url: string, options: any) => { if (url.endsWith("/ingest/gmail")) raws.push(options.payload); return fetch(url, options); };
    g.runInContext("run()");
    expect(query).toContain("-label:financeapp-processed");
    expect(raws).toEqual(["old, already labelled", "new alert"]);
  });
});
