"use client";
import { useEffect, useState, useRef } from "react";
import {
  Landmark,
  Search,
  History,
  Files,
  SlidersHorizontal,
  RotateCcw,
  BookOpen,
  FileText,
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  Plus,
  ChevronDown,
  ExternalLink,
} from "lucide-react";
type Item = {
  uid: string;
  label: string;
  firstName?: string;
  lastName?: string;
  allowedInDecisions?: boolean;
};
type Row = {
  ada: string;
  issued: string;
  subject: string;
  status: string;
  organizationId: string;
  protocolNumber?: string;
  pdfUrl: string;
  decisionUrl: string;
  changedAt?: string;
  versionId?: string;
  description?: string;
  thematicCategoryIds?: string[];
};
type Data = {
  total: number;
  page: number;
  nextPage: number | null;
  results: Row[];
  versions?: Row[];
  checkedAt: string;
  ada?: string;
};
type Fields = Record<string, string>;
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Athens" }).format(
    new Date(),
  );
const iso = (date: Date) => date.toISOString().slice(0, 10);
function range(period: string) {
  const end = today(),
    d = new Date(end);
  if (period === "year")
    return { from_issue_date: end.slice(0, 4) + "-01-01", to_issue_date: end };
  if (period === "rolling") {
    const m = d.getUTCMonth();
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    if (d.getUTCMonth() === m) d.setUTCDate(d.getUTCDate() + 1);
  } else d.setUTCDate(d.getUTCDate() - 29);
  return { from_issue_date: iso(d), to_issue_date: end };
}
const initial = (): Fields => ({
  match: "phrase",
  status: "published",
  period: "year",
  ...range("year"),
});
const fmt = (s?: string) =>
  s?.slice(0, 10).split("-").reverse().join("/") || "";
const states: Fields = {
  PUBLISHED: "Αναρτημένη",
  REVOKED: "Ανακληθείσα",
  PENDING_REVOCATION: "Σε αναμονή ανάκλησης",
};
const modes = ["Αναζήτηση", "ΑΔΑ", "Ιστορικό", "Φορείς"];
const methods = [
  "search_decisions",
  "get_decision",
  "decision_history",
  "find_organizations",
];
const fold = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
async function call(name: string, args: object) {
  const r = await fetch("/api/lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, arguments: args }),
  });
  if (!r.ok) throw Error("Η σύνδεση απέτυχε. Δοκίμασε ξανά.");
  const d = (await r.json()) as Data & { error?: string; results: Item[] };
  if (d.error) throw Error(d.error);
  return d;
}
function Picker({
  title,
  method,
  org,
  items,
  selected,
  change,
}: {
  title: string;
  method: string;
  org?: string;
  items?: Item[];
  selected: Item[];
  change: (x: Item[]) => void;
}) {
  const [q, set] = useState(""),
    [list, show] = useState<Item[]>([]),
    [info, msg] = useState(""),
    [open, toggle] = useState(false);
  const seq = useRef(0);
  async function find() {
    if (!items && !org && !q.trim() && method === "find_organizations") {
      msg("Γράψε επωνυμία ή κωδικό.");
      return;
    }
    const id = ++seq.current;
    msg("Ανάκτηση καταλόγου…");
    toggle(true);
    show([]);
    try {
      const r = items
        ? { results: items, total: items.length }
        : await call(method, {
            ...(org ? { org } : {}),
            ...(q.trim() ? { query: q.trim() } : {}),
            size: 25,
          });
      if (id !== seq.current) return;
      show(r.results);
      msg(
        !r.results.length
          ? "Δεν βρέθηκε αντιστοιχία."
          : r.total > 25
            ? "Πρώτες 25 εγγραφές. Δώσε πιο συγκεκριμένο όρο."
            : "",
      );
    } catch (e) {
      if (id === seq.current) msg((e as Error).message);
    }
  }
  const visible = (items || list).filter(
    (x) => !items || fold(x.label + " " + x.uid).includes(fold(q.trim())),
  );
  return (
    <div className="picker">
      <label>
        {title}
        <span className="bar">
          <input
            data-picker="true"
            value={q}
            placeholder={items ? "Επιλογή από λίστα" : "Όνομα ή κωδικός"}
            onFocus={() => items && toggle(true)}
            onChange={(e) => {
              set(e.target.value);
              seq.current++;
              show([]);
              msg("");
              toggle(!!items);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                find();
              }
              if (e.key === "Escape") toggle(false);
            }}
          />
          <button
            type="button"
            aria-label={(open ? "Κλείσιμο " : "Επιλογή ") + title}
            onClick={() => (open ? toggle(false) : find())}
          >
            {open ? <X /> : items ? <ChevronDown /> : <Search />}
          </button>
        </span>
      </label>
      {open && (
        <div className="options">
          {visible.map((x) => {
            const active = selected.some((y) => y.uid === x.uid);
            const label = x.label || [x.lastName, x.firstName].join(" ");
            return (
              <button
                type="button"
                aria-pressed={active}
                key={x.uid}
                onClick={() => {
                  change(
                    active
                      ? selected.filter((y) => y.uid !== x.uid)
                      : [...selected, { ...x, label }],
                  );
                  toggle(false);
                  set("");
                  msg("");
                }}
              >
                {active ? <Check /> : <Plus />}
                {label} · {x.uid}
              </button>
            );
          })}
          {!visible.length && items && <small>Δεν βρέθηκε αντιστοιχία.</small>}
        </div>
      )}
      {info && <small role="status">{info}</small>}
      {selected.map((x) => (
        <button
          type="button"
          className="chip"
          key={x.uid}
          onClick={() => change(selected.filter((y) => y.uid !== x.uid))}
        >
          {x.label} <X />
        </button>
      ))}
    </div>
  );
}
export default function Page() {
  const [mode, tab] = useState(0),
    [f, update] = useState<Fields>(initial),
    [picks, choose] = useState<Record<string, Item[]>>({}),
    [cats, categories] = useState<Item[]>([]),
    [types, kinds] = useState<Item[]>([]),
    [err, error] = useState(""),
    [busy, wait] = useState(false),
    [data, set] = useState<Data>(),
    [revision, rev] = useState(0);
  const output = useRef<HTMLElement>(null);
  useEffect(() => {
    async function load(name: string, save: (a: Item[]) => void) {
      let page: number | null = 0,
        all: Item[] = [];
      do {
        const r: Data & { results: Item[] } = await call(name, {
          page,
          size: 25,
        });
        all = all.concat(r.results);
        page = r.nextPage;
      } while (page != null);
      save(
        all
          .filter((x) => x.allowedInDecisions !== false)
          .sort((a, b) => a.label.localeCompare(b.label, "el")),
      );
    }
    load("thematic_categories", categories).catch(() => {});
    load("decision_types", kinds).catch(() => {});
  }, []);
  const clear = () => {
    set(undefined);
    error("");
  };
  function edit(a: Fields) {
    update({ ...f, ...a });
    clear();
  }
  function pick(k: string, v: Item[]) {
    choose({
      ...picks,
      ...(k === "org" ? { unit: [], signer: [] } : {}),
      [k]: v,
    });
    clear();
  }
  const org = picks.org?.length === 1 ? picks.org[0].uid : undefined;
  function picker(k: string, title: string, method: string, items?: Item[]) {
    const branch = k === "unit" || k === "signer";
    return (
      <Picker
        key={k + (branch ? org : "") + revision}
        title={title}
        org={branch ? org : undefined}
        method={method}
        items={items?.length ? items : undefined}
        selected={picks[k] || []}
        change={(v) => pick(k, v)}
      />
    );
  }
  const input = (
    key: string,
    label: string,
    placeholder = "",
    type = "text",
  ) => (
    <label>
      {label}
      <input
        type={type}
        placeholder={placeholder}
        value={f[key] || ""}
        onChange={(e) =>
          edit({
            [key]: e.target.value,
            ...(key.includes("issue_date") ? { period: "custom" } : {}),
          })
        }
      />
    </label>
  );
  async function search(page = 0) {
    if (busy) return;
    if (
      mode === 0 &&
      Array.from(
        document.querySelectorAll<HTMLInputElement>("input[data-picker]"),
      ).some((x) => x.value.trim())
    ) {
      error(
        "Επίλεξε το φίλτρο από τη λίστα ή σβήσε το κείμενο που δεν έχει επιλεγεί.",
      );
      return;
    }
    const { ada, period, query, ...rest } = f;
    const args: Fields = {};
    for (const [k, v] of Object.entries(rest)) if (v.trim()) args[k] = v.trim();
    for (const [k, v] of Object.entries(picks))
      if (v.length) args[k] = v.map((x) => x.uid).join(";");
    if (
      mode === 0 &&
      (!args.from_issue_date ||
        !args.to_issue_date ||
        args.from_issue_date > args.to_issue_date)
    ) {
      error("Έλεγξε το διάστημα έκδοσης.");
      return;
    }
    if (
      (mode === 3 && !query?.trim()) ||
      ((mode === 1 || mode === 2) && !ada?.trim())
    ) {
      error(mode === 3 ? "Γράψε επωνυμία φορέα." : "Συμπλήρωσε τον ΑΔΑ.");
      return;
    }
    wait(true);
    clear();
    try {
      const result = await call(
        methods[mode],
        mode === 0
          ? { ...args, page, size: 10 }
          : mode === 3
            ? { query, page, size: 10 }
            : { ada },
      );
      set(result);
    } catch (e) {
      error((e as Error).message);
    } finally {
      wait(false);
      output.current?.scrollIntoView({ block: "nearest" });
    }
  }
  const rows =
    data?.versions || data?.results || (data ? [data as unknown as Row] : []);
  const count = data?.total ?? rows.length;
  const category = (uid: string) => cats.find((x) => x.uid === uid)?.label;
  return (
    <>
      <header>
        <div>
          <strong>
            <Landmark />
            Diavgeia <i>Research</i>
          </strong>
          <a href="https://diavgeia.gov.gr/" target="_blank" rel="noreferrer">
            Διαύγεια <ExternalLink />
          </a>
        </div>
      </header>
      <main>
        <nav>
          {[Search, FileText, History, Landmark].map((Icon, i) => (
            <button
              disabled={busy}
              key={i}
              aria-pressed={mode === i}
              onClick={() => {
                tab(i);
                clear();
              }}
            >
              <Icon />
              {modes[i]}
            </button>
          ))}
        </nav>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <fieldset disabled={busy}>
            <h1>
              {
                [
                  "Αναζήτηση πράξεων",
                  "Πράξη με ΑΔΑ",
                  "Ιστορικό πράξης",
                  "Κατάλογος φορέων",
                ][mode]
              }
            </h1>
            <div className="primary">
              <input
                aria-label={
                  mode === 0
                    ? "Όρος αναζήτησης"
                    : mode === 3
                      ? "Επωνυμία"
                      : "ΑΔΑ"
                }
                placeholder={
                  mode === 0
                    ? "Ονοματεπώνυμο ή λέξεις στο κείμενο"
                    : mode === 3
                      ? "Επωνυμία ή συντομογραφία"
                      : "Αριθμός Διαδικτυακής Ανάρτησης"
                }
                value={
                  f[mode === 0 ? "term" : mode === 3 ? "query" : "ada"] || ""
                }
                onChange={(e) =>
                  edit({
                    [mode === 0 ? "term" : mode === 3 ? "query" : "ada"]:
                      e.target.value,
                  })
                }
              />
              <button className="go">
                <Search />
                {busy ? "Αναζήτηση…" : "Αναζήτηση"}
              </button>
            </div>
            {mode === 0 && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={f.match === "phrase"}
                  onChange={(e) =>
                    edit({ match: e.target.checked ? "phrase" : "all_words" })
                  }
                />{" "}
                Όλοι οι όροι με τη σειρά που αναφέρονται
              </label>
            )}
            <div className={mode === 0 ? "workspace" : ""}>
              {mode === 0 && (
                <aside>
                  <div className="line">
                    <b>
                      <SlidersHorizontal />
                      Φίλτρα
                    </b>
                    <button
                      type="button"
                      onClick={() => {
                        update({ ...initial(), term: f.term || "" });
                        choose({});
                        rev(revision + 1);
                        clear();
                      }}
                    >
                      <RotateCcw />
                      Καθαρισμός
                    </button>
                  </div>
                  <label>
                    Ημερομηνία έκδοσης
                    <select
                      value={f.period}
                      onChange={(e) =>
                        edit({
                          period: e.target.value,
                          ...(e.target.value === "custom"
                            ? {}
                            : range(e.target.value)),
                        })
                      }
                    >
                      <option value="year">Τρέχον έτος</option>
                      <option value="rolling">Τελευταίοι 12 μήνες</option>
                      <option value="month">Τελευταίες 30 ημέρες</option>
                      <option value="custom">Επιλογή διαστήματος</option>
                    </select>
                  </label>
                  <div className="dates">
                    {input("from_issue_date", "Από", "", "date")}
                    {input("to_issue_date", "Έως", "", "date")}
                  </div>
                  {picker(
                    "tag",
                    "Θεματικές κατηγορίες",
                    "thematic_categories",
                    cats,
                  )}
                  {picker("org", "Φορείς", "find_organizations")}
                  <small>Πάτησε τον φακό και επίλεξε φορέα από τη λίστα.</small>
                  <details>
                    <summary>Περισσότερα φίλτρα</summary>
                    {input("subject", "Θέμα")}
                    {input("protocol", "Αριθμός πρωτοκόλλου")}
                    {picker("type", "Είδος πράξης", "decision_types", types)}
                    {org ? (
                      <>
                        {picker("unit", "Οργανικές μονάδες", "list_units")}
                        {picker("signer", "Υπογράφοντες", "list_signers")}
                      </>
                    ) : (
                      <small>
                        Για μονάδες και υπογράφοντες επίλεξε έναν φορέα.
                      </small>
                    )}
                    <label>
                      Κατάσταση
                      <select
                        value={f.status}
                        onChange={(e) => edit({ status: e.target.value })}
                      >
                        <option value="all">Όλες</option>
                        {Object.entries(states).map(([v, s]) => (
                          <option key={v} value={v.toLowerCase()}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <b>Τελευταία τροποποίηση</b>
                    <div className="dates">
                      {input("from_date", "Από", "", "date")}
                      {input("to_date", "Έως", "", "date")}
                    </div>
                  </details>
                  <button className="go">Εφαρμογή φίλτρων</button>
                </aside>
              )}
              <section ref={output} aria-live="polite">
                {err ? (
                  <p role="alert">{err}</p>
                ) : busy ? (
                  <p role="status">Ανάκτηση στοιχείων από τη Διαύγεια…</p>
                ) : !data ? (
                  <div className="empty">
                    <Files />
                    <h2>
                      {mode === 0
                        ? "Τι θέλεις να βρεις;"
                        : "Αναζήτηση στη Διαύγεια"}
                    </h2>
                    <p>
                      {mode === 0
                        ? "Συνδύασε όνομα, ημερομηνίες και φορείς. Μπορείς να περιορίσεις τα αποτελέσματα με μία ή περισσότερες κατηγορίες."
                        : mode === 3
                          ? "Βρες τον φορέα και χρησιμοποίησέ τον ως φίλτρο στις πράξεις."
                          : "Συμπλήρωσε τον ΑΔΑ με την παύλα και τα ελληνικά γράμματα."}
                    </p>
                    {mode === 0 && (
                      <div className="quick">
                        {["ΥΓΕΙΑ", "ΕΠΙΣΤΗΜΕΣ"]
                          .map((label) => cats.find((x) => x.label === label))
                          .map(
                            (x) =>
                              x && (
                                <button
                                  type="button"
                                  key={x.uid}
                                  aria-pressed={
                                    !!picks.tag?.find((y) => y.uid === x.uid)
                                  }
                                  onClick={() =>
                                    pick(
                                      "tag",
                                      picks.tag?.some((y) => y.uid === x.uid)
                                        ? picks.tag.filter(
                                            (y) => y.uid !== x.uid,
                                          )
                                        : [...(picks.tag || []), x],
                                    )
                                  }
                                >
                                  <Plus />
                                  {x.label === "ΥΓΕΙΑ" ? "Υγεία" : "Επιστήμες"}
                                </button>
                              ),
                          )}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="line">
                      <h2>
                        {count.toLocaleString("el-GR")}{" "}
                        {mode === 2
                          ? "εκδόσεις"
                          : count === 1
                            ? "αποτέλεσμα"
                            : "αποτελέσματα"}
                      </h2>
                      <small>{fmt(data.checkedAt)} · Αθήνα</small>
                    </div>
                    {!rows.length && (
                      <p>
                        Δεν βρέθηκαν εγγραφές. Δοκίμασε λιγότερα φίλτρα ή
                        διαφορετική σειρά ονόματος.
                      </p>
                    )}
                    {rows.map((r, i) => {
                      if (mode === 3) {
                        const item = r as unknown as Item;
                        return (
                          <article key={item.uid}>
                            <h3>{item.label}</h3>
                            <button
                              type="button"
                              onClick={() => {
                                pick("org", [item]);
                                tab(0);
                              }}
                            >
                              <Plus />
                              Χρήση ως φίλτρο · {item.uid}
                            </button>
                          </article>
                        );
                      }
                      return (
                        <article key={r.versionId || r.ada || i}>
                          <div className="line">
                            <b>{r.ada || data.ada}</b>
                            <small>
                              {fmt(r.issued || r.changedAt)}{" "}
                              {r.changedAt?.slice(11)}
                            </small>
                          </div>
                          <h3>{r.subject || r.description}</h3>
                          <p className={r.status === "REVOKED" ? "warn" : ""}>
                            {[
                              states[r.status] || r.status,
                              r.organizationId &&
                                "Φορέας " +
                                  (picks.org?.find(
                                    (x) => x.uid === r.organizationId,
                                  )?.label || r.organizationId),
                              r.protocolNumber &&
                                "Αρ. πρωτ. " + r.protocolNumber,
                              ...(r.thematicCategoryIds || []).map(
                                (x) => category(x) || x,
                              ),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          {mode === 2 && <small>Έκδοση {r.versionId}</small>}
                          {r.decisionUrl && (
                            <div className="actions">
                              <a
                                href={r.decisionUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <BookOpen />
                                Πράξη
                              </a>
                              <a
                                href={r.pdfUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FileText />
                                PDF
                              </a>
                            </div>
                          )}
                        </article>
                      );
                    })}
                    {(data.page > 0 || data.nextPage != null) && (
                      <div className="line">
                        <button
                          type="button"
                          disabled={!data.page}
                          onClick={() => search(data.page - 1)}
                        >
                          <ChevronLeft />
                          Προηγούμενη
                        </button>
                        {data.page + 1}
                        <button
                          type="button"
                          disabled={data.nextPage == null}
                          onClick={() => search(data.page + 1)}
                        >
                          Επόμενη
                          <ChevronRight />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          </fieldset>
        </form>
        <footer>
          Ανεξάρτητο εργαλείο ανάγνωσης ·{" "}
          <a href="https://diavgeia.gov.gr/api/help">
            Ανοιχτά δεδομένα Διαύγειας
          </a>
        </footer>
      </main>
    </>
  );
}
