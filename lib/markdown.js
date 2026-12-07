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

// Each block parser looks at lines[i]. If its block starts there, it returns
// [block, index after the block]; otherwise null. Paragraph always matches.
function fencedCode(lines, i) {
  const fence = fenceMarker(lines[i]);
  if (!fence) return null;
  let j = i + 1;
  while (j < lines.length && !lines[j].trimStart().startsWith(fence)) j += 1;
  return [{ type: "code", text: lines.slice(i + 1, j).join("\n") }, j + 1];
}

function heading(lines, i) {
  const found = parseHeading(lines[i]);
  return found && [{ type: "heading", ...found }, i + 1];
}

function rule(lines, i) {
  return isRule(lines[i]) && [{ type: "rule" }, i + 1];
}

function table(lines, i) {
  if (!startsTable(lines, i)) return null;
  let j = i + 2;
  while (j < lines.length && lines[j].trim() && lines[j].includes("|")) j += 1;
  return [{ type: "table", header: splitRow(lines[i]), rows: lines.slice(i + 2, j).map(splitRow) }, j];
}

function quote(lines, i, depth) {
  let j = i;
  while (j < lines.length && QUOTE.test(lines[j])) j += 1;
  if (j === i) return null;
  const body = lines.slice(i, j).map((line) => line.replace(/^\s*>\s?/, ""));
  return [{ type: "quote", children: parseBlocks(body.join("\n"), depth + 1) }, j];
}

function list(lines, i, depth) {
  const first = LIST_ITEM.exec(lines[i]);
  if (!first) return null;
  const shape = { indent: first[1].length, ordered: /\d/.test(first[2]), contentIndent: first[1].length + first[2].length + 1 };
  const items = [];
  let j = i;
  for (let step = listStep(lines, j, shape); step; step = listStep(lines, ++j, shape)) {
    if ("item" in step) items.push([step.item]);
    else items.at(-1).push(step.line);
  }
  const block = {
    type: "list",
    ordered: shape.ordered,
    start: shape.ordered ? parseInt(first[2], 10) : undefined,
    items: items.map((itemLines) => parseBlocks(itemLines.join("\n"), depth + 1)),
  };
  return [block, j];
}

// What lines[j] adds to a list: a new item, a line of the current item, or
// null when the list has ended.
function listStep(lines, j, { indent, ordered, contentIndent }) {
  const line = lines[j];
  if (line === undefined) return null;
  const item = LIST_ITEM.exec(line);
  if (item && item[1].length <= indent + 1) return /\d/.test(item[2]) === ordered ? { item: item[3] } : null;
  if (line.trim()) {
    const leading = line.length - line.trimStart().length;
    return leading > 0 ? { line: line.slice(Math.min(leading, contentIndent)) } : null;
  }
  // A blank line continues the list only if more of it follows.
  const next = lines[j + 1] ?? "";
  return LIST_ITEM.test(next) || (next.trim() && /^\s\s/.test(next)) ? { line: "" } : null;
}

function paragraph(lines, i) {
  let j = i + 1;
  while (j < lines.length && lines[j].trim() && !startsBlock(lines, j)) j += 1;
  return [{ type: "paragraph", text: lines.slice(i, j).join("\n") }, j];
}

const BLOCK_PARSERS = [fencedCode, heading, rule, table, quote, list, paragraph];

function parseBlocks(source, depth = 0) {
  if (depth > MAX_BLOCK_DEPTH) return [{ type: "paragraph", text: source }];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      i += 1;
      continue;
    }
    const [block, next] = BLOCK_PARSERS.reduce((found, parse) => found || parse(lines, i, depth), null);
    blocks.push(block);
    i = next;
  }
  return blocks;
}

const isSpace = (char) => char === undefined || /\s/.test(char);

// Where `marker` next appears from `from` on, or -1. Markers with no match are
// remembered, so each is searched for once and the scan stays linear.
function closing(text, marker, from, exhausted) {
  if (exhausted.has(marker)) return -1;
  const end = text.indexOf(marker, from);
  if (end === -1) exhausted.add(marker);
  return end;
}

// Each inline parser returns [node or literal text, index after it].
function code(text, i, depth, exhausted) {
  let n = 1;
  while (text[i + n] === "`") n += 1;
  const ticks = "`".repeat(n);
  const end = closing(text, ticks, i + n, exhausted);
  return end > i + n ? [{ type: "code", text: text.slice(i + n, end) }, end + n] : [ticks, i + n];
}

function strong(text, i, depth, exhausted) {
  const marker = text[i].repeat(2);
  const end = isSpace(text[i + 2]) ? -1 : closing(text, marker, i + 2, exhausted);
  if (end > i + 2 && !isSpace(text[end - 1])) {
    return [{ type: "strong", children: parseInline(text.slice(i + 2, end), depth + 1) }, end + 2];
  }
  return [marker, i + 2];
}

function em(text, i, depth, exhausted) {
  const end = isSpace(text[i + 1]) ? -1 : closing(text, "*", i + 1, exhausted);
  const inner = text.slice(i + 1, end);
  if (end !== -1 && inner && !isSpace(text[end - 1]) && !inner.includes("\n")) {
    return [{ type: "em", children: parseInline(inner, depth + 1) }, end + 1];
  }
  return ["*", i + 1];
}

function citeOrLink(text, i, depth) {
  const cite = /^\[(\d{1,2})\]/.exec(text.slice(i, i + 5));
  if (cite) return [{ type: "cite", num: Number(cite[1]) }, i + cite[0].length];

  const labelEnd = text.slice(i + 1, i + 1 + MAX_LINK_TEXT).indexOf("]");
  if (labelEnd === -1 || text[i + 2 + labelEnd] !== "(") return ["[", i + 1];
  const urlStart = i + 3 + labelEnd;
  const urlEnd = text.slice(urlStart, urlStart + MAX_LINK_URL).indexOf(")");
  const label = text.slice(i + 1, i + 1 + labelEnd);
  const href = urlEnd === -1 ? "" : text.slice(urlStart, urlStart + urlEnd).trim();
  if (!href || !label || /\s/.test(href) || label.includes("\n")) return ["[", i + 1];
  return [{ type: "link", href, children: parseInline(label, depth + 1) }, urlStart + urlEnd + 1];
}

function inlineAt(text, i, depth, exhausted) {
  const char = text[i];
  if (char === "`") return code(text, i, depth, exhausted);
  if ((char === "*" || char === "_") && text[i + 1] === char) return strong(text, i, depth, exhausted);
  if (char === "*") return em(text, i, depth, exhausted);
  if (char === "[") return citeOrLink(text, i, depth);
  return [char, i + 1];
}

// `code`, **bold**, __bold__, *italic*, [text](url) and [n] citations.
export function parseInline(text, depth = 0) {
  if (depth > MAX_INLINE_DEPTH) return [text];
  const nodes = [];
  const exhausted = new Set();
  for (let i = 0; i < text.length; ) {
    const [node, next] = inlineAt(text, i, depth, exhausted);
    // Neighbouring plain text joins into one string.
    if (typeof node === "string" && typeof nodes.at(-1) === "string") nodes[nodes.length - 1] += node;
    else nodes.push(node);
    i = next;
  }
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
