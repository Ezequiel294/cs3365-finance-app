import { describe, expect, it } from "vitest";
import { HtmlText } from "../../../src/ingest/html-text";

describe("HtmlText.toText (bank-formats.md §6)", () => {
  it("removes head, style, and comments and collapses whitespace", () => {
    const html = `<head><title>x</title></head><style>.a{}</style><!--[if mso]>hidden<![endif]--><p>Comercio:   FM ESC</p>`;
    expect(HtmlText.toText(html)).toBe("Comercio: FM ESC");
  });

  it("decodes entities", () => {
    expect(HtmlText.toText("<p>Ciudad y pa&iacute;s: SAN JOSE &amp; m&#225;s</p>")).toBe("Ciudad y país: SAN JOSE & más");
  });
});
