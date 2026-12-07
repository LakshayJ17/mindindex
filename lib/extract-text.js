import { inflateRawSync, inflateSync } from "node:zlib";
import { cleanText } from "./constants.js";

// Its message is safe to show to the person uploading.
export class ExtractionError extends Error {
  constructor(message) {
    super(message);
    this.name = "ExtractionError";
  }
}

const MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 5000;
const MAX_PDF_PAGES = 500;
const PDF_TIME_BUDGET_MS = 20_000;
const MAX_TEXT_CHARS = 2_000_000;

const TOO_MUCH_TEXT =
  "This file has more text than we can index at once. Try splitting it into smaller files.";

// Returns sections like `{ text, page }` or `{ text, slide }` so answers can cite
// their location. Keep every step linear-time: the input is untrusted.
export async function extractSections(bytes, extension) {
  checkSignature(bytes, extension);

  const extract = EXTRACTORS[extension];
  if (!extract) throw new ExtractionError("This file type isn't supported.");
  const sections = await extract(bytes);

  const cleaned = [];
  let total = 0;
  for (const section of sections) {
    const text = tidyText(section.text);
    if (!text) continue;
    total += text.length;
    if (total > MAX_TEXT_CHARS) throw new ExtractionError(TOO_MUCH_TEXT);
    cleaned.push({ ...section, text });
  }
  return cleaned;
}

const asBuffer = (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const plainText = (bytes) => [{ text: decodeText(bytes) }];
const EXTRACTORS = {
  ".pdf": extractPdf,
  ".docx": extractDocx,
  ".pptx": extractPptx,
  ".txt": plainText,
  ".md": plainText,
  ".mdx": plainText,
};

// The extension and browser MIME type are only claims; check the bytes match.
// PDF allows a little junk before its header, so look in the first 1 KB.
const isZip = (buf) => buf.subarray(0, 4).equals(Buffer.from("PK\x03\x04", "latin1")); // .docx and .pptx
const SIGNATURES = {
  ".pdf": (buf) => buf.subarray(0, 1024 + 5).includes("%PDF-"),
  ".docx": isZip,
  ".pptx": isZip,
};

function checkSignature(bytes, extension) {
  const matches = SIGNATURES[extension] ?? (() => true);
  if (!matches(asBuffer(bytes))) {
    throw new ExtractionError(`This file's contents don't match its ${extension} extension.`);
  }
}

function tidyText(text) {
  return cleanText(String(text ?? "").replace(/\r\n?/g, "\n"))
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeText(bytes) {
  let text = new TextDecoder("utf-8").decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const sample = text.slice(0, 8192);
  const replacementChars = sample.split("�").length - 1;
  if (sample.includes("\u0000") || replacementChars > sample.length * 0.05) {
    throw new ExtractionError("This doesn't look like a plain-text file.");
  }
  return text;
}

// pdf.js grows a stream's buffer with no ceiling while decoding it, so a few
// kilobytes of PDF can expand to gigabytes inside one call and crash the
// server. Before pdf.js sees the file, decode every stream here, layer by
// layer, against a total budget. Encrypted PDFs and the LZW and RunLength
// filters can't be checked this way, so they're refused.
const PDF_MAX_DECODED_BYTES = 100 * 1024 * 1024;
const PDF_CHECK_BUDGET_MS = 5_000;
const PDF_MAX_LAYERS = 8;
const UNCHECKED_FILTERS = /\/(LZWDecode|RunLengthDecode)\b/;
const PDF_TOO_BIG = "This PDF expands to more data than we can process.";
const PDF_ENCRYPTED =
  "This PDF is encrypted. Save an unprotected copy (for example with Print to PDF) and upload that.";
const PDF_OLD_FORMAT =
  "This PDF uses an older compression format we can't read. Re-save it as a new PDF and try again.";
const PDF_TOO_SLOW = "This PDF took too long to check. Try re-saving it or splitting it into smaller files.";

function checkPdfStreams(bytes) {
  const buf = asBuffer(bytes);
  if (buf.includes("/Encrypt")) throw new ExtractionError(PDF_ENCRYPTED);
  checkFilters(buf);

  const deadline = Date.now() + PDF_CHECK_BUDGET_MS;
  const budget = { left: PDF_MAX_DECODED_BYTES };
  for (let at = buf.indexOf("stream"); at !== -1; at = buf.indexOf("stream", at + 6)) {
    if (Date.now() > deadline) throw new ExtractionError(PDF_TOO_SLOW);
    const start = streamStart(buf, at);
    if (start !== -1) decodeAllLayers(buf.subarray(start), budget);
  }
}

const checkFilters = (buf) => {
  if (UNCHECKED_FILTERS.test(buf.toString("latin1"))) throw new ExtractionError(PDF_OLD_FORMAT);
};

// Where the data of the "stream" keyword at `at` starts, or -1 if it's really
// "endstream" or ordinary text. Stream data follows CRLF or LF.
function streamStart(buf, at) {
  if (at >= 3 && buf.toString("latin1", at - 3, at) === "end") return -1;
  let start = at + 6;
  if (buf[start] === 0x0d) start++;
  if (buf[start] === 0x0a) return start + 1;
  return buf[start - 1] === 0x0d ? start : -1;
}

// Decode until a layer fails. Filter names aren't trusted (they can be indirect
// or out of view), and decoding too much is harmless. Object streams can hide
// filter names, so check what comes out too.
function decodeAllLayers(data, budget) {
  for (let layer = 0; layer < PDF_MAX_LAYERS && data; layer++) {
    data = decodeLayer(data, budget);
    if (data) checkFilters(data);
  }
}

// One Flate, ASCIIHex or ASCII85 layer, or null if the data is none of them.
// The input may run past the stream's end: zlib stops at its own end marker
// and the ASCII decoders stop at theirs.
function decodeLayer(data, budget) {
  let out = null;
  try {
    out = inflateSync(data, { maxOutputLength: Math.max(1, budget.left) });
  } catch (err) {
    if (err?.code === "ERR_BUFFER_TOO_LARGE") throw new ExtractionError(PDF_TOO_BIG);
    out = decodeAscii(data);
  }
  if (!out || out.length < 2) return null;
  budget.left -= out.length;
  if (budget.left < 0) throw new ExtractionError(PDF_TOO_BIG);
  return out;
}

function decodeAscii(data) {
  if (looksLike(data, /^[0-9a-fA-F\s]$/)) return decodeAsciiHex(data);
  return looksLike(data, /^[!-uz\s]$/) ? decodeAscii85(data) : null;
}

function looksLike(data, charPattern) {
  const head = data.toString("latin1", 0, Math.min(data.length, 32));
  return head.length > 0 && [...head].every((c) => charPattern.test(c));
}

function decodeAsciiHex(data) {
  const out = [];
  let high = -1;
  for (const byte of data) {
    if (byte === 0x3e) break; // ">"
    if (byte <= 0x20) continue;
    const digit = Number.parseInt(String.fromCharCode(byte), 16);
    if (Number.isNaN(digit)) break;
    if (high < 0) high = digit;
    else {
      out.push(high * 16 + digit);
      high = -1;
    }
  }
  if (high >= 0) out.push(high * 16);
  return Buffer.from(out);
}

function decodeAscii85(data) {
  const out = [];
  let group = [];
  const flush = (n) => {
    let value = 0;
    for (let i = 0; i < 5; i++) value = value * 85 + (group[i] ?? 84);
    for (let i = 0; i < n; i++) out.push((value >>> (24 - 8 * i)) & 0xff);
    group = [];
  };
  for (const byte of data) {
    if (byte === 0x7e) break; // "~>"
    if (byte <= 0x20) continue;
    if (byte === 0x7a && group.length === 0) {
      out.push(0, 0, 0, 0); // "z"
      continue;
    }
    if (byte < 0x21 || byte > 0x75) break;
    group.push(byte - 0x21);
    if (group.length === 5) flush(4);
  }
  if (group.length > 1) flush(group.length - 1);
  return Buffer.from(out);
}

const PDF_DAMAGED = "We couldn't read this PDF. It may be damaged.";

async function extractPdf(bytes) {
  checkPdfStreams(bytes);
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes, { isEvalSupported: false, disableFontFace: true, verbosity: 0 }).catch(
    (err) => {
      throw new ExtractionError(
        err?.name === "PasswordException"
          ? "This PDF is password-protected. Remove the password and try again."
          : PDF_DAMAGED
      );
    }
  );
  try {
    return await readPages(pdf);
  } catch (err) {
    throw err instanceof ExtractionError ? err : new ExtractionError(PDF_DAMAGED);
  } finally {
    await pdf.destroy?.();
  }
}

// Page by page, so a hostile file hits the time and size limits early.
async function readPages(pdf) {
  if (pdf.numPages > MAX_PDF_PAGES) throw new ExtractionError(`PDFs can have at most ${MAX_PDF_PAGES} pages.`);
  const deadline = Date.now() + PDF_TIME_BUDGET_MS;
  const pages = [];
  let total = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    if (Date.now() > deadline) {
      throw new ExtractionError("This PDF took too long to read. Try a smaller or simpler file.");
    }
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    page.cleanup?.();
    const text = content.items
      .filter((item) => typeof item.str === "string")
      .map((item) => (item.hasEOL ? `${item.str}\n` : item.str))
      .join("");
    total += text.length;
    if (total > MAX_TEXT_CHARS) throw new ExtractionError(TOO_MUCH_TEXT);
    pages.push({ text, page: n });
  }
  return pages;
}

// A small ZIP reader for DOCX and PPTX. It reads the central directory itself
// so it can refuse the tricks zip bombs rely on: duplicate names, entries that
// share or overlap compressed data, encryption and ZIP64. Each wanted entry is
// inflated by zlib with a hard cap on real output (its declared size, within a
// total budget), so decompression stops the moment a file lies about its size.
const ZIP_CENTRAL = 0x02014b50;
const ZIP_LOCAL = 0x04034b50;
const ARCHIVE_TOO_BIG = "This file expands to more data than we can process.";
const ARCHIVE_DAMAGED = "We couldn't open this file. It may be damaged.";

const ARCHIVE_ENCRYPTED = "This file is encrypted. Save an unprotected copy and upload that.";

function fail(message = ARCHIVE_DAMAGED) {
  throw new ExtractionError(message);
}

function openArchive(bytes, wanted) {
  const buf = asBuffer(bytes);
  const dir = directory(buf);
  let budget = MAX_UNCOMPRESSED_BYTES;
  const ranges = [];
  const files = {};
  // Each wanted entry's data must sit in its own range before the directory.
  for (const entry of entries(buf, dir, wanted)) {
    const [local, start, end] = entryRange(buf, entry, dir.cdOffset);
    if (ranges.some(([s, e]) => start < e && s < end)) fail();
    ranges.push([local, end]);
    if (entry.size > budget) fail(ARCHIVE_TOO_BIG);
    budget -= entry.size;
    files[entry.name] = entryData(buf.subarray(start, end), entry);
  }
  return files;
}

// End of central directory: the last 22 bytes, plus up to 64 KB of comment.
function directory(buf) {
  if (buf.length < 22) fail();
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]), buf.length - 22);
  if (eocd < 0 || eocd < buf.length - 22 - 0xffff) fail();
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt16LE(eocd + 4) !== 0 || count === 0xffff || cdOffset === 0xffffffff) fail(); // multi-disk or ZIP64
  if (count > MAX_ARCHIVE_ENTRIES) fail(ARCHIVE_TOO_BIG);
  if (cdOffset + cdSize > eocd) fail();
  return { eocd, count, cdOffset };
}

// The wanted entries from the central directory. Duplicate names are refused
// across all entries, wanted or not.
function entries(buf, { eocd, count, cdOffset }, wanted) {
  const names = new Set();
  const picked = [];
  let at = cdOffset;
  for (let n = 0; n < count; n++) {
    if (at + 46 > eocd || buf.readUInt32LE(at) !== ZIP_CENTRAL) fail();
    const nameLength = buf.readUInt16LE(at + 28);
    const entry = {
      flags: buf.readUInt16LE(at + 8),
      method: buf.readUInt16LE(at + 10),
      compressed: buf.readUInt32LE(at + 20),
      size: buf.readUInt32LE(at + 24),
      localOffset: buf.readUInt32LE(at + 42),
      name: buf.toString("utf8", at + 46, at + 46 + nameLength),
    };
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (names.has(entry.name)) fail();
    names.add(entry.name);
    if (wanted(entry.name)) picked.push(checkEntry(entry));
  }
  return picked;
}

function checkEntry(entry) {
  if (entry.flags & 0x1) fail(ARCHIVE_ENCRYPTED);
  if (entry.method !== 0 && entry.method !== 8) fail();
  return entry;
}

// [local header offset, data start, data end], checked to sit before the directory.
function entryRange(buf, entry, cdOffset) {
  const local = entry.localOffset;
  if (local + 30 > cdOffset || buf.readUInt32LE(local) !== ZIP_LOCAL) fail();
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const end = start + entry.compressed;
  if (end > cdOffset) fail();
  return [local, start, end];
}

// Stored data must already be its declared size; deflated data is inflated
// with a hard cap at that size, so a lying entry stops immediately.
function entryData(data, entry) {
  if (entry.method === 0) return entry.compressed === entry.size ? data : fail();
  let out;
  try {
    out = inflateRawSync(data, { maxOutputLength: Math.max(1, entry.size) });
  } catch (err) {
    fail(err?.code === "ERR_BUFFER_TOO_LARGE" ? ARCHIVE_TOO_BIG : ARCHIVE_DAMAGED);
  }
  if (out.length !== entry.size) fail();
  return out;
}

const utf8 = (bytes) => asBuffer(bytes).toString("utf8");

function extractDocx(bytes) {
  const files = openArchive(bytes, (name) => name === "word/document.xml");
  const xml = files["word/document.xml"];
  if (!xml) throw new ExtractionError("This doesn't look like a Word document.");

  const paragraphs = utf8(xml)
    .replace(/<w:tab\b[^<>]*\/>/g, "<w:t>\t</w:t>")
    .split(/<\/w:p>|<w:br\b[^<>]*\/>|<w:cr\b[^<>]*\/>/)
    .map((segment) => textRuns(segment, "w").trim())
    .filter(Boolean);

  return [{ text: paragraphs.join("\n\n") }];
}

const SLIDE_PATH = /^ppt\/slides\/slide(\d+)\.xml$/;

function extractPptx(bytes) {
  const files = openArchive(
    bytes,
    (name) =>
      SLIDE_PATH.test(name) ||
      name === "ppt/presentation.xml" ||
      name === "ppt/_rels/presentation.xml.rels"
  );

  const slidePaths = Object.keys(files).filter((name) => SLIDE_PATH.test(name));
  if (slidePaths.length === 0) throw new ExtractionError("This doesn't look like a PowerPoint file.");

  const ordered = presentationOrder(files).filter((path) => files[path]);
  const order = ordered.length
    ? ordered
    : slidePaths.sort((a, b) => Number(SLIDE_PATH.exec(a)[1]) - Number(SLIDE_PATH.exec(b)[1]));

  return order.map((path, i) => ({
    text: utf8(files[path])
      .split(/<\/a:p>|<a:br\b[^<>]*\/>/)
      .map((segment) => textRuns(segment, "a").trim())
      .filter(Boolean)
      .join("\n"),
    slide: i + 1,
  }));
}

// Slide order lives in presentation.xml, not in the slide file names.
function presentationOrder(files) {
  const presentation = files["ppt/presentation.xml"];
  const rels = files["ppt/_rels/presentation.xml.rels"];
  if (!presentation || !rels) return [];

  const targets = new Map();
  for (const [tag] of utf8(rels).matchAll(/<Relationship\b[^<>]*>/g)) {
    const id = /\bId="([^"<>]*)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"<>]*)"/.exec(tag)?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?(ppt\/)?/, "ppt/"));
  }

  const order = [];
  for (const [tag] of utf8(presentation).matchAll(/<p:sldId\b[^<>]*>/g)) {
    const relId = /\br:id="([^"<>]*)"/.exec(tag)?.[1];
    const target = relId && targets.get(relId);
    if (target) order.push(target);
  }
  return order;
}

function textRuns(segment, prefix) {
  const open = `<${prefix}:t`;
  const close = `</${prefix}:t>`;
  let out = "";
  let i = 0;
  while ((i = segment.indexOf(open, i)) !== -1) {
    const next = segment[i + open.length];
    // Skip lookalike tags such as <a:tbl>, <w:tc>, <w:tab>.
    if (next !== ">" && next !== " ") {
      i += open.length;
      continue;
    }
    const tagEnd = segment.indexOf(">", i);
    if (tagEnd === -1) break;
    if (segment[tagEnd - 1] === "/") {
      i = tagEnd + 1;
      continue;
    }
    const end = segment.indexOf(close, tagEnd);
    if (end === -1) break;
    out += decodeXmlEntities(segment.slice(tagEnd + 1, end));
    i = end + close.length;
  }
  return out;
}

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXmlEntities(value) {
  return value.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity[0] !== "#") return XML_ENTITIES[entity.toLowerCase()] ?? "";
    const code =
      entity[1] === "x" || entity[1] === "X"
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
    const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
    return valid ? String.fromCodePoint(code) : "";
  });
}
