import type { Facts, Inventory, Product, Row } from "./model";
type Catalog = Record<string, Product>;
export function groupProducts(rows: Row[], products: Catalog) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const id = products[row.id].product;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return [...groups.values()];
}

export function nestedKind(part: Product | Inventory) {
  if ("old" in part && (part.old.length || part.legacyChild || part.native))
    return "含组合";
  return /^PK/i.test(part.code.trim()) ? "PK 编号" : "";
}
export function nestedParts(row: Row, catalog: Catalog, f?: Facts | null) {
  return row.free.flatMap((g) => {
    const p = f?.products[g.id] || catalog[g.id];
    if (!p || !nestedKind(p)) return [];
    return [
      { id: p.id, code: p.code, role: "赠品", q: g.q, kind: nestedKind(p) },
    ];
  });
}

export function giftType(row: Row) {
  if (row.free.length > 1) return "different";
  return row.free[0]?.q === 1 ? "one" : "repeated";
}
export const giftTypes = {
  one: "单件赠品",
  repeated: "同款多件",
  different: "多种赠品",
};
export function groupLabel(row: Row) {
  return row.giftSets?.length ? "赠品组合拆分" : giftTypes[giftType(row)];
}
export function giftSearch(row: Row, products: Catalog) {
  return [
    ...row.free.flatMap((g) => {
      const v = products[g.id];
      return [v.code, v.sku, v.title, v.variant, v.id];
    }),
    ...(row.giftSets || []).flatMap((g) => [g.code, g.id]),
  ];
}

// Fixed from the original composition so a handoff cannot move work to another batch.
export const batches = [
  { id: "kit", title: "保留 PK", detail: "只拆赠品，保留付费组件" },
  {
    id: "plain",
    title: "保留原有 Barcode",
    detail: "主品不变，核对原赠送方式",
  },
  {
    id: "single",
    title: "PK 转 Barcode",
    detail: "另行交接条码、库存和旧子链接",
  },
] as const;
export function batchOf(row: Row) {
  if (!row.paid.length) return "plain";
  return row.paid.length === 1 && row.paid[0].q === 1 ? "single" : "kit";
}
export function sameBatch(rows: Row[]) {
  return new Set(rows.map(batchOf)).size === 1;
}
export function targetCode(row: Row, products: Catalog) {
  return batchOf(row) === "single"
    ? products[row.paid[0].id]?.code
    : products[row.id]?.code;
}

// Keep the listed variant at the head of each product group. Start with
// fewer gift units and leave retail gift sets for separate verification.
export function batchRows(rows: Row[], kind: ReturnType<typeof batchOf>) {
  const units = (r: Row) => r.free.reduce((n, g) => n + g.q, 0);
  return rows
    .filter((r) => batchOf(r) === kind)
    .sort(
      (a, b) =>
        Number(b.scope) - Number(a.scope) ||
        Number(!!a.giftSets?.length) - Number(!!b.giftSets?.length) ||
        units(a) - units(b),
    );
}
