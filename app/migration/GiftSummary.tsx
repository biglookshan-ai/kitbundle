import { DEFAULT_GIFT_HEADING } from "../models/gift-campaign";
import type { ReactNode } from "react";
import { useState } from "react";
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
  peers = [],
  heading = DEFAULT_GIFT_HEADING,
  headingControl,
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
  peers?: string[];
  heading?: string;
  headingControl?: ReactNode;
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
          <span className="mg-price">
            {gift && info.price === 0 ? (
              "仅随主品赠送"
            ) : gift && !old ? (
              <s>{money(info.price * p.q)}</s>
            ) : (
              "单价 " + money(info.price)
            )}
          </span>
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
            {old ? (gift ? "赠品" : "组件") : gift ? "FREE" : "组件"}
            {!old && gift && v && <span>库存 {v.qty}</span>}
          </small>
        )}
      </div>
    );
  }
  const [count, setCount] = useState(1);
  const [decline, setDecline] = useState(false);
  const price = (id: string) =>
    facts?.products[id]?.price ?? products[id].price;
  const oldUnit = before?.products[row.id]?.price ?? original.price;
  const newUnit = price(row.id);
  const old = job.receipts?.find((r) => r.phase === "old" && r.n === count);
  const next =
    active &&
    !job.queue &&
    !job.repair &&
    !job.cartPending &&
    oldUnit === newUnit
      ? job.receipts?.find(
          (r) => r.phase === (decline ? "no" : "yes") && r.n === count,
        )
      : undefined;
  const oldTotal = old?.total ?? oldUnit * count,
    newTotal = next?.total ?? newUnit * count;
  const delta = newTotal - oldTotal;
  function cart(updated: boolean) {
    const receipt = updated ? next : old;
    const mainCode = updated ? target : original.code;
    const unit = updated ? newUnit : oldUnit;
    return (
      <section className={"mg-panel" + (updated ? " new" : "")}>
        <div className="mg-bar">
          {updated ? "改后" : "改前"} · 前台预览<b>{money(unit)}</b>
        </div>
        <div className="mg-store">
          {updated ? (
            <>
              <b className="mg-gift-heading">{heading}</b>
              {row.free.map((g) => (
                <div key={g.id} className="mg-sample">
                  {facts?.products[g.id]?.image && (
                    <img src={facts.products[g.id].image} alt="" />
                  )}
                  <span>
                    {g.q} × {products[g.id].title.replace(/^[#\s]+/, "")}
                  </span>
                  <b>FREE</b>
                </div>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={decline}
                  onChange={(e) => setDecline(e.target.checked)}
                />{" "}
                No thanks · 不领取赠品
              </label>
            </>
          ) : (
            <>
              <b>{original.title}</b>
              <p>
                {base.paid.length
                  ? "套装内含赠品，不能单独拒赠。"
                  : "原赠品不单列，请核对原赠送方式。"}
              </p>
            </>
          )}
        </div>
        <div className="mg-add">Add to cart · {money(unit * count)}</div>
        <div className="mg-cart-summary">
          <div>
            购物车{" "}
            <em>
              {receipt
                ? (demo
                    ? "模拟"
                    : receipt.source === "storefront"
                      ? "独立车实测"
                      : "实测") +
                  " · " +
                  receipt.at.slice(0, 16).replace("T", " ") +
                  " UTC"
                : "预计"}
            </em>
          </div>
          <div>
            {mainCode} × {count}
            <b>
              {money(
                receipt?.lines.find((l) => l.id === row.id)?.net ??
                  unit * count,
              )}
            </b>
          </div>
          {updated &&
            !decline &&
            row.free.map((g) => (
              <div key={g.id} className="mg-gift-amount">
                {products[g.id].code} × {count * g.q}
                <b>
                  {price(g.id) === 0 ? (
                    "FREE"
                  ) : (
                    <>
                      <s>{money(price(g.id) * g.q * count)}</s> FREE · £0.00
                    </>
                  )}
                </b>
              </div>
            ))}
          {updated && decline && <small>只加主品，记录拒赠。</small>}
        </div>
        <div className="mg-sum">
          {receipt ? "购物车合计" : "预计合计"}
          <strong>{money(updated ? newTotal : oldTotal)}</strong>
        </div>
      </section>
    );
  }
  const known = before?.products[row.id]?.old;
  const mismatch = base.paid.length && known && shape(known) !== shape(parts);
  const changes = mismatch && !clean;
  return (
    <>
      <div className="mg-pair mg-compare">
        <section className="mg-panel">
          <div className="mg-bar">
            改前 · {base.paid.length ? "Bundles.app" : "原设置"}
            <em>
              {job.before && !mismatch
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
          <div className="mg-sum">
            主品售价<b>{money(oldUnit)}</b>
          </div>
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
          <small>组件单价仅供参考，套装按主品售价结算。</small>
        </section>
        <section className="mg-panel new" id="mg-config" tabIndex={-1}>
          <div className="mg-bar">
            改后
            <em>
              {job.queue
                ? "处理中"
                : job.stage === "publishing"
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
          <b className="mg-free-label">
            ① Bundles.app ·{" "}
            {kind === "kit"
              ? "保留组合"
              : kind === "single"
                ? "移除旧 PK"
                : "无旧 PK"}
          </b>
          <strong>
            {kind === "single"
              ? (clean ? "主品 Barcode · " : "候选 Barcode · ") + target
              : target + " · " + (kind === "kit" ? "保留 PK" : "条码不变")}
          </strong>
          {kind === "kit" ? (
            row.paid.map((p) => line(p, false))
          ) : kind === "single" ? (
            <small>
              原 {original.code} 拆出赠品后只剩单件。通过原 PK
              功能转码并核对唯一主品，本页不改条码。
            </small>
          ) : (
            <small>沿用原商品和条码，先停止原赠送。</small>
          )}
          <b className="mg-free-label mg-gift-label">② KitBundle · Free Gift</b>
          {headingControl}
          <div className="mg-sum">
            主品 {target} × 1<b>{money(newUnit)}</b>
          </div>
          {row.free.map((p) => line(p, false))}
          <small>
            {peers.length
              ? (active ? "与 " : "通过检查后与 ") +
                peers.join("、") +
                " 共用一条活动。"
              : "同页赠品和数量相同的款式，逐款检查后共用活动。"}
            {deals ? " 原搭配优惠 " + deals + " 保留。" : ""}
          </small>
        </section>
      </div>
      <div className="mg-plan-head">
        <b>前台与购物车预览</b>
        <div className="mg-row">
          {[1, 2].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === count}
              onClick={() => setCount(n)}
            >
              {n} 件
            </button>
          ))}
        </div>
      </div>
      <div className="mg-pair mg-compare mg-pricing">
        {cart(false)}
        {cart(true)}
      </div>
      <div
        className={delta || oldUnit !== newUnit ? "mg-warn" : "mg-sum mg-delta"}
      >
        <b>
          {old && next && !demo ? "实测" : "预计"}差额{" "}
          {delta > 0 ? "+" : delta < 0 ? "−" : ""}
          {money(Math.abs(delta))}
        </b>
        <span>
          {oldUnit !== newUnit
            ? "主品售价有变化，请复核。"
            : delta
              ? "金额不一致，请复核。"
              : old && next
                ? "改前改后合计一致。"
                : "按主品单独购买估算，不计其他搭配优惠。"}
        </span>
      </div>
    </>
  );
}
