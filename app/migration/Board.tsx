import { Ownership } from "./Ownership";
import { GiftSummary } from "./GiftSummary";
import {
  batches,
  batchOf,
  targetCode,
  groupProducts,
  batchRows,
  giftSearch,
  giftTypes,
  giftType,
  nestedParts,
} from "./grouping";
import { useMemo, useState, useRef, useEffect, type ReactNode } from "react";
import {
  actions,
  withGifts,
  shape,
  difference,
  labels,
  appLink,
  legacyLink,
  campaignLink,
  diagnosis,
  store,
  type Row,
  type Product,
  type RecordView,
  type Facts,
  type Stage,
  type Person,
  type Intent,
} from "./model";
type Data = {
  actor: Person & {
    admin: boolean;
    edit: boolean;
    publish: boolean;
    gifts: boolean;
  };
  people: Person[];
  rows: Row[];
  products: Record<string, Product>;
  records: Record<string, { stage: Stage; version: string; owner?: Person }>;
  current: RecordView;
  id: string;
  facts: Facts | null;
  error: string;
};
type Result = {
  results: { ok: boolean; id: string; error: string }[];
  token: number;
  intent: string;
};
type Props = {
  checkAll: () => void;
  scan?: {
    issues: Record<string, string>;
    at: string;
    nested: string[];
    ownerStates: Record<string, string>;
  };
  scanning: boolean;
  scanError?: string;
  data: Data;
  result?: Result;
  busy: boolean;
  select: (id: string) => void;
  send: (f: FormData) => void;
  demo?: boolean;
};
const gbp = (x: number) =>
  "£" +
  (x / 100).toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const when = (s: string) =>
  new Date(s).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const url = (v: Product) =>
  store + "/products/" + v.product + "/variants/" + v.id;
const product = (v: Product) =>
  "https://www.cinegearpro.co.uk/products/" + v.handle + "?variant=" + v.id;
const external = (href: string, title: string) => (
  <a target="_blank" rel="noopener noreferrer" href={href}>
    {title} ↗
  </a>
);
export function Board(props: Props) {
  const { rows, id } = props.data;
  const key = batchOf(rows.find((x) => x.id === id)!);
  return <BatchBoard key={key} {...props} />;
}
function BatchBoard({
  data,
  result,
  busy,
  send,
  select: navigate,
  demo,
  checkAll,
  scan,
  scanning,
  scanError,
}: Props) {
  const { id, rows: allRows, products, actor, records } = data;
  const currentBatch = batchOf(allRows.find((x) => x.id === id)!);
  const rows = useMemo(
    () => batchRows(allRows, currentBatch),
    [allRows, currentBatch],
  );
  const listed = rows.filter((x) => x.scope).length;
  const inBatch = new Set(rows.map((x) => x.id));
  const batchResult = result?.results.filter((x) => inBatch.has(x.id)) || [];
  const groups = useMemo(() => groupProducts(rows, products), [rows, products]);
  const siblings = groups.find((group) => group.some((r) => r.id === id))!;
  const [filters, setFilters] = useState(false),
    [bulk, setBulk] = useState(false),
    [picker, setPicker] = useState(false);
  const select = (key: string) => {
    setPicker(false);
    navigate(key);
  };
  const [scope, setScope] = useState("all"),
    [category, setCategory] = useState(""),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [checked, setChecked] = useState<string[]>([]),
    [who, setWho] = useState(actor.id);
  const [hide, setHide] = useState(0);
  const batch = (intent: Intent) => {
    const f = new FormData();
    f.set("intent", intent);
    f.set("who", who);
    for (const key of checked) {
      f.append("id", key);
      f.append("version", records[key].version);
    }
    if (
      window.confirm(
        (intent === "assign"
          ? "更新负责人"
          : "生成赠品待办，不会创建或启用正式活动") +
          " · " +
          checked.length +
          " 款\n" +
          checked.map((k) => products[k].code).join("、"),
      )
    ) {
      send(f);
      setChecked([]);
    }
  };
  const pending = rows.filter((r) => records[r.id].stage === "todo");
  const possible = pending.filter((x) => scan?.issues[x.id] === "").length;
  const multi = new Set(
    groups.filter((g) => g.length > 1).map((g) => products[g[0].id].product),
  );
  const matchCategory = (x: Row, key: string) => {
    switch (key) {
      case "child":
        return scan?.ownerStates[x.id] === "child";
      case "checkOwner":
        return !["child", "main", "kit"].includes(
          scan?.ownerStates[x.id] || "",
        );
      case "multi":
        return multi.has(products[x.id].product);
      case "one":
      case "repeated":
      case "different":
        return giftType(x) === key;
      case "set":
        return !!x.giftSets?.length;
      case "nested":
        return (
          scan?.nested.includes(x.id) ||
          nestedParts(x, products, x.id === id ? data.facts : null).length > 0
        );
      default:
        return true;
    }
  };
  const categories = [
    ["", "全部商品页"],
    ...(scan && currentBatch === "single" ? [["child", "旧子链接持有"]] : []),
    ...(scan && currentBatch !== "kit"
      ? [["checkOwner", "条码冲突或未核实"]]
      : []),
    ["multi", "同页多款"],
    ...Object.entries(giftTypes),
    ["set", "赠品组合拆分"],
    ...(scan ? [["nested", "赠品仍含组合"]] : []),
  ];
  const jump = (key: string) => {
    setCategory("");
    setScope("all");
    setStatus("");
    setSearch("");
    setChecked([]);
    select(key);
  };
  const matched = rows.filter((x) => {
    const v = products[x.id],
      record = records[x.id];
    return (
      matchCategory(x, category) &&
      (scope === "all" || x.scope === (scope === "main")) &&
      (!status ||
        (status === "possible"
          ? record.stage === "todo" && scan?.issues[x.id] === ""
          : status === "blocked"
            ? record.stage === "todo" && !!scan?.issues[x.id]
            : status === "mine"
              ? record.owner?.id === actor.id
              : status === "unowned"
                ? !record.owner
                : record.stage === status)) &&
      [
        v.title,
        v.variant,
        v.sku,
        v.code,
        targetCode(x, products),
        x.id,
        ...giftSearch(x, products),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim())
    );
  });
  const matches = new Set(matched.map((x) => x.id));
  const visibleGroups = groups
    .map((g) => g.filter((x) => matches.has(x.id)))
    .filter((g) => g.length);
  const firstBatch: string[] = [];
  for (const g of visibleGroups) {
    if (firstBatch.length + g.length > 20) break;
    firstBatch.push(...g.map((x) => x.id));
  }
  const selectGroup = (g: Row[]) =>
    setChecked((xs) => {
      const keys = g.map((x) => x.id);
      if (keys.every((k) => xs.includes(k)))
        return xs.filter((k) => !keys.includes(k));
      return [...new Set([...xs, ...keys])];
    });
  const done = rows.filter((x) => records[x.id].stage === "done").length;
  const toggle = (key: string) =>
    setChecked((xs) =>
      xs.includes(key) ? xs.filter((k) => k !== key) : [...xs, key],
    );
  const popup = useRef<{
    win: Window;
    href: string;
    id: string;
    previous?: Result;
  } | null>(null);
  const launch = (form: FormData) => {
    if (
      form.get("intent") === "start" &&
      form.get("openLegacy") === "yes" &&
      !demo &&
      actor.publish
    ) {
      const href = legacyLink(rows.find((x) => x.id === id)!);
      if (href) {
        const win = window.open("about:blank", "_blank");
        if (win) {
          win.opener = null;
          win.document.title = "KitBundle";
          win.document.body.textContent =
            "正在核对商品及旧购物车，通过后打开旧设置…";
          popup.current = { win, href, id, previous: result };
        }
      }
    }
    send(form);
  };
  useEffect(() => {
    const tab = popup.current;
    if (!tab || busy || !result || tab.previous === result) return;
    popup.current = null;
    if (tab.win.closed) return;
    if (
      result.intent === "start" &&
      result.results.some((r) => r.id === tab.id && r.ok)
    )
      tab.win.location.replace(tab.href);
    else tab.win.close();
  }, [busy, result]);
  useEffect(
    () => () => {
      popup.current?.win.close();
    },
    [],
  );
  const inline =
    batchResult.length === 1 &&
    batchResult[0].id === id &&
    result &&
    [
      "start",
      "activate",
      "publish",
      "retry",
      "cart",
      "review",
      "reset",
      "finish",
      "repair",
    ].includes(result.intent);
  const errors = batchResult.filter((z) => !z.ok);
  return (
    <main className="mg">
      <div className="mg-top">
        <div>
          <h1>赠品转换</h1>
          <p>
            本批 {groups.length} 个商品页 · {done} / {rows.length} 款已验收
          </p>
        </div>
        <div className="mg-links">
          <button disabled={busy} onClick={() => select(id)}>
            刷新当前款
          </button>
          <button disabled={busy || scanning} onClick={checkAll}>
            {scanning ? "正在检查…" : "检查全部 " + allRows.length + " 款"}
          </button>
        </div>
      </div>
      {demo && (
        <div className="mg-info">
          本机演示 · 商品快照，启用和购物车均为模拟。↗ 打开真实页面。
        </div>
      )}
      <nav className="mg-batches" aria-label="按主品分批处理">
        {batches.map((b, i) => {
          const members = batchRows(allRows, b.id);
          const first = members[0];
          if (!first) return null;
          return (
            <button
              key={b.id}
              aria-pressed={currentBatch === b.id}
              disabled={busy}
              onClick={() => {
                if (currentBatch !== b.id) select(first.id);
              }}
            >
              <span className="mg-bar">
                <b>
                  <span className="mg-number">{i + 1}</span>
                  {b.title}
                </b>
                <em>{members.length} 款</em>
              </span>
              <small>{b.detail}</small>
            </button>
          );
        })}
      </nav>
      {scanError && <div className="mg-warn">{scanError}</div>}
      {scan && (
        <div className="mg-info mg-row">
          <b>本批待检查款 · {when(scan.at)}</b>
          <button
            onClick={() => {
              setSearch("");
              setChecked([]);
              setScope("all");
              setCategory("");
              setStatus("possible");
            }}
          >
            可生成待办 {possible}
          </button>
          <button
            onClick={() => {
              setSearch("");
              setChecked([]);
              setScope("all");
              setCategory("");
              setStatus("blocked");
            }}
          >
            需调整 {pending.length - possible}
          </button>
          <small>初查只核对商品条件，生成前会重新读取。</small>
        </div>
      )}
      {result && !inline && batchResult.length > 0 && result.token !== hide && (
        <div role="status" className={errors.length ? "mg-warn" : "mg-info"}>
          <button className="mg-close" onClick={() => setHide(result.token)}>
            关闭
          </button>
          {actions[result.intent as Intent]} ·{" "}
          {batchResult.length - errors.length} / {batchResult.length} 成功{" "}
          {batchResult.length > 1 &&
            result.intent === "prepare" &&
            batchResult.length > errors.length && (
              <>
                <div>
                  已保存到「赠品转换」，尚未创建正式活动。点击原编号查看新设置。
                </div>
                <div className="mg-row">
                  {batchResult
                    .filter((z) => z.ok)
                    .map((z) => (
                      <button key={z.id} onClick={() => jump(z.id)}>
                        {products[z.id].code}
                      </button>
                    ))}
                </div>
              </>
            )}
          {errors.map((z) => (
            <div key={z.id}>
              <button onClick={() => jump(z.id)}>{products[z.id].code}</button>{" "}
              {z.error}
            </div>
          ))}
        </div>
      )}
      <div className="mg-layout">
        <button
          className="mg-picker"
          aria-expanded={picker}
          onClick={() => setPicker(!picker)}
        >
          {picker ? "收起商品列表 ↑" : "选择商品 · " + rows.length + " 款 ↓"}
        </button>
        <aside className={"mg-card " + (picker ? "picker-open" : "")}>
          <div className="mg-controls">
            <input
              type="search"
              aria-label="搜索款式"
              placeholder="搜索 PK、SKU、赠品条码或商品名称"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setChecked([]);
              }}
            />
            <div className="mg-row">
              <small className="mg-space">
                {visibleGroups.length} 页 · {matched.length} 款
              </small>
              <button
                aria-expanded={filters}
                onClick={() => setFilters(!filters)}
              >
                {filters
                  ? "收起筛选"
                  : category || status || scope !== "all"
                    ? "筛选中"
                    : "筛选"}
              </button>
              {actor.edit && (
                <button
                  aria-pressed={bulk}
                  onClick={() => {
                    setBulk(!bulk);
                    setChecked([]);
                  }}
                >
                  {bulk ? "退出批量" : "批量操作"}
                </button>
              )}
            </div>
            {filters && (
              <>
                <select
                  className="mg-category"
                  aria-label="商品分类"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setChecked([]);
                  }}
                >
                  {categories.map(([key, label]) => {
                    const r = rows.filter((x) => matchCategory(x, key));
                    return (
                      <option key={key} value={key}>
                        {label} · {groupProducts(r, products).length} 页 /{" "}
                        {r.length} 款
                      </option>
                    );
                  })}
                </select>
                <div className="mg-row">
                  <select
                    aria-label="清单范围"
                    value={scope}
                    onChange={(e) => {
                      setScope(e.target.value);
                      setChecked([]);
                    }}
                  >
                    <option value="main">清单款 · {listed}</option>
                    <option value="other">
                      同页其他 · {rows.length - listed}
                    </option>
                    <option value="all">本批全部 · {rows.length}</option>
                  </select>
                  <select
                    aria-label="处理状态"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setChecked([]);
                    }}
                  >
                    <option value="">所有进度</option>
                    {scan && (
                      <>
                        <option value="possible">可生成待办</option>
                        <option value="blocked">需调整</option>
                      </>
                    )}
                    <option value="mine">我负责的</option>
                    <option value="unowned">未分派</option>

                    {Object.entries(labels).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            {actor.edit && bulk && (
              <div className="mg-row">
                <button onClick={() => setChecked(firstBatch)}>
                  选前 {firstBatch.length} 款
                </button>
                <small>上限 20 款</small>
                {!!checked.length && (
                  <button onClick={() => setChecked([])}>
                    清空 {checked.length}
                  </button>
                )}
              </div>
            )}
            {actor.edit && bulk && !!checked.length && (
              <div className="mg-batch">
                <div className="mg-row">
                  {actor.admin && (
                    <select
                      aria-label="分派同事"
                      value={who}
                      onChange={(e) => setWho(e.target.value)}
                    >
                      <option value="">取消分派</option>
                      {data.people.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button disabled={busy} onClick={() => batch("assign")}>
                    {actor.admin ? "分派" : "认领"} {checked.length} 款
                  </button>
                </div>
                <button disabled={busy} onClick={() => batch("prepare")}>
                  批量生成待办 · {checked.length}
                </button>
              </div>
            )}
          </div>
          <div className="mg-list">
            {visibleGroups.map((g) => {
              const first = g[0],
                v = products[first.id];
              const all = groups.find(
                (xs) => products[xs[0].id].product === v.product,
              )!;
              const active = all.some((x) => x.id === id),
                isMulti = all.length > 1;
              const done = g.filter(
                (x) => records[x.id].stage === "done",
              ).length;
              const selected = g.every((x) => checked.includes(x.id)),
                partial = g.some((x) => checked.includes(x.id)) && !selected;
              const target = active && matches.has(id) ? id : first.id;
              return (
                <div
                  key={v.product}
                  className={active ? "mg-group focused" : "mg-group"}
                >
                  <div className={"mg-entry " + (active ? "selected" : "")}>
                    {actor.edit && bulk && (
                      <input
                        type="checkbox"
                        aria-label={
                          isMulti
                            ? "选择同页 " + v.code + " 共 " + g.length + " 款"
                            : "选择 " + v.code
                        }
                        ref={(el) => {
                          if (el) el.indeterminate = partial;
                        }}
                        checked={selected}
                        disabled={
                          busy ||
                          new Set([...checked, ...g.map((x) => x.id)]).size > 20
                        }
                        onChange={() => selectGroup(g)}
                      />
                    )}
                    <button disabled={busy} onClick={() => select(target)}>
                      <span className="mg-row">
                        <b>
                          {isMulti
                            ? (g.length === all.length
                                ? g.length
                                : g.length + "/" + all.length) +
                              " 款 · " +
                              products[target].code
                            : v.code}
                          {currentBatch === "single"
                            ? " → " +
                              targetCode(
                                g.find((r) => r.id === target)!,
                                products,
                              )
                            : ""}
                        </b>
                        {isMulti ? (
                          <em>
                            {done}/{g.length} 已验收
                          </em>
                        ) : (
                          <em className={"s-" + records[first.id].stage}>
                            {labels[records[first.id].stage]}
                          </em>
                        )}
                      </span>
                      <span className="mg-title">{v.title}</span>
                      {!isMulti && (
                        <small>
                          {first.free
                            .map((z) => products[z.id].code + " × " + z.q)
                            .join("、")}
                          {records[first.id].owner
                            ? " · " + records[first.id].owner?.name
                            : ""}
                        </small>
                      )}
                      {scan &&
                        g.some((x) => records[x.id].stage === "todo") && (
                          <small
                            className={
                              g.some((x) => scan.issues[x.id])
                                ? "mg-issue"
                                : "mg-pass"
                            }
                          >
                            {isMulti
                              ? "可生成 " +
                                g.filter(
                                  (x) =>
                                    records[x.id].stage === "todo" &&
                                    !scan.issues[x.id],
                                ).length +
                                " 款"
                              : scan.issues[first.id] || "可生成待办"}
                          </small>
                        )}
                    </button>
                  </div>
                  {active && isMulti && (
                    <div className="mg-variants">
                      {g.length < all.length && (
                        <button disabled={busy} onClick={() => jump(target)}>
                          清除筛选，显示同页全部 {all.length} 款
                        </button>
                      )}
                      {g.map((x) => (
                        <div key={x.id}>
                          {actor.edit && bulk && (
                            <input
                              type="checkbox"
                              aria-label={"选择 " + products[x.id].code}
                              disabled={
                                busy ||
                                (!checked.includes(x.id) &&
                                  checked.length >= 20)
                              }
                              checked={checked.includes(x.id)}
                              onChange={() => toggle(x.id)}
                            />
                          )}
                          <button
                            aria-pressed={x.id === id}
                            disabled={busy}
                            onClick={() => select(x.id)}
                          >
                            <b>{products[x.id].code}</b> ·{" "}
                            {products[x.id].variant}
                            <small>
                              {x.scope ? "清单" : "同页"} ·{" "}
                              {records[x.id].owner?.name || "未分派"} ·{" "}
                              {labels[records[x.id].stage]}
                              {scan && records[x.id].stage === "todo"
                                ? " · " + (scan.issues[x.id] || "可生成")
                                : ""}
                            </small>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {!matched.length && <p>没有匹配的款式</p>}
          </div>
        </aside>
        <div aria-busy={busy}>
          {busy && (
            <div role="status" className="mg-info">
              正在处理，请稍候…
            </div>
          )}
          {!matches.has(id) && (
            <div className="mg-warn">
              当前款不在筛选结果中。请从列表另选，或{" "}
              <button onClick={() => jump(id)}>显示当前款</button>
            </div>
          )}
          <Detail
            key={id + "-" + data.current.version}
            {...{ data, send: launch, busy, demo, siblings, select }}
            failure={
              inline && result?.token !== hide ? errors[0]?.error : undefined
            }
            refresh={() => {
              setHide(result?.token ?? 0);
              select(id);
            }}
            row={rows.find((x) => x.id === id)!}
          />
        </div>
      </div>
    </main>
  );
}
function Detail({
  data,
  siblings,
  select,
  row: base,
  refresh,
  failure,
  busy,
  send,
  demo,
}: Pick<Props, "data" | "send" | "busy" | "demo" | "select"> & {
  siblings: Row[];
  row: Row;
  refresh: () => void;
  failure?: string;
}) {
  const {
    id,
    actor,
    products,
    current: { job, history, version },
    facts: f,
  } = data;
  const { stage } = job,
    main = f?.products[id] || products[id],
    live = f?.products;
  const [who, setWho] = useState(job.owner?.id || actor.id),
    [note, setNote] = useState(job.note || "");
  const savedPlan = withGifts(base, job.selectedGifts);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(savedPlan.free.map((p) => p.id));
  const invalid =
    selected.length === 0 ||
    (base.paid.length > 0 &&
      selected.length === base.free.length + base.paid.length);
  const row =
    invalid || !base.paid.length ? savedPlan : withGifts(base, selected);
  const changed = shape(row.free) !== shape(savedPlan.free);
  const manual = shape(row.free) !== shape(base.free);
  const original = products[id],
    kind = batchOf(row),
    target = targetCode(row, products);
  const newUrl = campaignLink(id, job, actor.gifts, demo);
  const oldUrl = legacyLink(row);
  const legacy = oldUrl ? (
    external(oldUrl, "旧设置")
  ) : (
    <small>旧设置 · 未匹配</small>
  );
  const last = job.receipts?.at(-1);
  const [count, setCount] = useState(last?.n || 1),
    [no, setNo] = useState(last?.phase === "no"),
    [tab, setTab] = useState("cart");
  const showSettings = () => document.getElementById("mg-config")?.focus();
  const after = stage === "active" || stage === "done";
  const editable =
    actor.edit && (!job.owner || job.owner.id === actor.id || actor.admin);
  const diag = f ? diagnosis(row, f, products, after) : null;
  const keyFor = (g: { id: string }) => live?.[g.id] || products[g.id];
  const prior = job.before?.products[id] || products[id];
  const price = (v: Product) => gbp(v.price * count);
  const discount = row.free.reduce(
    (n, g) => n + keyFor(g).price * g.q * count,
    0,
  );
  const checking = stage === "todo" || changed;
  const blocked = !diag || !!diag.issues.length;
  const originalIntact =
    !!f && shape(f.products[id].old) === shape([...base.paid, ...base.free]);
  const canEdit =
    editable &&
    !!base.paid.length &&
    !base.giftSets?.length &&
    ["todo", "prepared"].includes(stage) &&
    originalIntact;
  const step = checking ? 1 : after ? 3 : 2;
  const diff = f ? difference(row, f, products) : "";
  const changeTarget =
    changed && kind === "single" && f?.ownership?.code !== target;
  const preventStart =
    !f || invalid || (!originalIntact && changed) || (blocked && !changeTarget);
  const giftCodes = row.free
    .map((g) => products[g.id].code + " × " + g.q)
    .join("、");
  const paidCodes = row.paid
    .map((g) => products[g.id].code + " × " + g.q)
    .join("、");
  const previousError = job.lastError?.startsWith("操作未完成，")
    ? checking
      ? "上次检查未完成。点下方按钮即可重新检查。"
      : "上次检查未完成，请重试。"
    : job.lastError;
  const receipts = job.receipts || [],
    saved = (k: string) => receipts.find((x) => x.phase === k && x.n === count);
  const old = saved("old"),
    next = changed ? undefined : saved(no ? "no" : "yes");
  const run = (intent: Intent, phase = "") => {
    const form = new FormData();
    if (intent === "start")
      for (const part of row.free) form.append("gift", part.id);
    for (const [k, v] of Object.entries({
      id,
      version,
      intent,
      who,
      note,
      openLegacy: originalIntact ? "yes" : "no",
      confirm: target,
      accept: intent === "activate" ? "apply" : "",
      plan: shape(row.free),
      phase,
      n: String(
        intent === "start" || phase === "both" || (checking && phase === "old")
          ? 1
          : count,
      ),
      front: intent === "finish" ? "yes" : "",
    }))
      form.set(k, v);
    send(form);
  };
  const button = (
    intent: Intent,
    text: string,
    disabled = false,
    phase = "",
    primary = true,
  ) => (
    <button
      type="button"
      disabled={!editable || busy || disabled}
      className={primary ? "mg-primary" : ""}
      onClick={() => {
        if (
          intent === "reset" &&
          !window.confirm(
            "只撤回本款待办，已手动改过的旧设置不会恢复。继续吗？",
          )
        )
          return;
        run(intent, phase);
      }}
    >
      {text}
    </button>
  );
  const sub = (v: Product) =>
    v.variant === "Default Title" ? null : v.variant;
  const currentParts = f?.products[id].old || [];

  function partLine(g: { id: string; q: number }, type: string) {
    const z = live?.[g.id],
      v = z || products[g.id];
    return (
      <div className="mg-part" key={g.id}>
        <div>
          {v?.title || "未列入原表的款式"}
          <small>
            {v?.code || g.id}　{v && sub(v)}{" "}
            {z && " · " + z.status + " · 库存 " + z.qty}
          </small>
        </div>
        <b>× {g.q}</b>
        <em>{type}</em>
        {v && z?.online && external(product(v), "前台连接")}
        {v && external(url(v), "后台链接")}
      </div>
    );
  }
  const box = (title: string, body: ReactNode) => (
    <details className="mg-box">
      <summary>{title}</summary>
      {body}
    </details>
  );
  const cart = (updated: boolean) => {
    const actual = updated ? next : old;
    return (
      <div className={"mg-panel " + (updated ? "new" : "")}>
        <div className="mg-bar">
          <b>{updated ? "新设置 · Free Gift" : "原设置"}</b>
          <em>{actual ? (demo ? "模拟回读" : "实车回读") : "预计效果"}</em>
        </div>
        {actual ? (
          actual.lines.map((l) => (
            <div key={l.id} className="mg-item">
              <span>
                {l.name}
                <small>
                  {l.role} · {keyFor(l)?.code || l.id} × {l.qty}
                </small>
              </span>
              <b>{l.net ? gbp(l.net) : "FREE"}</b>
            </div>
          ))
        ) : (
          <>
            <div className="mg-item">
              <span>
                {main.title}
                <small>
                  {updated ? target : original.code} · {sub(main)} × {count}
                </small>
              </span>
              <b>{price(updated ? main : prior)}</b>
            </div>
            {updated &&
              !no &&
              row.free.map((g) => (
                <div className="mg-item" key={g.id}>
                  <span>
                    {keyFor(g).title}
                    <small>
                      {keyFor(g).code} {sub(keyFor(g))} × {g.q * count}
                    </small>
                  </span>
                  <b className="mg-green">
                    FREE
                    {keyFor(g).price > 0 && (
                      <s>{gbp(keyFor(g).price * g.q * count)}</s>
                    )}
                  </b>
                </div>
              ))}
          </>
        )}
        {!updated && (
          <p>
            {row.paid.length
              ? "旧 PK 内部配件不单列，无法拒赠。"
              : "未读到旧组合。请核对包装与线下赠送流程。"}
          </p>
        )}
        {updated && no && <p>只加主商品，保留内部拒赠记录。</p>}
        <div className="mg-total">
          <span>{actual ? "回读合计" : "预计合计"}</span>
          <b>{actual ? gbp(actual.total) : price(updated ? main : prior)}</b>
        </div>
      </div>
    );
  };
  return (
    <>
      <section className="mg-card mg-detail">
        <div className="mg-head">
          {live?.[id]?.image && (
            <img
              src={live[id].image}
              alt=""
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
            />
          )}
          <div>
            <div className="mg-row">
              <strong>
                原{kind === "plain" ? " Barcode" : " PK"} · {original.code}
              </strong>
              {main.code !== original.code && (
                <strong>当前 · {main.code}</strong>
              )}
              <em className={"s-" + stage}>
                {job.repair ? "待修复" : labels[stage]}
              </em>
              <small>
                {row.scope
                  ? "飞书第 " + row.lines.join("、") + " 行"
                  : "同页其他款 · 需确认适用"}
              </small>
            </div>
            <h2>{main.title}</h2>
            <p>
              {[
                sub(main),
                main.sku && "SKU " + main.sku,
                gbp(main.price),
                "库存 " + (live?.[id]?.qty ?? "待查"),
                job.owner?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        {siblings.length > 1 && (
          <div
            className="mg-options"
            role="group"
            aria-labelledby="mg-options-label"
          >
            <div id="mg-options-label">
              此商品链接共 <b>{siblings.length}</b> 个选项
            </div>
            {siblings.length <= 3 ? (
              <div className="mg-option-buttons">
                {siblings.map(({ id: key }) => {
                  const v = products[key];
                  return (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={key === id}
                      disabled={busy}
                      onClick={() => {
                        if (key !== id) select(key);
                      }}
                    >
                      <b>{v.code}</b>
                      <span>{sub(v) || v.sku}</span>
                      {key === id && <span aria-hidden="true">✓</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                aria-labelledby="mg-options-label"
                disabled={busy}
                value={id}
                onChange={(e) => select(e.target.value)}
              >
                {siblings.map(({ id: key }) => {
                  const v = products[key];
                  return (
                    <option key={key} value={key}>
                      {v.code} · {sub(v) || v.sku}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        )}
        <div className="mg-links">
          {external(product(main), "前台连接")}
          {external(url(main), "后台链接")}
          {!checking && legacy}
          {newUrl ? (
            external(newUrl, "新设置")
          ) : (
            <button className="mg-open" onClick={showSettings}>
              预览新设置 ↓
            </button>
          )}
        </div>
        <div className="mg-plan-head">
          <b>
            {editing ? "调整赠品" : manual ? "已手动调整" : "已按清单识别赠品"}
          </b>
          {canEdit && !editing && (
            <button disabled={busy} onClick={() => setEditing(true)}>
              调整赠品
            </button>
          )}
          {editing && (
            <div className="mg-row">
              <button onClick={() => setSelected(base.free.map((p) => p.id))}>
                恢复系统建议
              </button>
              <button
                onClick={() => {
                  setSelected(savedPlan.free.map((p) => p.id));
                  setEditing(false);
                }}
              >
                取消
              </button>
              <button
                className="mg-primary"
                disabled={invalid}
                onClick={() => setEditing(false)}
              >
                更新预览
              </button>
            </div>
          )}
        </div>
        {invalid && (
          <div className="mg-warn">
            请至少保留一件主品和一件赠品。右侧仍显示上次有效方案。
          </div>
        )}
        <GiftSummary
          row={row}
          base={base}
          products={products}
          facts={f}
          job={job}
          clean={!!diag?.clean}
          demo={demo}
          manual={manual}
          editing={editing}
          onChange={(key) =>
            setSelected((prev) =>
              prev.includes(key)
                ? prev.filter((k) => k !== key)
                : [...prev, key],
            )
          }
        />
        {changeTarget ? (
          <p>候选条码已变化，保存方案时会重新核对归属。</p>
        ) : (
          <Ownership row={row} products={products} facts={f} />
        )}
        {!row.scope && ["todo", "prepared"].includes(stage) && (
          <div className="mg-warn">
            此款与清单款共用商品页，启用前请确认同样参加赠送。
          </div>
        )}
        {!editable && (
          <p>
            只读 ·{" "}
            {actor.edit
              ? "请由负责人操作或请管理员重新分派。"
              : "请管理员在 Management 开通编辑权限。"}
          </p>
        )}
        {data.error && <div className="mg-warn">{data.error}</div>}
        {!changeTarget &&
          diag &&
          !!diag.issues.length &&
          stage !== "publishing" && (
            <div className="mg-warn">{diag.issues.join(" · ")}</div>
          )}
        {["todo", "prepared"].includes(stage) &&
          diag?.checks.map((t) => (
            <p className="mg-check" key={t}>
              {t}
            </p>
          ))}
        {!editing && (
          <section className="mg-next" aria-label="本款转换步骤">
            <ol className="mg-steps">
              {["核对方案", "检查并启用", "前后台验收"].map((label, i) => {
                const done = i + 1 < step || stage === "done";
                return (
                  <li
                    key={label}
                    className={done ? "passed" : ""}
                    aria-current={!done && step === i + 1 ? "step" : undefined}
                  >
                    <span>{done ? "✓" : i + 1}</span>
                    {label}
                  </li>
                );
              })}
            </ol>
            <div className="mg-next-body" aria-live="polite">
              {(failure || previousError) && (
                <div role="alert" className="mg-warn">
                  {failure || previousError}
                </div>
              )}
              {busy ? (
                <strong>正在核对 {original.code}，请稍候…</strong>
              ) : checking ? (
                <>
                  <div>
                    <strong>
                      {preventStart
                        ? "请先解决上方提示"
                        : !actor.publish
                          ? "仅保存方案，交给有赠品编辑权限的负责人处理"
                          : kind === "kit"
                            ? "旧设置只移出 " + giftCodes
                            : "确认赠品后保存方案"}
                    </strong>
                    <p>
                      {kind === "kit"
                        ? "保留 " +
                          paidCodes +
                          "。不要删除 " +
                          original.code +
                          "。"
                        : kind === "single"
                          ? "主品条码和库存由原 PK 功能处理。"
                          : "先核实包装及原赠送方式。"}
                      {diag?.intact && !preventStart
                        ? "自动检查旧购物车，不下单。"
                        : ""}
                      此步不启用赠品。
                    </p>
                  </div>
                  {preventStart ? (
                    <button onClick={refresh}>重新读取商品</button>
                  ) : (
                    button(
                      "start",
                      oldUrl && actor.publish && originalIntact
                        ? "保存并打开旧设置 ↗"
                        : "保存方案",
                    )
                  )}
                </>
              ) : stage === "publishing" ? (
                <>
                  <div>
                    <strong>同步结果待核实</strong>
                    <p>请勿重复建活动。系统会先检查已有活动。</p>
                  </div>
                  {actor.publish && button("retry", "核对并重试", !f)}
                </>
              ) : !after ? (
                <>
                  <div>
                    {receipts.some((r) => r.phase === "old") && (
                      <small className="mg-pass">✓ 旧购物车已检查</small>
                    )}
                    <strong>
                      {!actor.publish || !editable
                        ? "请由有赠品编辑权限的负责人继续"
                        : diag?.clean && kind !== "plain"
                          ? "已读到改后组成，请核对后启用"
                          : kind === "kit"
                            ? "在旧设置只移出 " +
                              giftCodes +
                              "，保留 " +
                              original.code
                            : kind === "single"
                              ? "先在原 PK 功能完成转码和库存交接"
                              : "先确认已停止原赠送，仓库按单件拣货"}
                    </strong>
                    {kind === "kit" && <p>应保留 {paidCodes}。</p>}
                    {actor.publish && editable && (
                      <p>
                        确认仓库和前台说明已更新。检查通过即在正式店启用，仅限本款。
                      </p>
                    )}
                    {diff && !diag?.intact && !failure && (
                      <p className="mg-issue">{diff}</p>
                    )}
                  </div>
                  <div className="mg-row">
                    {oldUrl && external(oldUrl, "旧设置")}
                    {actor.publish &&
                      button("activate", "检查并启用新设置", !f)}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <strong>
                      {stage === "done"
                        ? "✓ 已完成验收"
                        : job.repair || blocked
                          ? "需要修复 · 请核对当前设置"
                          : "✓ 已更新为 Free Gift"}
                    </strong>
                    <div className="mg-row">
                      {external(product(main), "检查前台")}
                      {external(url(main), "检查后台")}
                      {newUrl && external(newUrl, "查看新设置")}
                    </div>
                    {stage === "active" && (
                      <p>
                        {job.repair || blocked
                          ? "请在对应链接修复，再重新检查。标记问题不会自动停用活动。"
                          : "核对赠品、数量、整组删除及优惠。确认后自动实测领取和拒赠，通过才完成。"}
                      </p>
                    )}
                  </div>
                  {stage === "active" ? (
                    <div className="mg-row">
                      {job.repair ? (
                        <button onClick={refresh}>重新读取</button>
                      ) : (
                        button("repair", "有问题，待修复", false, "", false)
                      )}
                      {button("finish", "确认无误，完成验收", !f)}
                    </div>
                  ) : (
                    button("reopen", "重新验收", false, "", false)
                  )}
                </>
              )}
            </div>
          </section>
        )}
        <details className="mg-preview">
          <summary>
            购物车对比与前台预览
            {stage === "active"
              ? " · " +
                (receipts.some((r) => r.phase === "yes")
                  ? "领取 ✓"
                  : "待测领取") +
                " / " +
                (receipts.some((r) => r.phase === "no") ? "拒赠 ✓" : "待测拒赠")
              : ""}
          </summary>
          <div className="mg-row mg-tabs">
            {[
              ["cart", "购物车对比"],
              ["page", "前台预览"],
            ].map(([k, t]) => (
              <button
                type="button"
                aria-pressed={tab === k}
                key={k}
                onClick={() => setTab(k)}
              >
                {t}
              </button>
            ))}
            <span className="mg-space" />
            {[1, 2].map((n) => (
              <button
                aria-pressed={count === n}
                key={n}
                onClick={() => setCount(n)}
              >
                {n} 件
              </button>
            ))}
          </div>
          <div className="mg-row mg-choice">
            <label>
              <input
                type="checkbox"
                checked={no}
                onChange={(e) => setNo(e.target.checked)}
              />{" "}
              No thanks · 拒绝整组赠品
            </label>
            <strong>
              {no
                ? "不附赠"
                : discount
                  ? "赠品原价合计 " + gbp(discount)
                  : "赠品无参考价"}
            </strong>
          </div>
          {tab === "cart" ? (
            <div className="mg-pair">
              {cart(false)}
              {cart(true)}
            </div>
          ) : (
            <div className="mg-pair">
              <div className="mg-panel">
                <div className="mg-bar">旧商品页 · 示意</div>
                <p>{main.title}</p>
                <p>
                  {gbp(main.price)} · {original.code}
                </p>
                <p>没有独立赠品选择。{external(product(main), "前台连接")}</p>
              </div>
              <div className="mg-panel new">
                <div className="mg-bar">🎁 Free gift</div>
                {row.free.map((g) => (
                  <div
                    className={"mg-item " + (no ? "declined" : "")}
                    key={g.id}
                  >
                    {live?.[g.id]?.image && (
                      <img alt="" src={live[g.id].image} />
                    )}
                    <span>
                      {g.q * count} × {keyFor(g).title}
                      <small>
                        {keyFor(g).code} {sub(keyFor(g))}
                      </small>
                    </span>
                    <b className="mg-green">FREE</b>
                  </div>
                ))}
                <label>
                  <input
                    type="checkbox"
                    checked={no}
                    onChange={(e) => setNo(e.target.checked)}
                  />{" "}
                  No thanks
                </label>
                <div className="mg-cta">Add to cart · {price(main)}</div>
              </div>
            </div>
          )}
          <div className="mg-row mg-after">
            <small>
              {demo
                ? "商品快照"
                : f
                  ? "Shopify 读取 · " + when(f.at)
                  : "无法读取当前设置"}
            </small>
            {!checking &&
              ["todo", "prepared"].includes(stage) &&
              button("cart", "检查旧购物车", !f || !diag?.intact, "old", false)}
            {stage === "active" && (
              <div className="mg-row">
                {button("cart", "实测领取", !f, "yes", false)}
                {button("cart", "实测拒赠", !f, "no", false)}
              </div>
            )}
          </div>
          <p>
            {demo
              ? "本机购物车为模拟结果。"
              : "实测使用独立匿名车检查商品行、价格与数量，随后清空，不下单。"}
            预计效果按原价计算，未包含其他折扣。
          </p>
        </details>
        {box(
          "当前后台组成与原记录",
          <>
            <div className="mg-row">
              {external(
                "https://qjpibra9sz33.jp.larksuite.com/wiki/A8vswYRHRiTCUGk49U5jxRiEpKf",
                "飞书清单",
              )}
              {legacy}
              {external(appLink, "通过 Shopify 登录 Bundles.app")}
              {main.sku && (
                <button onClick={() => navigator.clipboard.writeText(main.sku)}>
                  复制 SKU · {main.sku}
                </button>
              )}
              <button onClick={() => navigator.clipboard.writeText(main.code)}>
                复制 {main.code}
              </button>
              {external(store + "/settings/apps", "店铺应用列表")}
            </div>
            <p>
              若旧设置要求登录，请先通过 Shopify 进入
              Bundles.app，再点旧设置。按 SKU 搜索可能匹配多款，请核对款式编号{" "}
              {id}。 本页只处理赠品。主品条码和库存由原 PK 功能另行交接。
            </p>
            {stage === "prepared" &&
              diag?.intact &&
              !receipts.some((r) => r.phase === "old") && (
                <div className="mg-warn">
                  建议在旧赠送停止前检查原购物车，留作对照。
                </div>
              )}
            <p>
              当前后台组成 · {f ? (demo ? "商品快照" : when(f.at)) : "待核实"}
            </p>
            {!currentParts.length && f && <p>未读到旧组合</p>}
            {currentParts.map((g) =>
              partLine(
                g,
                row.free.some((x) => x.id === g.id) ? "旧赠品" : "现有组件",
              ),
            )}
            <p>原记录 · {original.code}</p>
            {row.paid.map((g) => partLine(g, "付费件"))}
            {row.free.map((g) =>
              partLine(
                g,
                row.paid.length
                  ? currentParts.some((x) => x.id === g.id)
                    ? "旧组合仍含此件"
                    : f
                      ? "已不在旧组合"
                      : "待核实"
                  : "拟赠配件",
              ),
            )}
            {job.before && (
              <details>
                <summary>转换前快照与待办配置</summary>
                <pre>
                  {JSON.stringify(
                    { before: job.before.products[id], campaign: job.draft },
                    null,
                    2,
                  )}
                </pre>
              </details>
            )}
          </>,
        )}
        {box(
          "更多操作 · 分派、记录与撤回",
          <>
            <div className="mg-row">
              {actor.admin ? (
                <select
                  value={who}
                  onChange={(e) => setWho(e.target.value)}
                  aria-label="负责人"
                >
                  <option value="">未分派</option>
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <b>{job.owner?.name || "未分派"}</b>
              )}
              {button(
                "assign",
                actor.admin ? "更新负责人" : "我来处理",
                false,
                "",
                false,
              )}
            </div>
            <label>
              待调整商品、处理结果或交接说明
              <textarea
                maxLength={800}
                disabled={!editable}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如哪件配件需要先上架、赠品库存是否充足"
              />
            </label>
            {button("note", "保存交接记录", false, "", false)}
            {["prepared", "ready"].includes(stage) && (
              <p>
                {button("reset", "撤回待办", false, "", false)}
                　仅撤回待办，不恢复手动修改的旧设置。
              </p>
            )}
            {receipts.map((b) => (
              <details key={b.phase + b.n}>
                <summary>
                  {b.phase === "old"
                    ? "原设置"
                    : b.phase === "yes"
                      ? "领取"
                      : "拒绝"}{" "}
                  · {b.n} 件 · {gbp(b.total)} · {when(b.at)}
                </summary>
                {b.lines.map((l) => (
                  <p key={l.id}>
                    {l.name} × {l.qty} · {gbp(l.net)} · {l.role}
                  </p>
                ))}
              </details>
            ))}
            {history.map((e, i) => (
              <div className="mg-log" key={i}>
                <span>
                  {e.who} · {e.action} · {e.outcome}
                </span>
                <small>{when(e.date)}</small>
                <p>{e.note}</p>
              </div>
            ))}
          </>,
        )}
      </section>
    </>
  );
}
