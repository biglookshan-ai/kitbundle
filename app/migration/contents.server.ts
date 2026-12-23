import type { Track } from "./audit.server";
import { createHash } from "node:crypto";
import type { CatalogAdmin } from "../team/catalog.server";
import { withProductWrite } from "../models/product-write.server";
import { products, rows, inspect } from "./catalog.server";
import {
  exactEntry,
  shop,
  withGifts,
  type Row,
  type RecordView,
} from "./model";
import { scopeFor } from "./sharing.server";
import {
  planContents,
  type ContentsPreview,
  type Description,
  type ContentsKind,
} from "./contents";
const read = `query GiftDescriptions($ids:[ID!]!) {
  nodes(ids:$ids) {
    ... on Product { id descriptionHtml variantsCount { count } }
  }
}`;
const update = `mutation UpdateGiftDescription($product:ProductUpdateInput!) {
  productUpdate(product:$product) {
    product { id descriptionHtml }
    userErrors { field message }
  }
}`;
type Latest = Record<string, RecordView>;
const product = (r: Row) => "gid://shopify/Product/" + products[r.id].product;
function group(row: Row, latest: Latest) {
  return rows
    .filter((r) => product(r) === product(row))
    .map((r) => withGifts(r, latest[r.id]?.job.selectedGifts));
}
async function load(
  admin: CatalogAdmin,
  ids: string[],
): Promise<Description[]> {
  const result = await (
    await admin.graphql(read, { variables: { ids } })
  ).json();
  if (result.errors?.length || result.data?.nodes?.length !== ids.length)
    throw Error("未读到商品描述，请刷新。");
  return result.data.nodes;
}
async function readOne(admin: CatalogAdmin, row: Row) {
  const [doc] = await load(admin, [product(row)]);
  if (
    !doc ||
    doc.id !== product(row) ||
    typeof doc.descriptionHtml !== "string"
  )
    throw Error("未读到商品描述，请刷新。");
  return doc;
}
function prepare(
  doc: Description,
  base: Row,
  latest: Latest,
  finishing = false,
) {
  const siblings = group(base, latest),
    row = siblings.find((r) => r.id === base.id)!;
  const { preview: p, next } = planContents(doc, row, siblings, products);
  const ready = p.affected.every((id) => {
    const job = latest[id]?.job;
    return (
      job?.stage === "done" &&
      !job.repair &&
      !job.cartPending &&
      (!job.queue || (finishing && id === base.id))
    );
  });
  // Other PKs on the same product may finish in the meantime. Bind to the actual
  // visible change and its scope; rebuild offsets from freshly read HTML.
  const revision = createHash("sha256")
    .update(JSON.stringify([doc.id, row.id, row.free, p]))
    .digest("hex");
  const preview: ContentsPreview = { ...p, ready, revision };
  return { preview, next, siblings, row };
}
export async function checkContents(
  admin: CatalogAdmin,
  row: Row,
  latest: Latest,
) {
  return prepare(await readOne(admin, row), row, latest).preview;
}
export async function scanContents(admin: CatalogAdmin, latest: Latest) {
  const ids = [...new Set(rows.map(product))];
  const result: Record<string, ContentsKind> = {};
  for (let i = 0; i < ids.length; i += 10) {
    const docs = await load(admin, ids.slice(i, i + 10));
    for (const doc of docs) {
      if (!doc) continue;
      for (const r of rows.filter((r) => product(r) === doc.id))
        result[r.id] = prepare(doc, r, latest).preview.kind;
    }
  }
  for (const r of rows) result[r.id] ??= "review";
  return result;
}
export type ContentsResult = {
  state: "updated" | "checked" | "waiting" | "review";
  message: string;
};
export async function syncContents(
  admin: CatalogAdmin,
  base: Row,
  latest: Latest,
  revision: string,
  finishing = false,
  track?: Track,
): Promise<ContentsResult> {
  return withProductWrite<ContentsResult>(shop, product(base), async () => {
    const doc = await readOne(admin, base);
    const {
      preview: p,
      next,
      siblings,
      row,
    } = prepare(doc, base, latest, finishing);
    if (p.kind === "ok")
      return { state: "checked", message: "装箱清单已标 Free。" };
    if (p.reason) return { state: "review", message: p.reason };
    if (!revision || revision !== p.revision)
      throw Error("清单或赠品方案已变化，请重新核对预览。");
    if (!p.ready)
      return { state: "waiting", message: "等共用清单的款式全部通过后再补。" };
    if (
      next === doc.descriptionHtml ||
      planContents({ ...doc, descriptionHtml: next }, row, siblings, products)
        .preview.kind !== "ok"
    )
      throw Error("清单无法安全补全，请人工核对。");
    // Verify each affected option actually has a matching, active Free Gift.
    for (const sibling of siblings.filter((s) => p.affected.includes(s.id))) {
      const scoped = scopeFor(sibling, latest, true);
      const f = await inspect(admin, scoped);
      const main = f.products[sibling.id];
      if (
        !main ||
        main.product !== products[sibling.id].product ||
        !exactEntry(scoped, f) ||
        sibling.free.some((g) => {
          const old = products[g.id],
            live = f.products[g.id];
          return (
            !live ||
            old.code !== live.code ||
            old.handle !== live.handle ||
            old.product !== live.product
          );
        })
      )
        throw Error("当前赠品设置或条码与清单不一致，请核对。");
    }
    const last = await readOne(admin, base);
    if (
      last.descriptionHtml !== doc.descriptionHtml ||
      last.variantsCount?.count !== doc.variantsCount?.count
    )
      throw Error("商品描述刚被修改，已取消写入，请刷新。");
    const save = async (): Promise<ContentsResult> => {
      const result = await (
        await admin.graphql(update, {
          variables: { product: { id: doc.id, descriptionHtml: next } },
        })
      ).json();
      const response = result.data?.productUpdate;
      if (
        result.errors?.length ||
        response?.userErrors?.length ||
        response?.product?.id !== doc.id
      )
        throw Error("Shopify 未确认清单保存，请刷新核对。");
      const saved = await readOne(admin, base);
      if (planContents(saved, row, siblings, products).preview.kind !== "ok")
        throw Error("清单已提交，但回读未通过，请人工核对。");
      return {
        state: "updated",
        message:
          "已补全商品描述并回读确认 · " +
          p.items
            .filter((i) => i.kind !== "ok")
            .map((i) => i.code)
            .join("、"),
      };
    };
    const items = p.items.filter((i) => i.kind !== "ok");
    return track
      ? track(
          {
            kind: "contents",
            codes: items.map((i) => i.code),
            lines: items.map((i) => (i.before || "缺少条目") + " → " + i.after),
            affected: p.affected,
          },
          save,
        )
      : save();
  });
}
