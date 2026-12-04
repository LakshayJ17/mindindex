// Parses model answers into plain data for components/chat/Markdown.jsx.
// Answers can be steered by uploaded documents, so parsing is linear-time and
// nesting is capped.

const MAX_INPUT_CHARS = 30_000;
const MAX_BLOCK_DEPTH = 6;
const MAX_INLINE_DEPTH = 4;
const MAX_LINK_TEXT = 500;
const MAX_LINK_URL = 2048;

const LIST_ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+([\s\S]*)$/;
const QUOTE = /^\s*>/;

function fenceMarker(line) {
  const trimmed = line.trimStart();
  const char = trimmed[0];
  if (char !== "`" && char !== "~") return null;
  let n = 0;
  while (trimmed[n] === char) n += 1;
  if (n < 3) return null;
  if (char === "`" && trimmed.indexOf("`", n) !== -1) return null;
  return trimmed.slice(0, n);
}

function parseHeading(line) {
  let level = 0;
  while (line[level] === "#") level += 1;
  if (level === 0 || level > 6 || (line[level] !== " " && line[level] !== "\t")) return null;

  let text = line.slice(level).trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end -= 1;
  if (end === 0) text = "";
  else if (end < text.length && (text[end - 1] === " " || text[end - 1] === "\t")) {
    text = text.slice(0, end).trimEnd();
  }
  return { level, text };
}

function isRule(line) {
  const compact = line.replace(/[ \t]/g, "");
  return compact.length >= 3 && "-*_".includes(compact[0]) && compact === compact[0].repeat(compact.length);
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|")) row = row.slice(0, -1);
  return row.split("|").map((cell) => cell.trim());
}

function isTableDivider(line) {
  if (!line.includes("-")) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

function startsTable(lines, i) {
  return lines[i].includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]);
}

function startsBlock(lines, i) {
  const line = lines[i];
  return (
    fenceMarker(line) !== null ||
    parseHeading(line) !== null ||
    isRule(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line) ||
    startsTable(lines, i)
  );
}

function parseBlocks(source, depth = 0) {
  if (depth > MAX_BLOCK_DEPTH) return [{ type: "paragraph", text: source }];

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = fenceMarker(line);
    if (fence) {
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence)) body.push(lines[i++]);
      i += 1;
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }

    const heading = parseHeading(line);
    if (heading) {
      blocks.push({ type: "heading", ...heading });
      i += 1;
      continue;
    }

    if (isRule(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }

    if (startsTable(lines, i)) {
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) rows.push(splitRow(lines[i++]));
      blocks.push({ type: "table", header, rows });
      continue;
    }

    if (QUOTE.test(line)) {
      const body = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push({ type: "quote", children: parseBlocks(body.join("\n"), depth + 1) });
      continue;
    }

    const first = LIST_ITEM.exec(line);
    if (first) {
      const indent = first[1].length;
      const ordered = /\d/.test(first[2]);
      const contentIndent = indent + first[2].length + 1;
      const items = [];

      while (i < lines.length) {
        const current = lines[i];
        const item = LIST_ITEM.exec(current);
        if (item && item[1].length <= indent + 1) {
          if (/\d/.test(item[2]) !== ordered) break;
          items.push([item[3]]);
          i += 1;
        } else if (current.trim() && /^\s/.test(current) && items.length) {
          const leading = current.length - current.trimStart().length;
          items.at(-1).push(current.slice(Math.min(leading, contentIndent)));
          i += 1;
        } else if (!current.trim()) {
          const next = lines[i + 1] ?? "";
          const continues = LIST_ITEM.test(next) || (next.trim() && /^\s\s/.test(next));
          if (!continues) break;
          items.at(-1).push("");
          i += 1;
        } else {
          break;
        }
      }

      blocks.push({
        type: "list",
        ordered,
        start: ordered ? parseInt(first[2], 10) : undefined,
        items: items.map((itemLines) => parseBlocks(itemLines.join("\n"), depth + 1)),
      });
      continue;
    }

    const body = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) body.push(lines[i++]);
    if (!body.length) body.push(lines[i++]);
    blocks.push({ type: "paragraph", text: body.join("\n") });
  }

  return blocks;
}

const isSpace = (char) => char === undefined || /\s/.test(char);

// `code`, **bold**, __bold__, *italic*, [text](url) and [n] citations. Markers
// with no closing match are remembered so the scan stays linear.
export function parseInline(text, depth = 0) {
  if (depth > MAX_INLINE_DEPTH) return [text];

  const nodes = [];
  const exhausted = new Set();
  let buffer = "";
  let i = 0;

  const flush = () => {
    if (buffer) nodes.push(buffer);
    buffer = "";
  };

  while (i < text.length) {
    const char = text[i];

    if (char === "`") {
      let n = 1;
      while (text[i + n] === "`") n += 1;
      const ticks = "`".repeat(n);
      if (!exhausted.has(ticks)) {
        const end = text.indexOf(ticks, i + n);
        if (end === -1) exhausted.add(ticks);
        else if (end > i + n) {
          flush();
          nodes.push({ type: "code", text: text.slice(i + n, end) });
          i = end + n;
          continue;
        }
      }
      buffer += ticks;
      i += n;
      continue;
    }

    if ((char === "*" || char === "_") && text[i + 1] === char) {
      const marker = char + char;
      if (!isSpace(text[i + 2]) && !exhausted.has(marker)) {
        const end = text.indexOf(marker, i + 2);
        if (end === -1) exhausted.add(marker);
        else if (end > i + 2 && !isSpace(text[end - 1])) {
          flush();
          nodes.push({ type: "strong", children: parseInline(text.slice(i + 2, end), depth + 1) });
          i = end + 2;
          continue;
        }
      }
      buffer += marker;
      i += 2;
      continue;
    }

    if (char === "*") {
      if (!isSpace(text[i + 1]) && !exhausted.has("*")) {
        const end = text.indexOf("*", i + 1);
        if (end === -1) exhausted.add("*");
        else {
          const inner = text.slice(i + 1, end);
          if (inner && !isSpace(text[end - 1]) && !inner.includes("\n")) {
            flush();
            nodes.push({ type: "em", children: parseInline(inner, depth + 1) });
            i = end + 1;
            continue;
          }
        }
      }
      buffer += char;
      i += 1;
      continue;
    }

    if (char === "[") {
      const cite = /^\[(\d{1,2})\]/.exec(text.slice(i, i + 5));
      if (cite) {
        flush();
        nodes.push({ type: "cite", num: Number(cite[1]) });
        i += cite[0].length;
        continue;
      }

      const labelEnd = text.slice(i + 1, i + 1 + MAX_LINK_TEXT).indexOf("]");
      if (labelEnd !== -1 && text[i + 2 + labelEnd] === "(") {
        const urlStart = i + 3 + labelEnd;
        const urlEnd = text.slice(urlStart, urlStart + MAX_LINK_URL).indexOf(")");
        const label = text.slice(i + 1, i + 1 + labelEnd);
        const href = urlEnd === -1 ? "" : text.slice(urlStart, urlStart + urlEnd).trim();
        if (href && label && !/\s/.test(href) && !label.includes("\n")) {
          flush();
          nodes.push({ type: "link", href, children: parseInline(label, depth + 1) });
          i = urlStart + urlEnd + 1;
          continue;
        }
      }
    }

    buffer += char;
    i += 1;
  }

  flush();
  return nodes;
}

// Null means "too large to format"; render as plain text.
export function parseMarkdown(text) {
  if (typeof text !== "string" || text.length > MAX_INPUT_CHARS) return null;
  return parseBlocks(text);
}

// The answer as plain text for the Copy button: no Markdown symbols and no
// citation markers, with lists and tables kept readable.
export function toPlainText(text) {
  const blocks = parseMarkdown(text);
  return blocks ? blocksText(blocks, "", "\n\n").trim() : text;
}

function blocksText(blocks, indent, gap) {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "code":
          return block.text;
        case "rule":
          return "";
        case "quote":
          return blocksText(block.children, indent, gap);
        case "table":
          return [block.header, ...block.rows]
            .map((row) => block.header.map((_, c) => inlineText(parseInline(row[c] ?? "")).trim()).join("\t"))
            .join("\n");
        case "list":
          return block.items
            .map((item, j) => {
              const marker = block.ordered ? `${block.start + j}. ` : "• ";
              return `${indent}${marker}${blocksText(item, `${indent}   `, "\n").trimStart()}`;
            })
            .join("\n");
        default:
          return indent + inlineText(parseInline(block.text)).trim();
      }
    })
    .filter(Boolean)
    .join(gap);
}

function inlineText(nodes) {
  let out = "";
  for (const node of nodes) {
    if (typeof node === "string") out += node;
    // Drop the citation and the space before it: "30 days [1]." → "30 days."
    else if (node.type === "cite") out = out.replace(/[ \t]+$/, "");
    else if (node.type === "code") out += node.text;
    else if (node.type === "link") {
      const label = inlineText(node.children);
      out += label === node.href ? label : `${label} (${node.href})`;
    } else out += inlineText(node.children ?? []);
  }
  return out;
}

export function safeHref(raw) {
  try {
    const url = new URL(raw);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
