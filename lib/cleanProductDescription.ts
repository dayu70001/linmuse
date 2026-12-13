/**
 * Display-layer sanitizer that removes leading supplier price markers
 * (e.g. "P280", "p350", "P 680", "P¥450", "P:160", "P160LV", "【P65 ...")
 * from public product descriptions while preserving all valid product copy,
 * English words starting with P (Prada, Polo, Product), model numbers, and
 * dimensions. Never mutates underlying database records.
 */

// 1. Standalone or punctuated leading price token:
//    P280 ..., p350, ..., P 680. ..., P:160 ..., P¥450 ..., P129 (price-only), or own line "P280\n..."
const STANDALONE_LEADING_PRICE =
  /^\s*[pP](?:\s*[:：]\s*|\s*)(?:[¥￥$€£]\s*)?\d{2,5}(?:\.\d{1,2})?(?=$|[\s,.;:!?/\\\-—–|+·•）】\)\]])(?:[\s,.;:/\\\-—–|+·•]*(?:\r?\n\s*)*)?/;

// 2. Price token glued directly to the following word/brand/SKU without a space:
//    P95BURBERRY ..., P160LV ..., P60QS011 ...
const GLUED_LEADING_PRICE =
  /^\s*[pP](?:[¥￥$€£])?\d{2,4}(?=[A-Za-z])/;

// 3. Leading bracketed price prefix:
//    【P65 Search Code: ...】 -> 【Search Code: ...】
//    (P180 This item ...)     -> (This item ...)
const BRACKETED_LEADING_PRICE =
  /^(\s*[\(\[\【]\s*)[pP](?:\s*[:：]\s*|\s*)(?:[¥￥$€£]\s*)?\d{2,5}(?:\.\d{1,2})?[\s,.;:/\-—–|]*/;

export function cleanProductDescription(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return null;

  for (let i = 0; i < 4; i++) {
    let next = text;
    if (STANDALONE_LEADING_PRICE.test(next)) {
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

  return text ? text : null;
}
