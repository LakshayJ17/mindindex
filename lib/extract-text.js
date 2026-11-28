import { strFromU8, unzipSync } from "fflate";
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

  let sections;
  switch (extension) {
    case ".pdf":
      sections = await extractPdf(bytes);
      break;
    case ".docx":
      sections = extractDocx(bytes);
      break;
    case ".pptx":
      sections = extractPptx(bytes);
      break;
    case ".txt":
    case ".md":
    case ".mdx":
      sections = [{ text: decodeText(bytes) }];
      break;
    default:
      throw new ExtractionError("This file type isn't supported.");
  }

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

// The extension and browser MIME type are only claims; check the bytes match.
// PDF allows a little junk before its header, so look in the first 1 KB.
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // PK\x03\x04, used by .docx and .pptx

function startsAt(bytes, magic, offset) {
  return magic.every((byte, i) => bytes[offset + i] === byte);
}

function checkSignature(bytes, extension) {
  let ok = true;
  if (extension === ".pdf") {
    const limit = Math.min(bytes.length - PDF_MAGIC.length, 1024);
    ok = false;
    for (let i = 0; i <= limit && !ok; i++) ok = startsAt(bytes, PDF_MAGIC, i);
  } else if (extension === ".docx" || extension === ".pptx") {
    ok = startsAt(bytes, ZIP_MAGIC, 0);
  }
  if (!ok) {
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

async function extractPdf(bytes) {
  const { getDocumentProxy } = await import("unpdf");

  let pdf;
  try {
    pdf = await getDocumentProxy(bytes, {
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    });
  } catch (err) {
    if (err?.name === "PasswordException") {
      throw new ExtractionError("This PDF is password-protected. Remove the password and try again.");
    }
    throw new ExtractionError("We couldn't read this PDF. It may be damaged.");
  }

  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new ExtractionError(`PDFs can have at most ${MAX_PDF_PAGES} pages.`);
    }

    // Page by page, so a hostile file hits the time and size limits early.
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

      let text = "";
      for (const item of content.items) {
        if (item.str == null) continue;
        text += item.hasEOL ? `${item.str}\n` : item.str;
      }
      total += text.length;
      if (total > MAX_TEXT_CHARS) throw new ExtractionError(TOO_MUCH_TEXT);
      pages.push({ text, page: n });
    }
    return pages;
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError("We couldn't read this PDF. It may be damaged.");
  } finally {
    await pdf.destroy?.();
  }
}

// fflate allocates each output buffer at the entry's declared size and never
// grows it, so capping the declared total also caps decompression memory.
function openArchive(bytes, wanted) {
  let entries = 0;
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter(file) {
        entries += 1;
        if (entries > MAX_ARCHIVE_ENTRIES) {
          throw new ExtractionError("This file expands to more data than we can process.");
        }
        if (!wanted(file.name)) return false;
        total += file.originalSize;
        if (total > MAX_UNCOMPRESSED_BYTES) {
          throw new ExtractionError("This file expands to more data than we can process.");
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError("We couldn't open this file. It may be damaged.");
  }
}

function extractDocx(bytes) {
  const files = openArchive(bytes, (name) => name === "word/document.xml");
  const xml = files["word/document.xml"];
  if (!xml) throw new ExtractionError("This doesn't look like a Word document.");

  const paragraphs = strFromU8(xml)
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
    text: strFromU8(files[path])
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
  for (const [tag] of strFromU8(rels).matchAll(/<Relationship\b[^<>]*>/g)) {
    const id = /\bId="([^"<>]*)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"<>]*)"/.exec(tag)?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?(ppt\/)?/, "ppt/"));
  }

  const order = [];
  for (const [tag] of strFromU8(presentation).matchAll(/<p:sldId\b[^<>]*>/g)) {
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
