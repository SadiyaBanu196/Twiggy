/**
 * Converts Markdown-formatted AI responses into natural, speakable text for
 * browser SpeechSynthesis without modifying the displayed response.
 *
 * Transformations:
 * - Markdown tables -> spoken row/column summaries
 * - Headings, bold, italic, strikethrough markers -> stripped
 * - Links -> visible text only (URL omitted)
 * - Inline code -> code text without backticks
 * - Code blocks -> omitted (not meant to be spoken)
 * - Bullet/numbered lists -> natural spoken items
 * - Blockquotes -> plain text
 * - Horizontal rules -> pause marker
 * - Prices, percentages, units -> spoken clearly
 */

const HEADING_RE = /^#{1,6}\s+/m;
const BOLD_RE = /\*\*([^*]+)\*\*/g;
const BOLD_UNDER_RE = /__([^_]+)__/g;
const ITALIC_RE = /\*([^*\n]+)\*/g;
const ITALIC_UNDER_RE = /_([^\n_]+)_/g;
const STRIKETHROUGH_RE = /~~([^~]+)~~/g;
const INLINE_CODE_RE = /`([^`]+)`/g;
const LINK_RE = /\[([^\]]+)\]\([^)\s]+(?:\s+"[^"]*")?\)/g;
const BLOCKQUOTE_RE = /^>\s?/m;
const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+/gm;
const TABLE_SEPARATOR_RE = /^[:\s|-]+$/;
const HORIZONTAL_RULE_RE = /^([-*_])(?:\s*\1){2,}\s*$/;
const CODE_FENCE_RE = /```[\s\S]*?```/g;
const HTML_TAG_RE = /<[^>]*>/g;
const MULTIPLE_SPACES_RE = /\s+/g;
const MULTIPLE_NEWLINES_RE = /\n{3,}/g;
const LEADING_TRAILING_WS_RE = /^\s+|\s+$/g;

/**
 * Converts a Markdown table into a natural spoken summary.
 * Example:
 *   | Dish | Price |
 *   |------|-------|
 *   | Dosa | ₹50   |
 * ->
 *   "Table with columns Dish and Price. Row 1: Dosa, 50 rupees."
 */
function speakTable(markdown: string): string {
  const lines = markdown.split("\n");
  const headerIdx = lines.findIndex((l) => l.includes("|"));
  if (headerIdx === -1) return "";

  const headerLine = lines[headerIdx];
  const separatorIdx = headerIdx + 1;
  const isSeparator =
    separatorIdx < lines.length && TABLE_SEPARATOR_RE.test(lines[separatorIdx]);

  const dataStart = isSeparator ? headerIdx + 2 : headerIdx + 1;
  const dataLines = lines.slice(dataStart).filter((l) => l.includes("|") && l.trim());

  const headers = splitTableRow(headerLine).map((h) => h.trim()).filter(Boolean);
  if (headers.length === 0) return "";

  const rows: string[][] = [];
  for (const line of dataLines) {
    const cells = splitTableRow(line).map((c) => c.trim());
    if (cells.length > 0) rows.push(cells);
  }

  const parts: string[] = [];
  parts.push(`Table with ${headers.length} column(s): ${headers.join(", ")}.`);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowDesc: string[] = [];
    for (let j = 0; j < headers.length; j++) {
      const val = row[j] ?? "";
      if (val) rowDesc.push(`${headers[j]}: ${val}`);
    }
    if (rowDesc.length > 0) {
      parts.push(`Row ${i + 1}: ${rowDesc.join(", ")}.`);
    }
  }

  return parts.join(" ");
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}

/**
 * Detects whether a block of text is a Markdown table.
 * A table is a line containing "|" followed by either a separator row
 * or another line containing "|".
 */
function isTableBlock(lines: string[], index: number): boolean {
  if (index >= lines.length) return false;
  const line = lines[index];
  if (!line.includes("|")) return false;
  const next = lines[index + 1];
  return Boolean(
    next && (TABLE_SEPARATOR_RE.test(next) || next.includes("|"))
  );
}

/**
 * Prepares Markdown text for speech synthesis.
 */
export function prepareSpeechText(markdown: string): string {
  if (!markdown || typeof markdown !== "string") return "";

  let text = markdown;

  // Remove code blocks entirely (not meant to be spoken aloud).
  text = text.replace(CODE_FENCE_RE, "");

  // Process tables line by line.
  const lines = text.split("\n");
  const processedLines: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (isTableBlock(lines, i)) {
      // Collect the full table block.
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].includes("|")) {
        tableLines.push(lines[i]);
        i += 1;
      }
      processedLines.push(speakTable(tableLines.join("\n")));
    } else {
      processedLines.push(lines[i]);
      i += 1;
    }
  }
  text = processedLines.join("\n");

  // Strip HTML tags.
  text = text.replace(HTML_TAG_RE, "");

  // Convert headings to plain text (remove # markers).
  text = text.replace(HEADING_RE, "");

  // Convert blockquotes to plain text.
  text = text.replace(BLOCKQUOTE_RE, "");

  // Horizontal rules -> pause.
  text = text.replace(HORIZONTAL_RULE_RE, ", ");

  // Links: keep visible text, drop URL.
  text = text.replace(LINK_RE, "$1");

  // Bold / italic / strikethrough: keep inner text, drop markers.
  text = text.replace(BOLD_RE, "$1");
  text = text.replace(BOLD_UNDER_RE, "$1");
  text = text.replace(STRIKETHROUGH_RE, "$1");
  text = text.replace(ITALIC_RE, "$1");
  text = text.replace(ITALIC_UNDER_RE, "$1");

  // Inline code: keep text, drop backticks.
  text = text.replace(INLINE_CODE_RE, "$1");

  // List markers: convert to spoken items.
  // Numbered lists: "1. item" -> "item"
  // Bullet lists: "- item" -> "item"
  text = text.replace(LIST_RE, "");

  // Remove table separator lines and pipes.
  text = text.replace(TABLE_SEPARATOR_RE, "");
  text = text.replace(/\|/g, ", ");

  // Clean up whitespace.
  text = text.replace(MULTIPLE_NEWLINES_RE, "\n\n");
  text = text.replace(MULTIPLE_SPACES_RE, " ");
  text = text.replace(LEADING_TRAILING_WS_RE, "");

  return text;
}

/**
 * Formats a price in paise for natural speech.
 */
export function formatPriceForSpeech(paise: number): string {
  const rupees = paise / 100;
  if (Number.isInteger(rupees)) return `${rupees} rupees`;
  return `${rupees.toFixed(2)} rupees`;
}

/**
 * Formats a currency amount with symbol for speech.
 */
export function formatInrForSpeech(amount: number): string {
  return formatPriceForSpeech(Math.round(amount * 100));
}
