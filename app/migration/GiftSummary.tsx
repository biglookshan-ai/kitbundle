import { batchOf, targetCode } from "./grouping";
import { type Facts, type Job, type Product, type Row, store } from "./model";

export function GiftSummary({
  row,
  products,
  facts,
  job,
  clean,
  demo,
}: {
  row: Row;
  products: Record<string, Product>;
  facts: Facts | null;
  job: Job;
  clean: boolean;
  demo?: boolean;
}) {
  const kind = batchOf(row),
    original = products[row.id].code,
    target = targetCode(row, products);
  const paid = row.paid.reduce((n, p) => n + p.q, 0);
  const show = (parts: { id: string; q?: number }[]) =>
    parts
      .map(
        (g) => (products[g.id]?.code || "待核对") + " × " + (g.q ?? "待核对"),
      )
      .join("、");
  const set = row.giftSets?.[0],
    stage = job.stage;
  const gifts =
    job.draft?.giftProducts.map((g) => ({
      id: g.variantIds?.[0]?.split("/").pop() || "",
      q: g.qty,
    })) ?? row.free;
  const state =
    stage === "publishing"
      ? "同步待核实"
      : stage === "active" || stage === "done"
        ? demo
          ? "模拟启用"
          : "已启用"
        : job.draft
          ? "待办 · 未启用"
          : "预览 · 未生成";
  const verified = stage !== "todo" && stage !== "prepared";
  const settled = verified || (kind !== "plain" && clean);
  const deals = facts?.entries
    .filter(
      (e) =>
        e.kind === "deal" &&
        (!e.triggerVariants?.length || e.triggerVariants.includes(row.id)),
    )
    .map((e) => e.pct + "%")
    .join("、");
  return (
    <>
      <div className="mg-pair mg-compare">
        <section className="mg-panel">
          <div className="mg-bar">
            改前<em>原记录</em>
          </div>
          <strong>
            {original} · {kind === "plain" ? "单品" : "套装"}
          </strong>
          {kind === "plain" ? (
            <p>
              未匹配到主品的旧设置。
              {set
                ? "赠品组合 " + set.code + " 含以下单件。"
                : "原赠送方式需核实。"}
            </p>
          ) : (
            <p>PK 内含 {paid} 件付费组件和赠品，预计购物车只显示主品。</p>
          )}
          <div className="mg-before">
            {kind === "plain" ? "原清单赠品" : "PK 内赠品"}
            <b>{show(row.free)}</b>
          </div>
          {row.giftSets?.map((g, i) => (
            <a
              key={g.id}
              href={
                "https://www.cinegearpro.co.uk/products/" +
                g.handle +
                "?variant=" +
                g.id
              }
              target="_blank"
              rel="noreferrer"
            >
              {i ? "同编号另一页" : "指定组合页"} · {g.code}{" "}
              {facts?.setChecks?.[g.id] ? "✓" : "待核"} ↗
            </a>
          ))}
        </section>
        <section className="mg-panel new" id="mg-config" tabIndex={-1}>
          <div className="mg-bar">
            改后<em>{state}</em>
          </div>
          <strong>
            {kind === "single"
              ? (clean ? "主品 Barcode · " : "候选 Barcode · ") + target
              : target + " · " + (kind === "kit" ? "保留 PK" : "条码不变")}
          </strong>
          {kind === "kit" && <p>保留 {show(row.paid)}</p>}
          {kind === "single" && (
            <p>
              {clean
                ? "已核实本款唯一持有该条码。"
                : "仅保留单件主品，须由原 PK 功能完成转码。"}
            </p>
          )}
          <div className="mg-before">
            Free Gift · 每件主品另送<b>{show(gifts)}</b>
          </div>
          <small>
            只限本款，可选 No thanks 拒绝整组。
            {deals ? "现有搭配优惠 " + deals + "。" : ""}
          </small>
        </section>
      </div>
      <div className="mg-changes">
        <h3>{settled ? "独立赠品" : "需要修改"}</h3>
        {settled ? (
          <p>
            {verified
              ? "已确认原赠送交接。"
              : "已核实旧组合不含赠品，无需重复移除。"}
          </p>
        ) : (
          <p>
            {kind === "kit"
              ? "在旧设置中只移出下列赠品，保留整个付费套装和原 PK。"
              : kind === "plain"
                ? set
                  ? "将 " + set.code + " 拆成以下单件赠送，保留零售组合。"
                  : "保留主品条码，核对包装并停止原来的赠送流程。"
                : "先拆出下列赠品，由原 PK 功能交接库存和条码。本页只设置赠品。"}
            {kind === "plain" && set ? "请先确认包装和仓库不会重复送。" : ""}
          </p>
        )}
        {gifts.map((g, i) => {
          const item = products[g.id],
            actual = facts?.products[g.id],
            v = actual || item;
          if (!v || !item)
            return (
              <div key={i} className="mg-warn">
                待办中的赠品款式 {g.id} 需核实
              </div>
            );
          return (
            <div className="mg-gift-line" key={g.id}>
              {actual?.image ? (
                <img alt="" src={actual.image} loading="lazy" />
              ) : (
                <span />
              )}
              <div>
                <b>{v.title}</b>
                {v.variant !== "Default Title" && " · " + v.variant}
                <small className="mg-gift-meta">
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={
                      "https://www.cinegearpro.co.uk/products/" +
                      v.handle +
                      "?variant=" +
                      v.id
                    }
                  >
                    {item.code} ↗
                  </a>
                  　
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={
                      store + "/products/" + v.product + "/variants/" + v.id
                    }
                  >
                    后台链接 ↗
                  </a>
                  {actual && actual.code !== item.code
                    ? "　当前条码 " + (actual.code || "空")
                    : ""}
                  <span>库存 {actual?.qty ?? "待查"}</span>
                </small>
              </div>
              <strong>FREE × {g.q}</strong>
            </div>
          );
        })}
      </div>
    </>
  );
}
