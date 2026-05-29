const pdfParse = require("pdf-parse");

/**
 * Extract plain text from a PDF buffer.
 * Returns { text, pageCount }.
 */
async function extractText(buffer) {
  const result = await pdfParse(buffer);
  return { text: result.text || "", pageCount: result.numpages || 0 };
}

/**
 * Split a long text into chunks of approximately `charLimit` characters each.
 * Paragraph boundaries are respected when possible; oversize paragraphs are
 * hard-split to stay under the limit. Whitespace-only chunks are dropped.
 *
 * Keeping chunks moderate (~6k chars) means the LLM produces cards that are
 * evenly distributed across the document rather than over-summarising the
 * first few pages and forgetting the rest.
 */
function chunkText(text, charLimit) {
  if (!text || !text.trim()) return [];

  const paragraphs = text
    .split(/\n\s*\n+/) // blank-line separators
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const chunks = [];
  let buf = "";

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed.length > 0) chunks.push(trimmed);
    buf = "";
  };

  for (const p of paragraphs) {
    if (p.length > charLimit) {
      // Hard-split an over-long paragraph by sentence first, then by raw slice.
      const sentences = p.match(/[^.!?]+[.!?]+|\S[\s\S]*$/g) || [p];
      for (const s of sentences) {
        if (s.length > charLimit) {
          for (let i = 0; i < s.length; i += charLimit) {
            flush();
            chunks.push(s.slice(i, i + charLimit).trim());
          }
        } else {
          if (buf.length + s.length + 1 > charLimit) flush();
          buf += (buf ? " " : "") + s;
        }
      }
      continue;
    }
    if (buf.length + p.length + 2 > charLimit) flush();
    buf += (buf ? "\n\n" : "") + p;
  }
  flush();
  return chunks;
}

module.exports = { extractText, chunkText };
