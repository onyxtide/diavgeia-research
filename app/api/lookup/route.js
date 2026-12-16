import { rpc } from "../../../lib/diavgeia.mjs";
export async function POST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const params = await request.json().catch(() => ({}));
  const { result } = await rpc({
    id: 1,
    jsonrpc: "2.0",
    method: "tools/call",
    params,
  });
  return Response.json(
    result.isError
      ? { error: result.content[0].text }
      : JSON.parse(result.content[0].text),
    { headers: { "Cache-Control": "no-store" } },
  );
}
