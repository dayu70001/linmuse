import { PRODUCT_CODE, PRODUCT_LOOKUP_LIMIT } from "@/lib/selectionContract";
import { getSelectionProducts } from "@/lib/selectionServer";

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.getAll("code");
  const codes = [...new Set(raw)];
  const headers = { "Cache-Control": "no-store" };
  if (!codes.length || raw.length > PRODUCT_LOOKUP_LIMIT || codes.some(code => !PRODUCT_CODE.test(code))) {
    return Response.json({ error: "Invalid product references." }, { status: 400, headers });
  }
  try {
    return Response.json({ products: await getSelectionProducts(codes) }, { headers });
  } catch {
    return Response.json({ error: "Could not load selected products." }, { status: 502, headers });
  }
}
