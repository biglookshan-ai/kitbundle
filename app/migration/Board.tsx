import { ContentsPanel } from "./ContentsPanel";
import {
  contentsText,
  type ContentsKind,
  type ContentsPreview,
} from "./contents";
import { DEFAULT_GIFT_HEADING } from "../models/gift-campaign";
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
  soldOut,
  actions,
  draftHeading,
  pendingCart,
  withGifts,
  shape,
  labels,
  appLink,
  legacyLink,
  campaignLink,
  diagnosis,
  giftMode,
  setupMessage,
  internalPart,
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
  records: Record<
    string,
    {
      stage: Stage;
      version: string;
      skippedCart?: boolean;
      queued: boolean;
      repair?: boolean;
      cartPending?: boolean;
      result?: { at: string; ok: boolean };
      campaign?: string;
      selectedGifts?: string[];
      owner?: Person;
    }
  >;
  current: RecordView;
  contents?: ContentsPreview | null;
  id: string;
  facts: Facts | null;
  partError?: string;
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
    contents: Record<string, ContentsKind>;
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
function statusText(item: Data["records"][string]) {
  return item.queued
    ? "队列中"
    : item.cartPending
      ? "待复查"
      : item.repair
        ? "待修复"
        : item.result?.ok === false
          ? "需处理"
          : labels[item.stage];
}
function completed(group: Row[], records: Data["records"]) {
  return group.filter(
    (r) =>
      records[r.id].stage === "done" &&
      !records[r.id].queued &&
      !records[r.id].repair,
  ).length;
}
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
  // Keep the current product's scan badge in step with the live detail panel.
  if (scan && data.contents && scan.contents[id] !== data.contents.kind)
    scan = {
      ...scan,
      contents: { ...scan.contents, [id]: data.contents.kind },
    };
  const currentBatch = batchOf(allRows.find((x) => x.id === id)!);
  const rows = useMemo(
    () => batchRows(allRows, currentBatch),
    [allRows, currentBatch],
  );
  const listed = rows.filter((x) => x.scope).length;
  const inBatch = new Set(rows.map((x) => x.id));
  const batchResult = result?.results.filter((x) => inBatch.has(x.id)) || [];
  const groups = useMemo(() => groupProducts(rows, products), [rows, products]);
  const byProduct = useMemo(
    () =>
      new Map(
        groupProducts(allRows, products).map((group) => [
          products[group[0].id].product,
          group,
        ]),
      ),
    [allRows, products],
  );
  const siblings = byProduct.get(products[id].product)!;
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
    if (key.startsWith("contents-"))
      return scan?.contents[x.id] === key.slice(9);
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
    ...(scan
      ? Object.entries(contentsText).map(([k, t]) => [
          "contents-" + k,
          "清单 · " + t,
        ])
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
          win.document.body.textContent = "正在核对商品，通过后打开旧设置…";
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
      "enqueue",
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
  const queued = allRows.filter((x) => records[x.id].queued);
  const recent = allRows
    .filter((x) => records[x.id].result && !records[x.id].queued)
    .sort((a, b) =>
      records[b.id].result!.at.localeCompare(records[a.id].result!.at),
    )
    .slice(0, 4);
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
          {!demo && <a href="/app/migration/records">转换记录 ↗</a>}
          <button disabled={busy} onClick={() => select(id)}>
            刷新当前款
          </button>
          <button disabled={busy || scanning} onClick={checkAll}>
            {scanning ? "正在检查…" : "检查全部 " + allRows.length + " 款"}
          </button>
        </div>
      </div>
      {!!(queued.length + recent.length) && (
        <div className="mg-queue" aria-live="polite">
          <b>
            {queued.length ? "处理中 · " + queued.length + " 款" : "最近处理"}
          </b>
          {[...queued, ...recent].map((r) => (
            <button
              key={r.id}
              className={
                !records[r.id].queued && !records[r.id].result?.ok
                  ? "issue"
                  : ""
              }
              onClick={() => select(r.id)}
            >
              {products[r.id].code} ·{" "}
              {records[r.id].queued
                ? "队列中"
                : records[r.id].result?.ok
                  ? records[r.id].skippedCart
                    ? "设置完成"
                    : "检查通过"
                  : records[r.id].cartPending
                    ? "已启用 · 待复查"
                    : "需处理"}
            </button>
          ))}
        </div>
      )}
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
          <div className="mg-contents-filters">
            <b>本批装箱清单</b>
            {Object.entries(contentsText).map(([k, t]) => {
              const filter = "contents-" + k;
              return (
                <button
                  key={k}
                  aria-pressed={category === filter}
                  onClick={() => {
                    setSearch("");
                    setChecked([]);
                    setScope("all");
                    setStatus("");
                    setCategory(category === filter ? "" : filter);
                  }}
                >
                  {t} {rows.filter((r) => scan.contents[r.id] === k).length}
                </button>
              );
            })}
          </div>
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
              const full = byProduct.get(v.product)!;
              const done = completed(full, records);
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
                            {done}/{full.length} 已完成
                          </em>
                        ) : (
                          <em className={"s-" + records[first.id].stage}>
                            {records[first.id].queued
                              ? "队列中"
                              : labels[records[first.id].stage]}
                          </em>
                        )}
                      </span>
                      <span className="mg-title">{v.title}</span>
                      {scan && (
                        <small>
                          清单 ·{" "}
                          {[
                            ...new Set(
                              g.map((r) => contentsText[scan.contents[r.id]]),
                            ),
                          ].join(" / ")}
                        </small>
                      )}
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
                              {records[x.id].queued
                                ? "队列中"
                                : labels[records[x.id].stage]}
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
  let row =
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
  const peers = data.rows.filter((x) => {
    const record = data.records[x.id];
    return (
      x.id !== id &&
      products[id].product === products[x.id].product &&
      ["active", "done"].includes(record.stage) &&
      shape(withGifts(x, record.selectedGifts).free) === shape(row.free)
    );
  });
  if (["active", "done"].includes(stage)) {
    row = {
      ...row,
      campaign: job.campaign,
      members: [
        id,
        ...peers
          .filter((x) => data.records[x.id].campaign === job.campaign)
          .map((x) => x.id),
      ],
    };
  }
  const unresolvedPeer = peers.find((x) => data.records[x.id].repair);
  const showSettings = () => document.getElementById("mg-config")?.focus();
  const after = stage === "active" || stage === "done";
  const editable =
    !job.queue &&
    actor.edit &&
    (!job.owner || job.owner.id === actor.id || actor.admin);
  const diag = f ? diagnosis(row, f, products, after) : null;
  const progressCount = completed(siblings, data.records);
  const shared = !after && peers.length > 0;
  const campaignId = after
    ? job.campaign
    : shared
      ? data.records[peers[0].id].campaign
      : undefined;
  const entry = campaignId
    ? f?.entries.find((e) => e.id === campaignId)
    : undefined;
  const currentTitle = entry
    ? entry.badge || "🎁 Free gift"
    : draftHeading(job);
  const [headingEdit, setHeadingEdit] = useState<string | null>(null);
  const [editingLive, setEditingLive] = useState(false);
  const heading = shared ? currentTitle : (headingEdit ?? currentTitle);
  const previewHeading = heading.trim() || DEFAULT_GIFT_HEADING;
  const headingDirty = editingLive && previewHeading !== currentTitle;
  const canTitle =
    editable && !busy && (!after || actor.publish) && stage !== "publishing";
  const headingOpen = !shared && (!after || editingLive);

  const skip = soldOut(f?.products[id]);
  const checking =
    stage === "todo" ||
    changed ||
    (stage === "prepared" &&
      !!oldUrl &&
      !!f &&
      shape(f.products[id].old) === shape([...base.paid, ...base.free]) &&
      !job.oldCartSkipped &&
      !job.receipts?.some((r) => r.n === 1 && r.phase === "old"));
  const part = f?.products[internalPart.id];
  const managed =
    part && row.free.some((g) => g.id === part.id) ? giftMode(part) : "other";
  const offer =
    !data.partError &&
    managed === "prepare" &&
    actor.publish &&
    ["todo", "prepared"].includes(stage) &&
    base.free.some((g) => g.id === internalPart.id) &&
    kind !== "single" &&
    checking;
  const issues =
    diag?.issues.filter(
      (i) => !(offer || data.partError) || i !== setupMessage,
    ) || [];
  if (managed !== "other" && data.partError)
    issues.push(internalPart.code + " · " + data.partError);
  const blocked = !diag || !!issues.length;
  const originalIntact =
    !!f && shape(f.products[id].old) === shape([...base.paid, ...base.free]);
  const canEdit =
    editable &&
    !!base.paid.length &&
    !base.giftSets?.length &&
    ["todo", "prepared"].includes(stage) &&
    originalIntact;
  const changeTarget =
    changed && kind === "single" && f?.ownership?.code !== target;
  const preventStart =
    !f ||
    invalid ||
    (!!data.partError && managed !== "other") ||
    (!originalIntact && changed) ||
    (blocked && !changeTarget);
  const giftCodes = row.free
    .map((g) => products[g.id].code + " × " + g.q)
    .join("、");
  const paidCodes = row.paid
    .map((g) => products[g.id].code + " × " + g.q)
    .join("、");
  const awaitingCart = pendingCart(job);
  const previousError = awaitingCart
    ? /429|限流/.test(job.lastError || "")
      ? "购物车请求受限，暂未完成验收。"
      : job.cartPending
        ? job.lastError
        : "未确认独立测试车已清空，暂未完成验收。"
    : job.lastError?.startsWith("操作未完成，")
      ? checking
        ? "上次检查未完成。点下方按钮即可重新检查。"
        : "上次检查未完成，请重试。"
      : job.lastError;
  const receipts = job.receipts || [];
  const run = (intent: Intent, phase = "") => {
    const form = new FormData();
    if (offer && (intent === "start" || intent === "enqueue")) {
      if (
        !window.confirm(
          "确认将 " +
            internalPart.code +
            " 的原商品从草稿改为赠品专用？只保留 Online Store，移除该草稿在其他渠道的待发布设置。隐藏商品页并限制单买，只在 Free 区显示 FREE。所有共用该配件的款式都会使用此状态。不会修改其他赠品。",
        )
      )
        return;
      form.set("preparePart", internalPart.id);
    }
    if (intent === "start")
      for (const part of row.free) form.append("gift", part.id);
    for (const [k, v] of Object.entries({
      id,
      version,
      intent,
      who,
      note,
      contentsRevision: data.contents?.revision || "",
      heading: previewHeading,
      previousHeading: entry?.badge ?? "",
      members: [...(row.members || [])].sort().join(","),
      openLegacy: originalIntact ? "yes" : "no",
      confirm: target,
      accept: intent === "enqueue" ? "apply" : "",
      plan: shape(row.free),
      price: String(main.price),
      phase,
      n: "1",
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
      disabled={
        !editable ||
        headingDirty ||
        busy ||
        disabled ||
        (!!unresolvedPeer &&
          !after &&
          (intent === "start" || intent === "enqueue"))
      }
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
                {job.queue
                  ? "队列中"
                  : awaitingCart
                    ? "已启用 · 待复查"
                    : job.repair
                      ? "待修复"
                      : labels[stage]}
              </em>
              <small>
                {row.scope
                  ? "飞书第 " + row.lines.join("、") + " 行"
                  : after
                    ? "同页其他款"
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
              <span>
                此商品链接共 <b>{siblings.length}</b> 个选项
              </span>
              <span className="mg-completed" aria-live="polite">
                <progress
                  max={siblings.length}
                  value={progressCount}
                  aria-label="同页转换进度"
                />
                {progressCount}/{siblings.length} 已完成
              </span>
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
                      <em
                        className={
                          "mg-variant-status " +
                          (!data.records[key].queued &&
                          data.records[key].stage === "done"
                            ? "s-done"
                            : "")
                        }
                      >
                        {statusText(data.records[key])}
                      </em>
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
                      {v.code} · {sub(v) || v.sku} ·{" "}
                      {statusText(data.records[key])}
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
          peers={peers.map((x) => products[x.id].code)}
          heading={previewHeading}
          headingControl={
            <div className="mg-heading-editor">
              {headingOpen && editable && stage !== "publishing" ? (
                <>
                  <label htmlFor="giftHeading">前台赠品标题</label>
                  <input
                    type="text"
                    id="giftHeading"
                    value={heading}
                    maxLength={120}
                    disabled={!canTitle}
                    placeholder={DEFAULT_GIFT_HEADING}
                    onChange={(event) => setHeadingEdit(event.target.value)}
                  />
                  <div className="mg-heading-actions">
                    {heading !== DEFAULT_GIFT_HEADING && (
                      <button
                        type="button"
                        className="mg-open"
                        disabled={!canTitle}
                        onClick={() => setHeadingEdit(DEFAULT_GIFT_HEADING)}
                      >
                        恢复默认
                      </button>
                    )}
                    {after ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingLive(false);
                            setHeadingEdit(null);
                          }}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="mg-primary"
                          onClick={() => run("heading")}
                          disabled={!canTitle || !headingDirty}
                        >
                          {peers.length ? "保存共用标题" : "保存标题"}
                        </button>
                      </>
                    ) : (
                      <small>随本次转换保存</small>
                    )}
                  </div>
                  {after && !!peers.length && (
                    <small>
                      保存后将同步更新 {row.members?.length} 个款式的前台标题。
                    </small>
                  )}
                </>
              ) : (
                <>
                  <div className="mg-sum">
                    <span>前台赠品标题</span>
                    {after && canTitle && entry && (
                      <button
                        type="button"
                        className="mg-open"
                        onClick={() => setEditingLive(true)}
                      >
                        修改标题
                      </button>
                    )}
                    {shared && (
                      <button
                        type="button"
                        className="mg-open"
                        disabled={busy}
                        onClick={() => select(peers[0].id)}
                      >
                        查看共用款 {products[peers[0].id].code}
                      </button>
                    )}
                  </div>
                  <b className="mg-gift-heading">
                    {(after || shared) && !entry ? "标题待核实" : currentTitle}
                  </b>
                </>
              )}
            </div>
          }
          editing={editing}
          onChange={(key) =>
            setSelected((prev) =>
              prev.includes(key)
                ? prev.filter((k) => k !== key)
                : [...prev, key],
            )
          }
        />
        <ContentsPanel
          preview={data.contents}
          changed={changed || editing || invalid}
          job={job}
          products={products}
          update={() => run("contents")}
          disabled={!editable || !actor.publish || busy || headingDirty}
          backend={store + "/products/" + original.product}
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
        {!after && unresolvedPeer && (
          <div className="mg-warn">
            同一活动的 {products[unresolvedPeer.id].code}{" "}
            需修复，请先在该款重新检查。暂不要修改本款旧设置。
          </div>
        )}
        {!editable && !job.queue && (
          <p>
            只读 ·{" "}
            {actor.edit
              ? "请由负责人操作或请管理员重新分派。"
              : "请管理员在 Management 开通编辑权限。"}
          </p>
        )}
        {data.error && <div className="mg-warn">{data.error}</div>}
        {offer && (
          <div className="mg-warn">
            {internalPart.code} · 草稿配件。确认后仅保留 Online
            Store，自动设为赠品专用，隐藏商品页、限制单买，仅显示
            FREE。无需另建商品。
          </div>
        )}
        {managed === "ready" && !data.partError && (
          <p role="status" className="mg-check">
            {internalPart.code} ·
            商品状态已更新为赠品专用，现有库存共用。仅随主品赠送，不可单买。
          </p>
        )}
        {!job.queue &&
          !changeTarget &&
          diag &&
          !!issues.length &&
          stage !== "publishing" && (
            <div className="mg-warn">{issues.join(" · ")}</div>
          )}
        {["todo", "prepared"].includes(stage) &&
          diag?.checks.map((t) => (
            <p className="mg-check" key={t}>
              {t}
            </p>
          ))}
        {!editing && (
          <section className="mg-next" aria-label="本款转换步骤">
            <div className="mg-next-body" aria-live="polite">
              {(failure || previousError) && (
                <div role="alert" className="mg-warn">
                  {failure || previousError}
                </div>
              )}
              {busy ? (
                <strong>正在处理 {original.code}…</strong>
              ) : job.queue ? (
                <div>
                  <strong>
                    {original.code} ·{" "}
                    {after
                      ? skip
                        ? "已启用，正在核对设置"
                        : "已启用，正在检查购物车"
                      : "已加入队列"}
                  </strong>
                  <p>
                    遇到限流会自动等待重试，可继续处理其他款式。结果会显示在页顶及站内通知。
                  </p>
                </div>
              ) : after ? (
                <>
                  <div>
                    <strong>
                      {awaitingCart && !blocked
                        ? "活动已启用 · 购物车待复查"
                        : job.repair || blocked
                          ? "活动已启用 · 需要复查"
                          : stage === "done"
                            ? job.skippedCart
                              ? "✓ 设置已完成 · 当时主品缺货，未实测购物车"
                              : "✓ 已完成 · 领取和拒赠检查通过"
                            : "已启用 · 待检查购物车"}
                    </strong>
                    <div className="mg-row">
                      {external(product(main), "检查前台")}
                      {external(url(main), "检查后台")}
                      {newUrl && external(newUrl, "查看新设置")}
                    </div>
                    {awaitingCart && !blocked ? (
                      <p>无需重设赠品。重新检查只核对现有设置和购物车。</p>
                    ) : (
                      job.repair && (
                        <p>请根据提示修复后再检查。活动仍在运行。</p>
                      )
                    )}
                  </div>
                  <div className="mg-row">
                    {!awaitingCart &&
                      !job.repair &&
                      button("repair", "标记问题", false, "", false)}
                    {button(
                      "enqueue",
                      "重新检查",
                      !actor.publish || !f,
                      "",
                      false,
                    )}
                  </div>
                </>
              ) : stage === "publishing" ? (
                <>
                  <div>
                    <strong>同步待确认</strong>
                    <p>请先核实新设置，重试只会继续本次任务。</p>
                  </div>
                  {button("enqueue", "继续检查", !actor.publish || !f)}
                </>
              ) : (
                <>
                  <div>
                    <strong>
                      {checking && preventStart
                        ? "请先解决上方提示"
                        : !actor.publish
                          ? "请由有赠品编辑权限的同事启用"
                          : kind === "kit"
                            ? diag?.clean
                              ? "已读到改后组合"
                              : "旧设置只移出 " + giftCodes
                            : kind === "single"
                              ? "在原 PK 功能完成转码后启用"
                              : "确认原赠送已停止后启用"}
                    </strong>
                    <p>
                      {kind === "kit" && !diag?.clean
                        ? "保留 " + original.code + " 和 " + paidCodes + "。"
                        : ""}

                      {actor.publish
                        ? skip
                          ? "主品缺货，跳过购物车实测，仍会核对旧组合和新活动。"
                          : checking && oldUrl && originalIntact
                            ? "自动检查原购物车。旧设置保存后回来点启用。"
                            : "核对通过后自动启用，并实测领取和拒赠。"
                        : "此步仅保存方案。"}
                    </p>
                  </div>
                  {checking ? (
                    preventStart ? (
                      <button onClick={refresh}>重新读取商品</button>
                    ) : kind === "plain" &&
                      actor.publish &&
                      stage === "todo" ? (
                      button("enqueue", "已停止原赠送，启用并加入队列")
                    ) : (
                      button(
                        "start",
                        oldUrl && originalIntact && actor.publish
                          ? "去旧设置修改 ↗"
                          : "保存方案",
                        preventStart,
                      )
                    )
                  ) : (
                    <div className="mg-row">
                      {oldUrl && (
                        <a
                          className="mg-go"
                          href={oldUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          旧设置 ↗
                        </a>
                      )}
                      {button(
                        "enqueue",
                        "启用并加入队列",
                        !actor.publish ||
                          !f ||
                          (!!data.partError && managed !== "other"),
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        )}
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
              !skip &&
              !job.oldCartSkipped &&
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
            {row.paid.map((g) => partLine(g, "组件"))}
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
            {!demo && (
              <a href={"/app/migration/records?variant=" + id}>
                查看本款变更明细 ↗
              </a>
            )}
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
