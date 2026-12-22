import {
  ownerLabels,
  ownershipState,
  store,
  type BarcodeLink,
  type Facts,
  type Row,
  type Product,
} from "./model";
import { batchOf, targetCode } from "./grouping";
const status = (s: string) =>
  s === "ACTIVE"
    ? "已启用"
    : s === "DRAFT"
      ? "草稿"
      : s === "ARCHIVED"
        ? "已归档"
        : s;
const admin = (p: Pick<BarcodeLink, "id" | "product">) =>
  store + "/products/" + p.product + "/variants/" + p.id;
export function Ownership({
  row,
  products,
  facts,
}: {
  row: Row;
  products: Record<string, Product>;
  facts: Facts | null;
}) {
  const kind = batchOf(row);
  if (kind === "kit") return null;
  const state = facts ? ownershipState(row, facts, products) : "unknown";
  const info = facts?.ownership,
    original = products[row.id],
    target = targetCode(row, products);
  const child = kind === "single" ? products[row.paid[0].id] : null;
  if (!child && state === "main") return null;
  const refs = info?.refs || [];
  const active = refs.filter((v) => v.status === "ACTIVE");
  const other = refs.filter((v) => v.status !== "ACTIVE");
  return (
    <section
      className={"mg-owner " + (state === "main" ? "clear" : "")}
      aria-label="主品条码归属"
    >
      <div className="mg-bar">
        <b>
          {child && state !== "main" ? "候选条码" : "主品条码"} · {target}
        </b>
        <em>{ownerLabels[state]}</em>
      </div>
      {child && (
        <div className="mg-row">
          <span>来自 {original.code} 剩下的付费单件</span>
          {info?.child ? (
            <a href={admin(info.child)} target="_blank" rel="noreferrer">
              旧子链接 · {status(info.child.status)} ↗
            </a>
          ) : (
            <span>旧子链接待核实</span>
          )}
          <span>{child.sku}</span>
        </div>
      )}
      {child && original.sku !== child.sku && (
        <strong>主品与旧子链接的 SKU 不同，请先核对型号。</strong>
      )}
      {state === "child" ? (
        <p>
          不可直接复制条码。请先核对库存和其他 PK 引用，保留仍被使用的旧子链接。
        </p>
      ) : state === "main" ? (
        <p>已核实本款所在商品是该条码唯一的主品链接。</p>
      ) : (
        <p>条码必须只归属于当前主品链接。未核实前不能启用赠品。</p>
      )}
      {info && state !== "child" && state !== "main" && (
        <div className="mg-row">
          {info.owners.map((v) => (
            <a key={v.id} href={admin(v)} target="_blank" rel="noreferrer">
              持有款式 {v.id} · {status(v.status)} ↗
            </a>
          ))}
        </div>
      )}
      {original.code === "PK2044" && (
        <p>
          <strong>
            旧子链接同页还有{" "}
            <a
              target="_blank"
              rel="noreferrer"
              href={admin({ product: "6727281836111", id: "39949243547727" })}
            >
              533647 ↗
            </a>
            ，请勿删除整页。
          </strong>
        </p>
      )}
      {child && info && (
        <details>
          <summary>
            其他 PK 引用 · {refs.length} 款（已启用 {active.length}）
            {info.incomplete ? " · 部分未核实" : ""}
          </summary>
          <small>
            按 2026-12-21 已知旧设置复查，仅统计直接引用该子款式的其他
            PK。引用不占用主品条码。
          </small>
          <div className="mg-row">
            {[...active, ...other].map((v) => (
              <a key={v.id} href={admin(v)} target="_blank" rel="noreferrer">
                {v.code || v.id} · {status(v.status)} ↗
              </a>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
