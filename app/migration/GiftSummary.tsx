import { batchOf, targetCode } from "./grouping";
import {
  type Facts,
  type Job,
  type Part,
  type Product,
  type Row,
  store,
  shape,
} from "./model";

export function GiftSummary({
  row,
  base = row,
  products,
  facts,
  job,
  clean,
  demo,
  editing = false,
  onChange,
  manual = false,
}: {
  row: Row;
  base?: Row;
  products: Record<string, Product>;
  facts: Facts | null;
  job: Job;
  clean: boolean;
  demo?: boolean;
  editing?: boolean;
  onChange?: (id: string) => void;
  manual?: boolean;
}) {
  const kind = batchOf(row),
    original = products[row.id],
    target = targetCode(row, products);
  const active = job.stage === "active" || job.stage === "done";
  const before = job.before ?? facts;
  const parts = [...base.paid, ...base.free];
  const gifts = new Set(row.free.map((p) => p.id));
  const deals = facts?.entries
    .filter(
      (e) =>
        e.kind === "deal" &&
        (!e.triggerVariants?.length || e.triggerVariants.includes(row.id)),
    )
    .map((e) => e.pct + "%")
    .join("、");
  const money = (x: number) =>
    "£" +
    (x / 100).toLocaleString("en-GB", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  function line(p: Part, old: boolean) {
    const v = (old ? before : facts)?.products[p.id],
      info = v ?? products[p.id];
    const gift = gifts.has(p.id);
    const name =
      info.title +
      (info.variant === "Default Title" ? "" : " · " + info.variant);
    return (
      <div className={"mg-piece" + (gift ? " free" : "")} key={p.id}>
        {v?.image && (
          <img
            alt=""
            src={v.image}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        )}
        <div>
          <a
            target="_blank"
            rel="noreferrer"
            href={store + "/products/" + info.product + "/variants/" + p.id}
          >
            {info.code || info.sku} × {p.q}
          </a>
          <span>{name}</span>
        </div>
        {editing && old ? (
          <label>
            <input
              type="checkbox"
              aria-label={"赠品 " + info.code}
              checked={gift}
              onChange={() => onChange?.(p.id)}
            />
            赠品
          </label>
        ) : (
          <small>
            {old ? (gift ? "赠品" : "付费") : gift ? "FREE" : "保留"}
            {!old && gift && v && <span>库存 {v.qty}</span>}
          </small>
        )}
      </div>
    );
  }
  const code = (p: Part) => products[p.id].code + " × " + p.q;
  const known = before?.products[row.id]?.old;
  const mismatch = base.paid.length && known && shape(known) !== shape(parts);
  const changes = mismatch && !job.before && !clean;
  return (
    <>
      <div className="mg-pair mg-compare">
        <section className="mg-panel">
          <div className="mg-bar">
            改前
            <em>
              {job.before
                ? "原记录"
                : known && base.paid.length && shape(known) === shape(parts)
                  ? "当前组成"
                  : "清单记录"}
            </em>
          </div>
          <strong>
            {original.code} ·{" "}
            {base.paid.length ? "PK 内全部组件" : "原有 Barcode"}
          </strong>
          {editing && <small>勾选要送的组件，未勾选的留在套装内。</small>}
          {!base.paid.length && (
            <small>以下为清单赠品，需核对原包装及线下赠送。</small>
          )}
          {changes && (
            <div className="mg-warn">
              现有组成与清单不同，请先核对。当前实际组件为{" "}
              {known?.length
                ? known
                    .map(
                      (p) =>
                        (facts?.products[p.id]?.code ||
                          products[p.id]?.code ||
                          p.id) +
                        " × " +
                        p.q,
                    )
                    .join("、")
                : "空"}
              。
            </div>
          )}
          {parts.map((p) => line(p, true))}
          {base.giftSets?.map((g) => (
            <a
              key={g.id}
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.cinegearpro.co.uk/products/" +
                g.handle +
                "?variant=" +
                g.id
              }
            >
              {g.code} · 保留零售组合 ↗
            </a>
          ))}
          <div className="mg-cart-summary">
            <small>购物车预览 · 1 件</small>
            <div>
              {original.code}
              <b>{money(before?.products[row.id]?.price ?? original.price)}</b>
            </div>
            <small>
              {base.paid.length ? "只显示套装，无法拒赠。" : "原赠品不单列。"}
            </small>
          </div>
        </section>
        <section className="mg-panel new" id="mg-config" tabIndex={-1}>
          <div className="mg-bar">
            改后
            <em>
              {job.stage === "publishing"
                ? "待核实"
                : active
                  ? demo
                    ? "模拟启用"
                    : "已启用"
                  : manual
                    ? "手动调整"
                    : job.draft
                      ? "已保存 · 未启用"
                      : "系统建议"}
            </em>
          </div>
          <strong>
            {kind === "single"
              ? (clean ? "主品 Barcode · " : "候选 Barcode · ") + target
              : target + " · " + (kind === "kit" ? "保留 PK" : "条码不变")}
          </strong>
          {row.paid.map((p) => line(p, false))}
          <b className="mg-free-label">Free Gift · 每件主品另送</b>
          {row.free.map((p) => line(p, false))}
          <div className="mg-cart-summary">
            <small>购物车预览 · 1 件</small>
            <div>
              {target}
              <b>{money(facts?.products[row.id]?.price ?? original.price)}</b>
            </div>
            {row.free.map((p) => (
              <div key={p.id}>
                {code(p)}
                <b>FREE</b>
              </div>
            ))}
            <small>
              No thanks 只加主品。{deals ? "现有搭配优惠 " + deals + "。" : ""}
            </small>
          </div>
        </section>
      </div>
    </>
  );
}
