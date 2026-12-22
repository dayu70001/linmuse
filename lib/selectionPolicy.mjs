export const SHARE_LIMIT = 200;
export const PRODUCT_LOOKUP_LIMIT = 80;
export const PRODUCT_CODE = /^LM-[A-Z]{3}-[0-9]{4,12}$/;
export const SELECTION_TOKEN = /^[A-Za-z0-9_-]{22}$/;

/** @param {Request} request */
export async function readSelectionRequest(request) {
  const maxBytes = 8192;
  if (Number(request.headers.get("content-length")) > maxBytes) return { status: 413 };
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) return { status: 415 };
  if (!request.body) return { status: 400 };
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { status: 413 };
      }
      text += decoder.decode(value, { stream: true });
    }
    return { status: 200, value: JSON.parse(text + decoder.decode()) };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}
