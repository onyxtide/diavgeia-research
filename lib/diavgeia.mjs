const root = "https://diavgeia.gov.gr";
const api = root + "/opendata";
const str = (description, maxLength = 180) => ({
  type: "string",
  minLength: 1,
  maxLength,
  description,
});
const opts = (...values) => ({ type: "string", enum: values });
const page = {
  type: "integer",
  minimum: 0,
  maximum: 100000,
  description: "Zero-based page, default 0.",
};
const size = {
  type: "integer",
  minimum: 1,
  maximum: 25,
  description: "Page size, default 10.",
};
const ada = str(
  "Exact ΑΔΑ (Internet Posting Number). Preserve Greek letters and digits.",
  48,
);
const uid = str("Numeric registry ID.", 20);
const date = (description) => ({
  ...str(description + " YYYY-MM-DD.", 10),
  format: "date",
});
const directory = {
  query: str(
    "Optional local filter by Greek name, abbreviation, Latin name or identifier.",
  ),
  page,
  size,
};
function tool(name, description, properties, required = []) {
  return {
    name,
    description,
    inputSchema: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  };
}
export const tools = [
  tool(
    "search_decisions",
    "Search Greek Διαύγεια decisions using Greek keywords, subject, protocol or registry codes. Defaults to published, recently modified, last 180 days of issue dates. Combine all filters. Automatically splits up to 366 days by issue date, newest window first. Follow nextPage. Phrase order does not verify a person’s identity. For an exact ΑΔΑ use get_decision. Cite official links and distinguish metadata from PDF evidence.",
    {
      match: opts("phrase", "all_words"),
      term: str(
        "Greek phrase, e.g. a full name in order without quotes. Default phrase. all_words requires all words in any order.",
      ),
      subject: str("Words in the decision subject."),
      protocol: str("Protocol number."),
      org: str(
        "Organization UID or Latin name. Separate multiple codes with ;",
      ),
      unit: str("Unit code(s), separated by ;"),
      signer: str("Signer UID(s), separated by ;"),
      type: str("Decision type code(s), separated by ;"),
      tag: str(
        "Thematic category UID(s) or Greek labels from thematic_categories, separated by ;",
      ),
      from_issue_date: date("Issued on or after, maximum span 366 days."),
      to_issue_date: date("Issued on or before."),
      from_date: date("Last modified on or after."),
      to_date: date("Last modified on or before."),
      status: opts("published", "revoked", "pending_revocation", "all"),
      sort: opts("recent", "relative"),
      page,
      size,
    },
  ),
  tool(
    "get_decision",
    "Retrieve one official decision by ΑΔΑ, including status, dates, issuer IDs, corrections, related decisions and official links. A posting alone does not establish a current appointment. Cite the source.",
    { ada },
    ["ada"],
  ),
  tool(
    "decision_history",
    "Check version timestamps, status changes, revocations and corrected versions for an exact ΑΔΑ. Use get_decision for current metadata.",
    { ada },
    ["ada"],
  ),
  tool(
    "find_organizations",
    "Resolve a Greek public body name or abbreviation to a Διαύγεια organization UID and Latin name. Defaults to active. Try inactive for former names.",
    { ...directory, status: opts("active", "inactive", "pending") },
    ["query"],
  ),
  tool(
    "get_organization",
    "Read an issuing body by numeric organization ID. Use the UID returned by an organization search or decision.",
    { uid },
    ["uid"],
  ),
  tool(
    "list_units",
    "List organizational units within a body, optionally filtering by name or unit ID. Defaults to active units.",
    { org: uid, ...directory, status: opts("active", "inactive", "all") },
    ["org"],
  ),
  tool(
    "list_signers",
    "Look up official signers within a body by name or UID. Signing rights alone do not prove employment or current role. Defaults to active.",
    { org: uid, ...directory, status: opts("active", "all") },
    ["org"],
  ),
  tool(
    "thematic_categories",
    "Find official Greek thematic categories by label or UID in the THK dictionary.",
    directory,
  ),
  tool(
    "decision_types",
    "Find valid decision type codes by Greek wording or code for use in search_decisions.",
    directory,
  ),
];
class UserError extends Error {}
function check(ok, msg) {
  if (!ok) throw new UserError(msg);
}
function validate(t, a) {
  check(
    a && typeof a === "object" && !Array.isArray(a),
    "Expected a parameter object.",
  );
  const params = {};
  for (let [k, v] of Object.entries(a)) {
    const p =
      Object.hasOwn(t.inputSchema.properties, k) && t.inputSchema.properties[k];
    check(p, "Unknown parameter.");
    if (p.type === "string") {
      check(
        typeof v === "string" &&
          v.trim() &&
          !/[\x00-\x1f]/.test(v) &&
          (!p.maxLength || v.length <= p.maxLength),
        "Invalid value for " + k,
      );
      v = v.trim().normalize("NFC");
      check(!p.enum || p.enum.includes(v), "Unsupported " + k);
      if (p.format === "date")
        check(
          /^\d{4}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v,
          "Invalid date for " + k,
        );
      if (p === uid) check(/^\d+$/.test(v), "Expected numeric ID.");
      if (p === ada) {
        v = v.toUpperCase().replace(/\s*[-‐‑–]\s*/g, "-");
        check(
          /^[A-ZΑ-Ω0-9]{2,36}-[A-ZΑ-Ω0-9]{2,8}$/u.test(v),
          "Check the ΑΔΑ including the hyphen and Greek characters.",
        );
      }
    } else
      check(
        Number.isInteger(v) && v >= p.minimum && v <= p.maximum,
        "Out of range: " + k,
      );
    params[k] = v;
  }
  for (const k of t.inputSchema.required)
    check(Object.hasOwn(params, k), "Missing " + k);
  return params;
}
const athens = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Athens",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function localTime(v) {
  if (v == null || v === "") return null;
  const d = new Date(/^\d+$/.test(String(v)) ? Number(v) : v);
  return Number.isFinite(d.getTime()) ? athens.format(d) : null;
}
const day = 86400000;
function windowDates(p) {
  const shift = (d, n) =>
    new Date(Date.parse(d) + n * day).toISOString().slice(0, 10);
  p.to_issue_date ??= p.from_issue_date
    ? shift(p.from_issue_date, 180)
    : localTime(Date.now()).slice(0, 10);
  p.from_issue_date ??= shift(p.to_issue_date, -180);
  check(
    p.from_issue_date <= p.to_issue_date &&
      (!p.from_date || !p.to_date || p.from_date <= p.to_date),
    "Start date must be on or before end date.",
  );
  check(
    Date.parse(p.to_issue_date) - Date.parse(p.from_issue_date) <= 365 * day,
    "Επιλέξτε διάστημα έως 366 ημερών.",
  );
}
async function read(path, params = {}) {
  const base = new URL(api + path);
  base.search = new URLSearchParams(params).toString();
  const controller = new AbortController();
  const timeout = path === "/organizations" ? 45000 : 14000;
  const timer = setTimeout(() => controller.abort(), timeout);
  const diagnostics = [];
  try {
    for (const suffix of ["", ".json"]) {
      let url = new URL(base);
      url.pathname += suffix;
      for (let hop = 0; hop <= 2; hop++) {
        let r;
        try {
          r = await fetch(url.href, {
            method: "GET",
            headers: { Accept: "application/json" },
            redirect: "manual",
            signal: controller.signal,
          });
        } catch (e) {
          if (controller.signal.aborted)
            throw new UserError(
              "Διαύγεια: timeout after " + timeout / 1000 + "s.",
            );
          const reason =
            String(e?.message || "").match(
              /(?:certificate|TLS|SSL|DNS|network connection lost|connection refused|connection reset|internal error|fetch failed|not allowed|permission denied|blocked|unreachable)/i,
            )?.[0] ||
            e?.name ||
            "transport";
          throw new UserError(
            "Διαύγεια: connection failed (" +
              reason +
              "). No search result was obtained.",
          );
        }
        if ([301, 302, 303, 307, 308].includes(r.status)) {
          const location = r.headers.get("location");
          check(location, "Διαύγεια: redirect without destination.");
          const target = new URL(location, url);
          check(
            [root, "https://www.diavgeia.gov.gr"].includes(target.origin) &&
              !target.username &&
              !target.password &&
              target.pathname.startsWith("/opendata/"),
            "Διαύγεια: redirect outside the public API (HTTP " +
              r.status +
              ").",
          );
          url = target;
          if (hop === 2) throw new UserError("Διαύγεια: too many redirects.");
          continue;
        }
        if (!r.ok) {
          if ([404, 406].includes(r.status) && !suffix) {
            diagnostics.push("HTTP " + r.status);
            break;
          }
          const reason =
            {
              400: "Check search filters.",
              403: "Access denied by upstream.",
              404: "Resource not found. Check the identifier and Greek characters.",
              429: "Rate limit reached. Retry later.",
            }[r.status] || "Upstream error.";
          throw new UserError("Διαύγεια HTTP " + r.status + ". " + reason);
        }
        const body = await r.text();
        let data;
        try {
          data = JSON.parse(body);
        } catch {
          const type = !body.trim()
            ? "empty body"
            : /^\s*</.test(body)
              ? "HTML/XML"
              : "invalid JSON";
          diagnostics.push("HTTP " + r.status + " " + type);
          break;
        }
        check(
          data &&
            typeof data === "object" &&
            !data.error &&
            !data.errors?.length,
          "Διαύγεια: API error in JSON (HTTP " + r.status + ").",
        );
        return {
          source: url.href,
          checkedAt: localTime(Date.now()),
          timeZone: "Europe/Athens",
          data,
        };
      }
    }
    throw new UserError(
      "Διαύγεια: " + diagnostics.join(", ") + ". No verified results.",
    );
  } finally {
    clearTimeout(timer);
  }
}
function select(obj, keys) {
  return Object.fromEntries(
    keys
      .split(" ")
      .filter((k) => obj?.[k] != null)
      .map((k) => [k, obj[k]]),
  );
}
function links(ada) {
  const id = encodeURIComponent(ada);
  return {
    decisionUrl: root + "/decision/view/" + id,
    pdfUrl: root + "/doc/" + id,
  };
}
const invalid = "Unexpected Διαύγεια data. Results are unverified.";
function decision(d) {
  check(d?.ada && (d.subject || d.status), invalid);
  const extra = d.extraFieldValues || {};
  return {
    ...select(
      d,
      "ada subject protocolNumber organizationId decisionTypeId status versionId correctedVersionId unitIds signerIds thematicCategoryIds privateData",
    ),
    issued: localTime(d.issueDate)?.slice(0, 10),
    lastModified: localTime(d.submissionTimestamp),
    ...select(extra, "eidosYpMetavolis eidosPraxis documentType fek"),
    relatedADAs:
      extra.relatedDecisions
        ?.map((x) => x.relatedDecisionsADA)
        .filter(Boolean) || [],
    ...links(d.ada),
  };
}
const orgKeys = "uid label latinName abbreviation status category";
const fold = (s) =>
  String(s ?? "")
    .toLocaleUpperCase("el-GR")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function paginate(rows, p, total = rows.length, remote = false) {
  const start = p.page * p.size;
  const results = remote ? rows : rows.slice(start, start + p.size);
  return {
    total,
    page: p.page,
    size: p.size,
    returned: results.length,
    nextPage:
      results.length &&
      (total == null
        ? results.length === p.size
        : start + results.length < total)
        ? p.page + 1
        : null,
    results,
  };
}
const shiftDay = (d, n) =>
  new Date(Date.parse(d) + n * day).toISOString().slice(0, 10);
async function categories() {
  const { data, ...meta } = await read("/dictionaries/THK");
  check(Array.isArray(data.items) && data.items.length > 0, invalid);
  return {
    ...meta,
    items: data.items.map((x) => select(x, "uid label parent")),
  };
}
async function resolveTags(raw) {
  const tags = raw.split(";").map((x) => x.trim());
  if (tags.every((x) => /^\d+$/.test(x))) return tags.join(";");
  const { items } = await categories();
  return tags
    .map((tag) => {
      const direct = items.filter(
        (x) => String(x.uid) === tag || fold(x.label) === fold(tag),
      );
      const matches = direct.length
        ? direct
        : items.filter((x) => fold(x.label).split(" ").includes(fold(tag)));
      check(
        matches.length === 1,
        "Άγνωστη ή αμφίσημη θεματική κατηγορία. Δείτε thematic_categories.",
      );
      return matches[0].uid;
    })
    .join(";");
}
function advanced(f) {
  const literal = (x) => {
    check(
      !/["\\]/.test(x),
      "Αφαιρέστε τα εισαγωγικά και τις ανάστροφες καθέτους.",
    );
    return '"' + x + '"';
  };
  const terms = f.term.split(/\s+/).map((w) => "q:" + literal(w));
  for (const [k, v] of Object.entries({
    org: "organizationUid",
    unit: "unitUid",
    signer: "signerUid",
    type: "decisionTypeUid",
    tag: "thematicCategoryUid",
    protocol: "protocolNumber",
    subject: "subject",
  })) {
    if (!f[k]) continue;
    const values = (
      ["protocol", "subject"].includes(k) ? [f[k]] : f[k].split(";")
    ).map(literal);
    terms.push(
      v +
        ":" +
        (values.length === 1 ? values[0] : "[" + values.join(",") + "]"),
    );
  }
  if (f.status !== "all")
    terms.push(
      "status:" +
        literal(
          {
            published: "Αναρτημένη",
            revoked: "Ανακληθείσα",
            pending_revocation: "Σε εκκρεμότητα ανάκλησης",
          }[f.status],
        ),
    );
  const range = (k, a, b) =>
    k + ":[DT(" + a + "T00:00:00) TO DT(" + b + "T23:59:59)]";
  terms.push(range("issueDate", f.from_issue_date, f.to_issue_date));
  if (f.from_date || f.to_date)
    terms.push(
      range(
        "submissionTimestamp",
        f.from_date || "2010-01-01",
        f.to_date || localTime(Date.now()).slice(0, 10),
      ),
    );
  return { q: terms.join(" AND "), page: f.page, size: f.size, sort: f.sort };
}
async function search(a, p) {
  const { match = "phrase", ...params } = a;
  const filters = { status: "published", sort: "recent", ...p, ...params };
  if (filters.term)
    filters.term = filters.term.replace(/^[«"]|[»"]$/g, "").trim();
  if (filters.tag) filters.tag = await resolveTags(filters.tag);
  windowDates(filters);
  const windows = [];
  for (let end = filters.to_issue_date; end >= filters.from_issue_date; ) {
    const from = shiftDay(end, -180);
    windows.push({
      ...filters,
      from_issue_date:
        from < filters.from_issue_date ? filters.from_issue_date : from,
      to_issue_date: end,
    });
    end = shiftDay(from, -1);
  }
  const flexible = match === "all_words" && filters.term?.includes(" ");
  async function fetchPage(w, page, size) {
    const f = { ...w, page, size };
    const { data, ...meta } = flexible
      ? await read("/search/advanced", advanced(f))
      : await read("/search", f);
    check(Array.isArray(data.decisions), invalid);
    const total = data.info?.total == null ? null : Number(data.info.total);
    check(
      total == null ||
        (Number.isSafeInteger(total) && total >= data.decisions.length),
      invalid,
    );
    check(data.decisions.length || !total || page * size >= total, invalid);
    return {
      ...meta,
      appliedQuery: data.info?.query,
      total,
      rows: data.decisions.map(decision),
    };
  }
  if (windows.length === 1) {
    const { rows, total, ...meta } = await fetchPage(filters, p.page, p.size);
    return { ...meta, filters, match, ...paginate(rows, p, total, true) };
  }
  // Non-overlapping issue dates. Page in newest-window order, preserving API order within each.
  const chunk = 50;
  const first = await Promise.all(windows.map((w) => fetchPage(w, 0, chunk)));
  check(
    first.every((x) => x.total !== null),
    invalid,
  );
  const sources = first.map(({ rows, ...meta }) => meta);
  const seen = new Map();
  let offset = p.page * p.size;
  for (const [i, x] of first.entries()) {
    if (offset >= x.total) {
      offset -= x.total;
      continue;
    }
    let index = Math.floor(offset / chunk);
    let pos = offset % chunk;
    while (index * chunk < x.total && seen.size < p.size) {
      const block = index === 0 ? x : await fetchPage(windows[i], index, chunk);
      check(block.rows.length > 0, invalid);
      for (const row of block.rows.slice(pos)) {
        seen.set(row.ada, row);
        if (seen.size === p.size) break;
      }
      pos = 0;
      index++;
    }
    offset = 0;
    if (seen.size === p.size) break;
  }
  return {
    filters,
    match,
    sources,
    checkedAt: localTime(Date.now()),
    timeZone: "Europe/Athens",
    order: "Newest issue window first, then " + filters.sort,
    ...paginate(
      [...seen.values()],
      p,
      first.reduce((n, x) => n + x.total, 0),
      true,
    ),
  };
}

export async function execute(name, args = {}) {
  const t = tools.find((x) => x.name === name);
  check(t, "Unknown tool.");
  const a = validate(t, args);
  const p = { page: a.page ?? 0, size: a.size ?? 10 };
  if (name === "search_decisions") return search(a, p);
  if (name === "thematic_categories") {
    const { items, ...meta } = await categories();
    return {
      ...meta,
      ...paginate(
        items.filter(
          (x) =>
            !a.query || fold(x.label + " " + x.uid).includes(fold(a.query)),
        ),
        p,
      ),
    };
  }
  if (a.ada) {
    const history = name === "decision_history";
    const { data, ...meta } = await read(
      "/decisions/" +
        encodeURIComponent(a.ada) +
        (history ? "/versionlog" : ""),
    );
    check(data.ada === a.ada, invalid);
    if (!history) return { ...meta, ...decision(data) };
    check(Array.isArray(data.versions), invalid);
    return {
      ...meta,
      ada: data.ada,
      organizationId: data.organizationId,
      ...links(a.ada),
      versions: data.versions.map((v) => ({
        ...select(v, "status versionId correctedVersionId description"),
        changedAt: localTime(v.versionTimestamp),
      })),
    };
  }
  if (name === "get_organization") {
    const { data, ...meta } = await read("/organizations/" + a.uid);
    check(String(data.uid) === a.uid && data.label, invalid);
    return { ...meta, ...select(data, orgKeys + " website") };
  }
  const [path, key, fields] = {
    find_organizations: ["/organizations", "organizations", orgKeys],
    list_units: [
      "/organizations/" + a.org + "/units",
      "units",
      "uid label active category parentId",
    ],
    list_signers: [
      "/organizations/" + a.org + "/signers",
      "signers",
      "uid firstName lastName active organizationId hasOrganizationSignRights",
    ],
    decision_types: ["/types", "decisionTypes", "uid label allowedInDecisions"],
  }[name];
  const { data, ...meta } = await read(
    path,
    key === "decisionTypes" ? {} : { status: a.status ?? "active" },
  );
  check(Array.isArray(data[key]), invalid);
  const words = fold(a.query).split(" ");
  check(!a.query || words[0], "Use letters or numbers for the filter.");
  const matches = [];
  for (const item of data[key]) {
    const row = select(item, fields);
    const hay = fold(
      [
        row.uid,
        row.label,
        row.abbreviation,
        row.latinName,
        row.firstName,
        row.lastName,
      ].join(" "),
    );
    if (!words.every((w) => hay.includes(w))) continue;
    if (key === "signers")
      row.units = item.units?.map((u) =>
        select(u, "uid positionId positionLabel"),
      );
    matches.push(row);
  }
  return { ...meta, query: a.query, ...paginate(matches, p) };
}
export async function rpc(body) {
  const { id, method, params } = body ?? {};
  const response = { jsonrpc: "2.0", id: id ?? null };
  const error = (code, message) => ({ ...response, error: { code, message } });
  if (body?.jsonrpc !== "2.0" || typeof method !== "string")
    return error(-32600, "Invalid Request");
  if (id === undefined) return null;
  const result = (r) => ({ ...response, result: r });
  const capabilities = { tools: {} };
  if (method === "server/discover")
    return result({ supportedVersions: ["2026-07-28"], capabilities });
  if (method === "initialize")
    return result({
      protocolVersion: "2025-11-25",
      serverInfo: { name: "diavgeia-research", version: "1.0.0" },
      capabilities,
    });
  if (method === "ping") return result({});
  if (method === "tools/list") return result({ tools });
  if (method !== "tools/call") return error(-32601, "Method not found");
  try {
    const value = await execute(params?.name, params?.arguments);
    return result({ content: [{ type: "text", text: JSON.stringify(value) }] });
  } catch (e) {
    return result({
      isError: true,
      content: [
        { type: "text", text: e instanceof UserError ? e.message : invalid },
      ],
    });
  }
}
