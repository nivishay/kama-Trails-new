// Reduces an HTML email to the words in it. The result is only searched for known phrases and then
// thrown away; it is never rendered, so this is not (and must not be used as) an HTML sanitizer.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lt: "<",
  gt: ">",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
};
const MAX_CODE_POINT = 0x10ffff;

function decodeEntity(entity: string, body: string): string {
  if (!body.startsWith("#")) return NAMED_ENTITIES[body.toLowerCase()] ?? " ";
  const isHex = body[1]?.toLowerCase() === "x";
  const codePoint = isHex
    ? Number.parseInt(body.slice(2), 16)
    : Number.parseInt(body.slice(1), 10);
  return codePoint <= MAX_CODE_POINT ? String.fromCodePoint(codePoint) : " ";
}

export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(style|script|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^<>]*>/g, " ")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, decodeEntity);
}
