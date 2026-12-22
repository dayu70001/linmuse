/**
 * Display-layer sanitizer that removes supplier price markers
 * (e.g. "P280", "p350", "P 680", "P¥450", "¥450", "RMB 320", "P280/320", "【P65】", "（P180）")
 * from public product descriptions while preserving legitimate model codes
 * (e.g. Nike P6000, Huawei P20/P30/P50 Pro, Panerai P3000/P9000, P100G, P2024),
 * English words starting with P, and dimensions. Never mutates underlying database records.
 */

// Protect known legitimate P-prefixed model/spec codes from accidental stripping (AUD-23):
// - Sneakers: P6000
// - Phone models: P20/P30/P40/P50/P60/P70 (Pro/Lite/Plus/Ultra/Pocket/Art)
// - Watch calibers: P3000, P9000 (or followed by caliber/calibre/movement/automatic)
// - Fabric weight / year / unit suffixes: P100G, P2024, P2025, P2026, P200mm
const PROTECTED_LEADING_MODEL_RE =
  /^\s*[pP](?:6000\b|(?:20|30|40|50|60|70)\s*(?:pro|lite|plus|ultra|pocket|art)\b|(?:3000|9000)\b|\d{2,5}\s*(?:caliber|calibre|movement|automatic|g\b|mm\b|cm\b|ml\b)|202[0-9]\b)/i;

// 1. Standalone bracket-wrapped price token (removes the entire empty bracket wrapper):
//    【P65】 / (P180) / （P180） / [P280/320]
const FULL_BRACKETED_PRICE =
  /^\s*[\(\[\【（]\s*(?:[pP](?:\s*[:：]\s*|\s*)?(?:[¥￥$€£]\s*)?|[¥￥💰]\s*|(?:RMB|CNY)\s*)\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?\s*[\)\]\】）](?:[\s,.;:/\\\-—–|+·•]*(?:\r?\n\s*)*)?/i;

// 2. Standalone or punctuated leading price token (including range P280/320 and opening bracket/CJK follow-up):
const STANDALONE_LEADING_PRICE =
  /^\s*[pP](?:\s*[:：]\s*|\s*)(?:[¥￥$€£]\s*)?\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?(?=$|[\s,.;:!?/\\\-—–|+·•)）】\]\(\[（【\p{Script=Han}])(?:[\s,.;:/\\\-—–|+·•]*(?:\r?\n\s*)*)?/u;

// 3. Explicit currency-prefixed leading price without P:
//    ¥450 ..., ￥320 ..., RMB 320 ..., CNY 280 ..., 💰280 ...
const CURRENCY_LEADING_PRICE =
  /^\s*(?:[¥￥💰]\s*|(?:RMB|CNY)\s*[:：]?\s*)\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?(?=$|[\s,.;:!?/\\\-—–|+·•)）】\]\(\[（【A-Za-z\p{Script=Han}])(?:[\s,.;:/\\\-—–|+·•]*(?:\r?\n\s*)*)?/iu;

// 4. Price token glued directly to an uppercase brand/SKU/CJK text (e.g. P95BURBERRY, P160LV, P12000LV, P280高版本):
//    Does NOT match P100G (guarded by PROTECTED_LEADING_MODEL_RE) or lowercase units.
const GLUED_LEADING_PRICE =
  /^\s*[pP](?:[¥￥$€£])?\d{2,5}(?=[A-Z\p{Script=Han}])/u;

// 5. Leading bracketed price prefix with remaining copy inside brackets:
//    【P65 Search Code: ...】 -> 【Search Code: ...】
//    （P180 This item ...）   -> （This item ...）
const BRACKETED_LEADING_PRICE =
  /^(\s*[\(\[\【（]\s*)(?:[pP](?:\s*[:：]\s*|\s*)(?:[¥￥$€£]\s*)?|[¥￥💰]\s*|(?:RMB|CNY)\s*)\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?[\s,.;:/\-—–|]*/i;

// 6. Standalone price line (non-global to avoid stateful lastIndex bugs): "P350", "¥450", "RMB 320"
const STANDALONE_PRICE_LINE =
  /^[ \t]*(?:[\(\[\【（]\s*)?(?:[pP]\s*[:：]?\s*[¥￥$€£]?|[¥￥💰]\s*|(?:RMB|CNY)\s*[:：]?\s*)\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?(?:\s*[\)\]\】）])?[ \t]*$/i;

// 7. Inline bracket-wrapped supplier price anywhere in a line: "Leather Tote 【P650】", "Silk Scarf（P180）"
const INLINE_BRACKETED_PRICE =
  /[ \t]*[\(\[\【（]\s*(?:[pP](?:\s*[:：]\s*|\s*)?(?:[¥￥$€£]\s*)?|[¥￥💰]\s*|(?:RMB|CNY)\s*[:：]?\s*)\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?\s*[\)\]\】）][ \t]*/gi;

// 8. Trailing delimited or explicit-currency supplier price at end of a line:
//    "Wool Coat — P280", "Canvas Sneaker ¥450", "Watch RMB 1200"
const TRAILING_LINE_PRICE =
  /(?:[ \t]*[\-—–|,/·•][ \t]*(?:[pP]\s*[:：]?\s*[¥￥$€£]?|[¥￥💰]\s*|(?:RMB|CNY)\s*[:：]?\s*)|[ \t]+(?:[¥￥💰]\s*|(?:RMB|CNY)\s*[:：]?\s*|[pP][¥￥$€£]))\d{2,5}(?:\.\d{1,2})?(?:\s*[/\-~～]\s*\d{2,5}(?:\.\d{1,2})?)?[ \t]*$/i;

function cleanLine(line: string): string {
  let out = line.trim();
  if (!out) return "";
  if (PROTECTED_LEADING_MODEL_RE.test(out)) return out;
  if (STANDALONE_PRICE_LINE.test(out)) return "";
  // Strip inline bracketed price tokens (e.g. "【P650】", "（P180）")
  out = out.replace(INLINE_BRACKETED_PRICE, " ").replace(/[ \t]{2,}/g, " ").trim();
  // Strip trailing delimited or currency-prefixed price at end of line
  if (TRAILING_LINE_PRICE.test(out)) {
    const candidate = out.replace(TRAILING_LINE_PRICE, "").trim();
    if (candidate) out = candidate;
  }
  return out;
}

export function cleanProductDescription(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return null;

  for (let i = 0; i < 4; i++) {
    let next = text;
    if (PROTECTED_LEADING_MODEL_RE.test(next)) {
      break;
    }
    if (FULL_BRACKETED_PRICE.test(next)) {
      next = next.replace(FULL_BRACKETED_PRICE, "");
    } else if (CURRENCY_LEADING_PRICE.test(next)) {
      next = next.replace(CURRENCY_LEADING_PRICE, "");
    } else if (STANDALONE_LEADING_PRICE.test(next)) {
      next = next.replace(STANDALONE_LEADING_PRICE, "");
    } else if (GLUED_LEADING_PRICE.test(next)) {
      next = next.replace(GLUED_LEADING_PRICE, "");
    } else if (BRACKETED_LEADING_PRICE.test(next)) {
      next = next.replace(BRACKETED_LEADING_PRICE, "$1");
    } else {
      break;
    }
    next = next.replace(/^\s*\n+/, "").trim();
    if (next === text) break;
    text = next;
    if (!text) break;
  }

  // Clean each line (drop standalone price lines, strip inline bracketed & trailing prices)
  const lines = text.split("\n");
  const cleanedLines: string[] = [];
  for (const line of lines) {
    if (!line.trim()) {
      cleanedLines.push("");
      continue;
    }
    const cleaned = cleanLine(line);
    if (cleaned) cleanedLines.push(cleaned);
  }
  text = cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  // Remove empty leftover bracket wrappers like "【】" or "()"
  text = text.replace(/^(?:\[\s*\]|\(\s*\)|【\s*】|（\s*）)\s*/, "").trim();

  return text ? text : null;
}
