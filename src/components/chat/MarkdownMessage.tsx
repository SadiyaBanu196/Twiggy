"use client";

import React, { useMemo } from "react";
import {
  isSafeMarkdownUrl,
  isTableSeparatorRow,
  normalizeMarkdownSource,
  splitTableRow,
  unescapeMarkdownEscapes,
} from "@/lib/chat/markdown";

const INLINE_TOKEN_SOURCE =
  "(`[^`]+`|\\[[^\\]]+\\]\\([^)\\s]+(?:\\s+\"[^\"]*\")?\\)|\\*\\*[^*]+\\*\\*|__[^_]+__|~~[^~]+~~|\\*[^*\\n]+\\*|_[^_\\n]+_)";

function renderInline(
  rawText: string,
  keyPrefix: string
): React.ReactNode[] {
  const text = unescapeMarkdownEscapes(rawText);
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  // Use a fresh regex per call so recursive inline parsing cannot reset the
  // outer loop's lastIndex.
  const inlineTokenRe = new RegExp(INLINE_TOKEN_SOURCE, "g");

  while ((match = inlineTokenRe.exec(text)) !== null) {
    if (match.index < lastIndex) {
      inlineTokenRe.lastIndex = lastIndex;
      continue;
    }
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-i${idx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-[var(--muted)] px-1 py-0.5 font-mono text-[0.85em] text-[var(--foreground)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1];
        const url = linkMatch[2];
        if (isSafeMarkdownUrl(url)) {
          nodes.push(
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="font-medium text-[var(--primary)] underline underline-offset-2"
            >
              {renderInline(label, key)}
            </a>
          );
        } else {
          nodes.push(
            <span key={key} className="break-all">
              {renderInline(label, key)}
            </span>
          );
        }
      } else {
        nodes.push(token);
      }
    } else if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={key} className="font-semibold text-[var(--foreground)]">
          {renderInline(token.slice(2, -2), key)}
        </strong>
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(
        <del key={key} className="opacity-75">
          {renderInline(token.slice(2, -2), key)}
        </del>
      );
    } else if (
      (token.startsWith("*") && token.endsWith("*")) ||
      (token.startsWith("_") && token.endsWith("_"))
    ) {
      nodes.push(
        <em key={key}>{renderInline(token.slice(1, -1), key)}</em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function renderParagraphLines(lines: string[], key: string): React.ReactNode {
  return lines.map((line, index) => (
    <React.Fragment key={`${key}-l${index}`}>
      {index > 0 && <br />}
      {renderInline(line, `${key}-l${index}`)}
    </React.Fragment>
  ));
}

function renderTable(
  headers: string[],
  alignments: Array<"left" | "center" | "right">,
  rows: string[][],
  key: string
): React.ReactNode {
  const colCount = Math.max(headers.length, ...rows.map((r) => r.length), 1);
  const normalizedHeaders = Array.from(
    { length: colCount },
    (_, i) => headers[i] ?? ""
  );

  return (
    <div
      key={key}
      role="region"
      aria-label="Markdown table"
      tabIndex={0}
      className="my-2 max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-[var(--border)] bg-[var(--card)]"
    >
      <table className="w-full min-w-[420px] border-collapse text-left text-xs">
        <thead className="bg-[var(--muted)]/70">
          <tr>
            {normalizedHeaders.map((header, colIdx) => (
              <th
                key={`${key}-h${colIdx}`}
                scope="col"
                style={{ textAlign: alignments[colIdx] ?? "left" }}
                className="whitespace-nowrap border-b border-[var(--border)] px-2.5 py-2 font-semibold"
              >
                {renderInline(header, `${key}-h${colIdx}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIdx) => (
            <tr
              key={`${key}-r${rowIdx}`}
              className="border-b border-[var(--border)] last:border-b-0"
            >
              {normalizedHeaders.map((_, colIdx) => (
                <td
                  key={`${key}-r${rowIdx}c${colIdx}`}
                  style={{ textAlign: alignments[colIdx] ?? "left" }}
                  className="max-w-[18rem] whitespace-normal break-words px-2.5 py-2 align-top"
                >
                  {renderInline(row[colIdx] ?? "", `${key}-r${rowIdx}c${colIdx}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line) return false;
  if (/^\s{0,3}```/.test(line)) return true;
  if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
  if (/^\s{0,3}>\s?/.test(line)) return true;
  if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) return true;
  if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) return true;
  if (
    line.includes("|") &&
    index + 1 < lines.length &&
    isTableSeparatorRow(lines[index + 1])
  ) {
    return true;
  }
  return false;
}

function renderMarkdownBlocks(source: string): React.ReactNode[] {
  const lines = normalizeMarkdownSource(source).split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const key = `b${blockKey++}`;

    // Fenced code block
    const fenceMatch = /^\s{0,3}```([^\s`]*)\s*$/.exec(line);
    if (fenceMatch) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s{0,3}```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={key}
          className="my-2 max-w-full overflow-x-auto rounded-xl bg-[var(--muted)] p-3 font-mono text-xs leading-relaxed"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // ATX heading
    const headingMatch = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      const level = Math.min(headingMatch[1].length, 6);
      const content = headingMatch[2];
      const headingClass =
        level <= 2
          ? "mt-3 mb-1 text-base font-semibold first:mt-0"
          : level === 3
            ? "mt-2.5 mb-1 text-sm font-semibold first:mt-0"
            : "mt-2 mb-1 text-xs font-semibold uppercase tracking-wide first:mt-0";
      blocks.push(
        React.createElement(
          `h${level}`,
          { key, className: headingClass },
          renderInline(content, key)
        )
      );
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      blocks.push(
        <hr key={key} className="my-3 border-[var(--border)]" />
      );
      i += 1;
      continue;
    }

    // GFM table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const separatorCells = splitTableRow(lines[i + 1]);
      const alignments = headers.map((_, idx) => {
        const cell = (separatorCells[idx] ?? "").trim();
        if (cell.startsWith(":") && cell.endsWith(":")) return "center";
        if (cell.endsWith(":")) return "right";
        return "left";
      }) as Array<"left" | "center" | "right">;

      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitTableRow(lines[i]);
        rows.push(
          Array.from(
            { length: Math.max(headers.length, cells.length) },
            (_, idx) => cells[idx] ?? ""
          )
        );
        i += 1;
      }
      blocks.push(renderTable(headers, alignments, rows, key));
      continue;
    }

    // Blockquote
    if (/^\s{0,3}>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={key}
          className="my-2 border-l-2 border-[var(--primary)]/50 pl-3 text-[var(--muted-foreground)]"
        >
          {renderParagraphLines(quoteLines, key)}
        </blockquote>
      );
      continue;
    }

    // Lists (flat + visually nested by indentation level)
    const firstListMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (firstListMatch) {
      const ordered = /^\d/.test(firstListMatch[2]);
      const items: Array<{ text: string; level: number }> = [];
      while (i < lines.length) {
        const listMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (!listMatch) break;
        const itemOrdered = /^\d/.test(listMatch[2]);
        if (itemOrdered !== ordered) break;
        const indent = listMatch[1].replace(/\t/g, "  ").length;
        items.push({
          text: listMatch[3],
          level: Math.min(Math.floor(indent / 2), 4),
        });
        i += 1;
      }
      blocks.push(
        React.createElement(
          ordered ? "ol" : "ul",
          {
            key,
            className: ordered
              ? "my-2 list-decimal space-y-1 pl-5"
              : "my-2 list-disc space-y-1 pl-5",
          },
          items.map((item, itemIdx) => (
            <li
              key={`${key}-item${itemIdx}`}
              style={item.level > 0 ? { marginLeft: `${item.level * 1}rem` } : undefined}
              className="leading-relaxed"
            >
              {renderInline(item.text, `${key}-item${itemIdx}`)}
            </li>
          ))
        )
      );
      continue;
    }

    // Paragraph: preserve intentional single line breaks from the assistant.
    const paragraphLines: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
      paragraphLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={key} className="my-1.5 leading-relaxed first:mt-0 last:mb-0">
        {renderParagraphLines(paragraphLines, key)}
      </p>
    );
  }

  return blocks;
}

export const MarkdownMessage = React.memo(function MarkdownMessage({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const content = useMemo(() => renderMarkdownBlocks(text), [text]);

  return (
    <div className={`min-w-0 break-words text-sm ${className ?? ""}`}>
      {content}
    </div>
  );
});
