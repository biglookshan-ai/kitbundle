import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useState } from "react";
import { requireWorkspaceActor, privateHeaders } from "../team/auth.server";
import prisma from "../db.server";
import { shop } from "../migration/model";
import { summarize } from "../migration/records.server";
import css from "../migration/records.css?url";
export const links = () => [{ rel: "stylesheet", href: css }];
export async function loader({ request }: LoaderFunctionArgs) {
  await requireWorkspaceActor(request, "migration", false);
  const events = await prisma.workspaceEvent.findMany({
    where: { shop, module: { in: ["migration", "migration-audit"] } },
    select: {
      target: true,
      actorName: true,
      createdAt: true,
      action: true,
      outcome: true,
      title: true,
      detailJson: true,
      module: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return json(
    {
      items: summarize(events),
      variant: new URL(request.url).searchParams.get("variant") || "",
    },
    { headers: privateHeaders() },
  );
}
const categories = [
  ["all", "全部记录"],
  ["basic", "仅套装与赠品"],
  ["product", "涉及商品属性"],
  ["review", "需要复查"],
] as const;
const date = (s: string) =>
  new Date(Date.parse(s) + 8 * 3600000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
export default function Records() {
  const { items, variant } = useLoaderData<typeof loader>();
  const [key, setKey] = useState("all"),
    [query, setQuery] = useState(variant),
    [tag, setTag] = useState(""),
    [status, setStatus] = useState("");
  type Item = (typeof items)[number];
  const match = (r: Item, k: string) =>
    k === "all" || r.panel === k || (k === "review" && r.reasons.length > 0);
  const filtered = items.filter(
    (r) =>
      match(r, key) &&
      (!tag || r.flags.includes(tag)) &&
      (!status || (status === "done" ? r.done : !r.done)) &&
      r.search.includes(query.trim().toLowerCase()),
  );
  const reset = () => {
    setKey("all");
    setQuery("");
    setTag("");
    setStatus("");
  };
  return (
    <main className="kbr">
      <header>
        <div>
          <a
            href={
              "/app/migration" +
              (variant ? "?variant=" + encodeURIComponent(variant) : "")
            }
          >
            ← 赠品转换
          </a>
          <h1>转换记录</h1>
        </div>
        <a className="kbr-refresh" href="/app/migration/records">
          刷新全部
        </a>
      </header>
      <nav aria-label="变更分类">
        {categories.map(([k, title]) => (
          <button
            key={k}
            aria-pressed={key === k}
            onClick={() => {
              reset();
              setKey(k);
            }}
          >
            <span>{title}</span>
            <strong>{items.filter((r) => match(r, k)).length}</strong>
          </button>
        ))}
      </nav>
      <p>
        按主品款式汇总，重试不重复计数。复查可与其他分类重叠。仅套装与赠品表示未记录到商品属性变化。
      </p>
      <section className="kbr-filters">
        <input
          type="search"
          aria-label="搜索转换记录"
          value={query}
          placeholder="搜索 PK、条码、SKU、商品或操作人"
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="变更项目"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
        >
          <option value="">全部变更项目</option>
          {[
            "前台上架",
            "条码变更",
            "单卖保护",
            "商品清单",
            "商品状态",
            "旧套装",
            "Free Gift",
            "赠品标题",
            "未测购物车",
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="转换进度"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">全部进度</option>
          <option value="done">转换已完成</option>
          <option value="todo">转换未完成</option>
        </select>
        <button onClick={reset}>清除筛选</button>
      </section>
      <div className="kbr-count" aria-live="polite">
        共 {filtered.length} 款 · 转换完成{" "}
        {filtered.filter((r) => r.done).length} 款 <span>时间为北京时间</span>
      </div>
      {!filtered.length && (
        <section className="kbr-none">没有符合条件的记录</section>
      )}
      {filtered.map((r) => (
        <article key={r.id}>
          <div className="kbr-summary">
            <div>
              <div className="kbr-code">
                <b>{r.code}</b>
                <em className={r.done ? "ok" : ""}>{r.status}</em>
                {!!r.reasons.length && <em className="warn">需复查</em>}
              </div>
              <h2>{r.title}</h2>
              <p>
                {r.variant !== "Default Title" && r.variant + " · "}
                {r.sku}
              </p>
            </div>
            <div>
              <div className="kbr-code">
                {r.panel === "product" ? (
                  <em className="attr">商品属性</em>
                ) : r.panel === "basic" ? (
                  <em>仅套装与赠品</em>
                ) : (
                  <em>待核实变更</em>
                )}
                {r.flags.map((t) => (
                  <em key={t}>{t}</em>
                ))}
              </div>
              {r.changes.map((c) => (
                <div key={c} className="kbr-change">
                  {c}
                </div>
              ))}
              {r.gifts && (
                <div>
                  {r.active ? "已启用" : "方案"} · {r.main}{" "}
                  <strong className="free">＋ FREE {r.gifts}</strong>
                </div>
              )}
              {r.shared && <p>与 {r.shared} 共用活动</p>}
              {r.done && <p>购物车 · {r.cart}</p>}
            </div>
            <div>
              <b>{r.who}</b>
              <p>{date(r.last)}</p>
              <a href={"/app/migration?variant=" + r.id}>查看本款 →</a>
            </div>
          </div>
          {r.reasons.length > 0 && (
            <div className="kbr-reason">{r.reasons.join(" · ")}</div>
          )}
          <details open={variant === r.id || undefined}>
            <summary>变更明细与提示 · {r.timeline.length} 条</summary>
            <div className="kbr-detail">
              <a href={r.admin} target="_blank" rel="noreferrer">
                主品后台 ↗
              </a>
              {r.linked.map(([label, href]) => (
                <a key={label} href={href} target="_blank" rel="noreferrer">
                  {label} 后台 ↗
                </a>
              ))}
              {r.observed && <div>旧套装组成（前后回读） · {r.observed}</div>}
              <p>
                记录的是工作台操作人和检查时间。Shopify
                或旧设置中的手动修改，只能核对前后差异。
                {r.legacy && "早期记录可能缺少提示和商品属性明细。"}
              </p>
              {r.timeline.map((t, i) => (
                <div className="kbr-event" key={i}>
                  <p>
                    {date(t.at)} · {t.who}
                  </p>
                  <div>
                    <b>{t.title}</b> · {t.status}
                    {t.lines.map((line, j) => (
                      <p key={j}>{line}</p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        </article>
      ))}
    </main>
  );
}
