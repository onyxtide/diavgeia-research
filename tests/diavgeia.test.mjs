import { test } from "node:test";
import assert from "node:assert/strict";
import { rpc, tools } from "../lib/diavgeia.mjs";
import { POST } from "../app/mcp/route.js";
const ada = "ΔΟΚΙΜΗ-123";
const d = {
  ada,
  organizationId: "36",
  subject: "Δοκιμή",
  status: "PENDING_REVOCATION",
  issueDate: Date.parse("2025-08-03T22:00:00Z"),
  extraFieldValues: { person: [{ afm: "private" }] },
};
let calls = [];
function mock(data, code = 200) {
  calls = [];
  globalThis.fetch = async (u, o) => {
    u = new URL(u);
    assert.equal(u.origin, "https://diavgeia.gov.gr");
    assert.equal(o.method, "GET");
    assert.equal(o.redirect, "manual");
    assert.deepEqual(o.headers, { Accept: "application/json" });
    calls.push(u);
    return typeof data === "string"
      ? new Response(data, { status: code })
      : Response.json(data, { status: code });
  };
}
const call = (name, args) =>
  rpc({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: { name, arguments: args },
  }).then((r) => r.result);
async function run(...args) {
  const r = await call(...args);
  assert.ok(!r.isError, r.content[0].text);
  return JSON.parse(r.content[0].text);
}
test("RPC discovery and tools", async () => {
  for (const method of ["server/discover", "tools/list"]) {
    const r = await POST(
      new Request("https://example.test/mcp", {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", method, id: 42 }),
      }),
    );
    const { id, result } = await r.json();
    assert.equal(id, 42);
    if (method === "tools/list") assert.equal(result.tools.length, 9);
    else assert.ok(result.supportedVersions.includes("2026-07-28"));
  }
  assert.ok(
    tools.every(
      (t) => t.annotations.readOnlyHint && !t.annotations.destructiveHint,
    ),
  );
  assert.equal(
    (
      await POST(
        new Request("https://example.test/mcp", { method: "POST", body: "{" }),
      ).then((r) => r.json())
    ).error.code,
    -32700,
  );
});
test("untrusted paths, invalid dates and write attempts never reach API", async () => {
  mock({});
  for (const [name, args] of [
    ["delete", {}],
    ["get_decision", { ada: "../test" }],
    ["get_organization", { uid: "1?url=evil" }],
    ["search_decisions", { page: -1 }],
    ["search_decisions", { size: 1000 }],
    ["search_decisions", { to_date: "2026-02-29" }],
    ["search_decisions", { status: "wrong" }],
    ["search_decisions", { url: "https://example.test" }],
    [
      "search_decisions",
      { from_issue_date: "2026-01-01", to_issue_date: "2027-10-01" },
    ],
  ])
    assert.equal((await call(name, args)).isError, true);
  assert.equal(calls.length, 0);
});
test("direct lookup and Athens dates", async () => {
  mock(d);
  const r = await run("get_decision", { ada: ada.toLowerCase() });
  assert.equal(r.issued, "2025-08-04");
  assert.equal(r.status, d.status);
  assert.equal(
    decodeURIComponent(calls[0].pathname),
    "/opendata/decisions/" + ada,
  );
  assert.equal(
    decodeURIComponent(r.pdfUrl),
    "https://diavgeia.gov.gr/doc/" + ada,
  );
  assert.ok(!JSON.stringify(r).includes("afm"));
});
test("version log, corrections, revocations", async () => {
  mock({
    ada,
    versions: [
      {
        versionId: "2",
        correctedVersionId: "1",
        creator: "private",
        status: "REVOKED",
      },
    ],
  });
  const r = await run("decision_history", { ada });
  assert.ok(calls[0].pathname.endsWith("/versionlog"));
  assert.equal(r.versions[0].correctedVersionId, "1");
  assert.equal(r.versions[0].status, "REVOKED");
  assert.ok(!("creator" in r.versions[0]));
});
test("search filters, pagination, maximum permitted window", async () => {
  mock({ decisions: [d], info: { total: 3 } });
  const subject = "Δοκιμή & Α/Β";
  const r = await run("search_decisions", {
    page: 1,
    size: 1,
    org: "1;2",
    subject,
    from_issue_date: "2026-01-01",
    status: "all",
  });
  assert.equal(r.nextPage, 2);
  assert.equal(calls[0].searchParams.get("subject"), subject);
  assert.equal(r.filters.to_issue_date, "2026-06-30");
  assert.equal(r.filters.org, "1;2");
});
test("empty vs invalid or failed API responses", async () => {
  mock({ decisions: [], info: { total: 0 } });
  assert.equal((await run("search_decisions", {})).total, 0);
  for (const [data, code] of [
    ["<html>maintenance</html>", 200],
    [{}, 403],
    [{}, 503],
    [{}, 429],
    [{ decisions: [], info: { total: 10 } }, 200],
    [{ error: true }, 200],
  ]) {
    mock(data, code);
    assert.equal((await call("search_decisions", {})).isError, true);
  }
});
test("name folding, issuer ID, organizational units and data minimization", async () => {
  const org = { uid: "36", label: "ΥΠΟΥΡΓΕΙΟ ΥΓΕΙΑΣ", vatNumber: "hidden" };
  mock({ organizations: [org] });
  const r = await run("find_organizations", { query: "Υγείας" });
  assert.equal(r.total, 1);
  assert.equal(calls[0].search, "?status=active");
  assert.equal(r.results[0].vatNumber, undefined);
  mock(org);
  assert.equal((await run("get_organization", { uid: "36" })).label, org.label);
  mock({ units: [{ uid: "1", label: "Διοίκηση" }] });
  assert.equal(
    (await run("list_units", { org: "36", query: "ΔΙΟΙΚΗΣΗ" })).total,
    1,
  );
  mock({
    signers: [
      {
        uid: "44",
        lastName: "ΔΟΚΙΜΑΣ",
        units: [{ uid: "1", positionLabel: "Διευθυντής" }],
      },
    ],
  });
  assert.equal(
    (await run("list_signers", { org: "36", query: "Δοκιμάς" })).results[0]
      .units[0].uid,
    "1",
  );
  mock({ decisionTypes: [{ uid: "Γ.3.5", label: "ΥΠΗΡΕΣΙΑΚΗ ΜΕΤΑΒΟΛΗ" }] });
  assert.equal(
    (await run("decision_types", { query: "μεταβολή" })).results[0].uid,
    "Γ.3.5",
  );
});
test("redirect stays within government API and keeps Greek ID", async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    return urls.length === 1
      ? Response.redirect(url.replace("https://", "https://www."))
      : Response.json(d);
  };
  assert.equal((await run("get_decision", { ada })).ada, ada);
  assert.equal(urls.length, 2);
  globalThis.fetch = async () => Response.redirect("https://example.org/");
  assert.match(
    (await call("get_decision", { ada })).content[0].text,
    /outside/,
  );
});
test("fallback from HTML to JSON, errors are specific and omit query data", async () => {
  globalThis.fetch = async (url) =>
    url.includes(".json") ? Response.json(d) : new Response("<html>");
  assert.equal((await run("get_decision", { ada })).ada, ada);
  globalThis.fetch = async () => {
    throw Error("TLS failure for " + ada);
  };
  const msg = (await call("get_decision", { ada })).content[0].text;
  assert.ok(msg.includes("TLS") && !msg.includes(ada));
});
test("annual filters stay together, no gaps, official dictionary and pagination", async () => {
  const ranges = [];
  globalThis.fetch = async (input) => {
    const u = new URL(input);
    if (u.pathname.endsWith("/THK"))
      return Response.json({ items: [{ uid: "88", label: "ΥΓΕΙΑ" }] });
    const q = u.searchParams;
    assert.equal(q.get("term"), "όνομα επώνυμο");
    assert.equal(q.get("org"), "30;31");
    assert.equal(q.get("tag"), "88");
    const start = q.get("from_issue_date");
    ranges.push([start, q.get("to_issue_date")]);
    return Response.json({
      info: { total: 1 },
      decisions: [{ ...d, ada: start }],
    });
  };
  const filters = {
    term: "όνομα επώνυμο",
    org: "30;31",
    tag: "Υγεία",
    from_issue_date: "2024-01-01",
    to_issue_date: "2024-12-31",
    size: 2,
  };
  const a = await run("search_decisions", filters);
  assert.equal(a.total, 3);
  assert.equal(a.nextPage, 1);
  assert.equal(ranges[2][0], "2024-01-01");
  assert.equal(ranges[0][1], "2024-12-31");
  for (let i = 1; i < 3; i++)
    assert.equal(
      Date.parse(ranges[i - 1][0]) - Date.parse(ranges[i][1]),
      86400000,
    );
  const b = await run("search_decisions", { ...filters, page: 1 });
  assert.equal(b.nextPage, null);
  assert.equal(new Set([...a.results, ...b.results].map((x) => x.ada)).size, 3);
});
test("all words keeps filters and rejects query syntax injection", async () => {
  mock({ decisions: [], info: { total: 0 } });
  await run("search_decisions", {
    match: "all_words",
    term: "Α Β",
    tag: "12",
    org: "30",
  });
  assert.match(
    calls[0].searchParams.get("q"),
    /q:"Α" AND q:"Β" AND organizationUid:"30" AND thematicCategoryUid:"12"/,
  );
  assert.equal(
    (await call("search_decisions", { match: "all_words", term: 'a" OR b' }))
      .isError,
    true,
  );
});
