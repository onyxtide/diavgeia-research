import { rpc } from "../../lib/diavgeia.mjs";
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  }
  const output = await rpc(body);
  return output === null
    ? new Response(null, { status: 202 })
    : Response.json(output, { headers: { "Cache-Control": "no-store" } });
}
