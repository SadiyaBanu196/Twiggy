const MARKDOWN_ESCAPE_RE = /\\([\\`*_{}\[\]()#+\-.!|>~])/g;
const UNTRUSTED_TAG_RE =
  /<\/?untrusted_catalog_data(?:\s+field="[^"]*")?\s*>/gi;

/**
 * Converts model-emitted markdown escapes (e.g. `\*\*bold\*\*`, `\# heading`,
 * `\| cell`) into their normal markdown characters without touching HTML.
 */
export function unescapeMarkdownEscapes(text: string): string {
  if (!text) return "";
  return text.replace(MARKDOWN_ESCAPE_RE, "$1");
}

/**
 * Removes structural prompt-injection delimiters from tool output before
 * displaying catalog labels in the UI. React still escapes all text nodes.
 */
export function stripUntrustedCatalogTags(text: string): string {
  if (!text) return "";
  return text.replace(UNTRUSTED_TAG_RE, "").trim();
}

export function normalizeMarkdownSource(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

export function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) {
    // Do not strip an escaped trailing pipe (handled below as cell text).
    const backslashes = trimmed.match(/\\+$/)?.[0].length ?? 0;
    if (backslashes % 2 === 0) trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === "\\" && trimmed[i + 1] === "|") {
      current += "\\|";
      i += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

export function isTableSeparatorRow(line: string): boolean {
  if (!line.includes("-")) return false;
  const cells = splitTableRow(line);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

export function isSafeMarkdownUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!url) return false;
  if (url.startsWith("/") || url.startsWith("#")) return true;
  return /^(https?:|mailto:)/i.test(url);
}
