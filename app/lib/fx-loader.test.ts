import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 005 T023: the server-only rate read with its 2-second limit (S2.7, FR-012, SC-006; research R3).
const get = vi.fn();
vi.mock("./server-api", () => ({ api: async () => ({ client: { get }, token: "id-token" }) }));
const { latestRate } = await import("./fx-loader");

const RATE = { rateText: "510.95", rateDate: "2026-12-02", source: "BCCR buy rate", obtainedAt: "2026-12-02T14:00:00.000Z" };

beforeEach(() => {
  get.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("latestRate (app/lib/fx-loader)", () => {
  it("returns the route's rate, asked with the user's token", async () => {
    get.mockResolvedValue({ ok: true, status: 200, data: { rate: RATE } });
    expect(await latestRate()).toEqual(RATE);
    expect(get.mock.calls[0][0]).toBe("/api/fx/rate");
    expect(get.mock.calls[0][1]).toBe("id-token");
  });

  it("returns null when the route holds no rate or the call fails", async () => {
    get.mockResolvedValue({ ok: true, status: 200, data: { rate: null } });
    expect(await latestRate()).toBeNull();
    get.mockResolvedValue({ ok: false, status: 500, code: "INTERNAL", message: "x" });
    expect(await latestRate()).toBeNull();
    get.mockRejectedValue(new Error("network"));
    expect(await latestRate()).toBeNull();
  });

  it("returns null when the route has not answered after 2 s, and aborts the call", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    get.mockImplementation((_path: string, _token: string, init?: { signal?: AbortSignal }) => {
      signal = init?.signal;
      return new Promise(() => {});
    });
    let settled: unknown = "pending";
    const p = latestRate().then((r) => (settled = r));
    await vi.advanceTimersByTimeAsync(1999);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(settled).toBeNull();
    expect(signal?.aborted).toBe(true);
  });
});
