const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => {
      const lower = String(name).toLowerCase();
      if (ENTITIES[lower]) return ENTITIES[lower];
      const named: Record<string, string> = { iacute: "í", aacute: "á", eacute: "é", oacute: "ó", uacute: "ú", ntilde: "ñ", Aacute: "Á" };
      return named[name] ?? named[lower] ?? m;
    });
}

/** HTML to one line of text (bank-formats.md §6 step 2). */
export const HtmlText = {
  toText(html: string): string {
    return decodeEntities(
      html
        .replace(/<head[\s\S]*?<\/head>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<[^>]+>/g, " "),
    )
      .replace(/\s+/g, " ")
      .trim();
  },
};
