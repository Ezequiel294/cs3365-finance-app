import { describe, expect, it } from "vitest";
import {
  ALREADY_DISCONNECTED,
  DELETE_NOW_FAILED,
  DISCONNECT_FAILED,
  DOESNT_HAVE,
  GMAIL_CAN_READ,
  GMAIL_RETENTION,
  MANUAL_CAN_READ,
  MANUAL_KEEPS,
  STATEMENT_CAN_READ,
  STATEMENT_KEEPS,
  SUBTITLE,
  deleteNowConsequence,
  deleteNowToast,
  disconnectConsequence,
  disconnectToast,
  heldLine,
  keyLine,
  pastConnectionLine,
  showsDeleteNow,
} from "./access-labels";

// 006 T013: every line of contracts/api.md "Wording" (research R7).
describe("Connections page wording (S1.1–S1.3, FR-001–FR-005, FR-012)", () => {
  it("gives the subtitle and the fixed lines of each way in", () => {
    expect(SUBTITLE).toBe("Everything that can bring data into the app, what it keeps, and how to stop it.");
    expect(GMAIL_CAN_READ).toBe("Reads only the BAC and Banco Nacional alert emails your script forwards, and has access until you disconnect. It never sees your Gmail or bank password.");
    expect(GMAIL_RETENTION).toBe("Each email is deleted 30 days after it arrives. Transactions recorded from it stay.");
    expect(STATEMENT_CAN_READ).toBe("Reads only the statement files you choose. It has no access to your bank.");
    expect(STATEMENT_KEEPS).toBe("Each file is deleted 30 days after you upload it. Transactions recorded from it stay.");
    expect(MANUAL_CAN_READ).toBe("Only what you type.");
    expect(MANUAL_KEEPS).toBe("The transactions you save, until you delete them.");
    expect(DOESNT_HAVE).toEqual([
      "No bank account is linked.",
      "No bank or email password is stored.",
      "Nothing is shared with anyone else.",
      "No transaction data is sent to any other company.",
    ]);
  });

  it("shows only the key's prefix (FR-003, SC-005)", () => {
    expect(keyLine("abc123")).toBe("Key •••• abc123");
  });

  it("gives the held line for 1, 14, 0, and a failed count, in Costa Rica's date (S1.2, FR-003)", () => {
    expect(heldLine({ count: 1, oldestReceivedAt: "2026-11-04T15:00:00.000Z" })).toBe("Holds 1 alert email, the oldest from Nov 4.");
    expect(heldLine({ count: 14, oldestReceivedAt: "2026-11-04T15:00:00.000Z" })).toBe("Holds 14 alert emails, the oldest from Nov 4.");
    // 01:00 UTC on Nov 5 is still Nov 4 in Costa Rica (UTC−6).
    expect(heldLine({ count: 2, oldestReceivedAt: "2026-11-05T01:00:00.000Z" })).toBe("Holds 2 alert emails, the oldest from Nov 4.");
    expect(heldLine({ count: 0 })).toBe("Holds no alert emails.");
    expect(heldLine({ count: 0, entries: 0 })).toBe("Holds no alert emails.");
    expect(heldLine({ count: 0, entries: 1 })).toBe("Holds no alert emails. 1 entry is still listed under Emails not understood.");
    expect(heldLine({ count: 0, entries: 3 })).toBe("Holds no alert emails. 3 entries are still listed under Emails not understood.");
    expect(heldLine({ count: 2, oldestReceivedAt: "2026-11-04T15:00:00.000Z", entries: 2 })).toBe("Holds 2 alert emails, the oldest from Nov 4.");
    expect(heldLine(undefined)).toBe("The number of alert emails held couldn't be checked. Disconnecting still deletes all of them.");
  });

  it("writes a past connection with its key prefix and its disconnection date", () => {
    expect(pastConnectionLine("abc123", "2026-12-03T20:00:00.000Z")).toBe("•••• abc123 · Disconnected Dec 3");
    expect(pastConnectionLine("abc123", "2026-12-04T03:00:00.000Z")).toBe("•••• abc123 · Disconnected Dec 3");
  });
});

describe("Disconnect and Delete them now (S1.4, S1.5, S1.9, FR-006, FR-007a)", () => {
  it("states the count in the Disconnect consequence, for 14, 1, 0, and a failed count", () => {
    expect(disconnectConsequence(14)).toBe("New bank emails will stop arriving. 14 alert emails the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay.");
    expect(disconnectConsequence(1)).toBe("New bank emails will stop arriving. 1 alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay.");
    expect(disconnectConsequence(0)).toBe("New bank emails will stop arriving. The app holds no alert emails, so none will be deleted. Your transactions, statement import, and manual entry stay.");
    expect(disconnectConsequence(undefined)).toBe("New bank emails will stop arriving. Every alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay.");
  });

  it("gives the Delete them now consequence with and without a connection, and for a failed count", () => {
    expect(deleteNowConsequence({ count: 0, entries: 1 }, false)).toBe("The 1 entry left under Emails not understood will be deleted. Your transactions stay.");
    expect(deleteNowConsequence({ count: 0, entries: 2 }, true)).toBe("The 2 entries left under Emails not understood will be deleted. Your transactions stay, and your Gmail connection keeps working.");
    expect(deleteNowConsequence({ count: 14, entries: 3 }, false)).toBe("14 alert emails will be deleted, including any waiting under Emails not understood. Your transactions stay.");
    expect(deleteNowConsequence({ count: 1 }, true)).toBe("1 alert email will be deleted, including any waiting under Emails not understood. Your transactions stay, and your Gmail connection keeps working.");
    expect(deleteNowConsequence(undefined, false)).toBe("Every alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions stay.");
    expect(deleteNowConsequence(undefined, true)).toBe("Every alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions stay, and your Gmail connection keeps working.");
  });

  it("gives the toast after Disconnect for left = 0, > 0, and null", () => {
    expect(disconnectToast({ deleted: 14, left: 0 })).toBe("Disconnected. 14 alert emails deleted.");
    expect(disconnectToast({ deleted: 1, left: 0 })).toBe("Disconnected. 1 alert email deleted.");
    expect(disconnectToast({ deleted: 12, left: 2 })).toBe("Disconnected. 2 alert emails could not be deleted. Delete them from this page.");
    expect(disconnectToast({ deleted: 13, left: 1 })).toBe("Disconnected. 1 alert email could not be deleted. Delete them from this page.");
    expect(disconnectToast({ deleted: 0, left: null })).toBe("Disconnected. Some alert emails may not have been deleted. Check this page.");
  });

  it("gives the failed and already-disconnected toasts", () => {
    expect(DISCONNECT_FAILED).toBe("Couldn't disconnect. The connection is still active. Try again.");
    expect(ALREADY_DISCONNECTED).toBe("This connection was already disconnected.");
  });

  it("gives the toast after Delete them now", () => {
    expect(deleteNowToast({ deleted: 3, left: 0 })).toBe("3 alert emails deleted.");
    expect(deleteNowToast({ deleted: 1, left: 0 })).toBe("1 alert email deleted.");
    expect(deleteNowToast({ deleted: 1, left: 2 })).toBe("2 alert emails could not be deleted. Try again.");
    expect(DELETE_NOW_FAILED).toBe("Couldn't delete the alert emails. Try again.");
  });

  it("shows Delete them now exactly when emails are held or the count failed (FR-007a, EC: count unavailable)", () => {
    expect(showsDeleteNow({ count: 1 })).toBe(true);
    expect(showsDeleteNow({ count: 14, entries: 0 })).toBe(true);
    expect(showsDeleteNow({ count: 0 })).toBe(false);
    expect(showsDeleteNow({ count: 0, entries: 0 })).toBe(false);
    expect(showsDeleteNow(undefined)).toBe(true);
  });

  it("keeps Delete them now while only entries are left (006 T032)", () => {
    expect(showsDeleteNow({ count: 0, entries: 1 })).toBe(true);
  });
});
