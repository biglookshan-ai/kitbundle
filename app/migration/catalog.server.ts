import { readOwnership } from "./ownership.server";
import { nestedParts } from "./grouping";
import catalog from "./catalog.json";
import type { CatalogAdmin } from "../team/catalog.server";
import { legacyParts } from "./legacy-parts";
import { emptyCampaign } from "../models/gift-campaign";
import {
  diagnosis,
  giftIssues,
  shape,
  type GiftSet,
  campId,
  type Facts,
  type Row,
  type Product,
  type Inventory,
} from "./model";
export const rows: Row[] = catalog.list;
export const products: Record<string, Product> = catalog.variants;
export const gid = (id: string) => "gid://shopify/ProductVariant/" + id;
const pid = (id: string) => "gid://shopify/Product/" + id;
export const query = `query MigrationRead($ids:[ID!]!){
 shop{currencyCode}
 nodes(ids:$ids){... on ProductVariant{
 id title sku barcode price inventoryQuantity inventoryPolicy requiresComponents
 inventoryItem{tracked}
 image{url}
 productVariantComponents(first:1){nodes{quantity}}
 legacy:metafield(namespace:"bundles_app",key:"content"){value}
 product{id title handle status templateSuffix variantsCount{count} hidden:metafield(namespace:"seo",key:"hidden"){value} onlineStoreUrl featuredImage{url}
 stamp:metafield(namespace:"custom",key:"gift_trigger"){value}
 only:metafield(namespace:"custom",key:"kb_gift_only"){value}}
 }}
}`;
async function readNodes(admin: CatalogAdmin, ids: string[]) {
  const res = await (await admin.graphql(query, { variables: { ids } })).json();
  const data = res.data;
  if (
    res.errors?.length ||
    data?.nodes?.length !== ids.length ||
    !data.shop?.currencyCode
  )
    throw Error("Shopify 查询不完整，未执行更改。");
  return data;
}
type Nodes = Awaited<ReturnType<typeof readNodes>>;
// Old APARO bundles identify parts by SKU and handle, with no variant_id.
// Only reconcile against the explicit gift choices. Never use a guessed SKU
// match to rewrite a paid PK or to select a new gift.
export function verifyGiftSet(
  set: GiftSet,
  v: Nodes["nodes"][number],
  row: Row,
  items: Facts["products"],
) {
  try {
    if (
      v?.id !== gid(set.id) ||
      v.product?.id !== pid(set.product) ||
      v.product.handle !== set.handle ||
      v.barcode !== set.code
    )
      return false;
    const parts = JSON.parse(v.legacy?.value || "null");
    if (!Array.isArray(parts) || !parts.length) return false;
    const found = [];
    for (const part of parts) {
      const matches = row.free.filter((g) => {
        const item = items[g.id];
        return (
          item &&
          item.sku &&
          item.sku === part.sku &&
          item.handle === part.handle &&
          (!part.variant_id || String(part.variant_id) === item.id)
        );
      });
      const q = Number(part.quantity);
      if (matches.length !== 1 || !Number.isSafeInteger(q) || q < 1)
        return false;
      found.push({ id: matches[0].id, q });
    }
    return shape(found) === shape(row.free);
  } catch {
    return false;
  }
}
function decode(data: Nodes, ids: string[], row: Row): Facts {
  const count = 1 + row.free.length + row.paid.length;
  const products: Facts["products"] = {};
  for (const [i, v] of data.nodes.slice(0, count).entries()) {
    if (
      !v ||
      v.id !== ids[i] ||
      !v.product?.id ||
      !v.productVariantComponents?.nodes ||
      v.price == null ||
      !Number.isFinite(+v.price)
    )
      throw Error(
        "无法确认主品或配件，请核对 Shopify 款式 " + ids[i].split("/").pop(),
      );
    const p = v.product,
      id = v.id.split("/").pop();
    // A child bundle may still use the legacy SKU-only schema. It cannot
    // be migrated as a single component, regardless of its inner quantities.
    const inner = i > 0 ? JSON.parse(v.legacy?.value || "[]") : [];
    if (!Array.isArray(inner)) throw Error("配件组合格式不明确，需单独核对");
    const legacyChild = inner.length > 0;
    const old = (legacyChild ? [] : legacyParts(v.legacy?.value)).map((a) => ({
      id: a.id.split("/").pop()!,
      q: a.q,
    }));
    products[id] = {
      id,
      product: p.id.split("/").pop(),
      title: p.title,
      handle: p.handle,
      sku: v.sku || "",
      code: v.barcode || "",
      variant: v.title,
      price: Math.round(+v.price * 100),
      online: !!p.onlineStoreUrl,
      status: p.status,
      qty: v.inventoryQuantity,
      policy: v.inventoryPolicy,
      tracked: v.inventoryItem?.tracked === true,
      protected: !!p.only?.value,
      hidden: p.hidden?.value,
      template: p.templateSuffix || "",
      variants: p.variantsCount?.count,
      freeOnly: p.only?.value
        ? JSON.parse(p.only.value)?.freeOnly === true &&
          !JSON.parse(p.only.value)?.bundleOnly
        : false,
      native:
        !!v.requiresComponents || !!v.productVariantComponents.nodes.length,
      image: v.image?.url || p.featuredImage?.url || "",
      old,
      legacyChild,
    };
  }
  const entries = JSON.parse(data.nodes[0].product.stamp?.value || "[]");
  if (!Array.isArray(entries) || entries.some((e) => !e?.id))
    throw Error("已有活动不能完整读取");
  const setChecks = row.giftSets
    ? Object.fromEntries(
        row.giftSets.map((set, i) => [
          set.id,
          verifyGiftSet(set, data.nodes[count + i], row, products),
        ]),
      )
    : undefined;
  return {
    setChecks,
    products,
    entries,
    at: new Date().toISOString(),
    currency: data.shop.currencyCode,
  };
}
const variantIds = (row: Row) =>
  [row, ...row.free, ...row.paid, ...(row.giftSets || [])].map((x) =>
    gid(x.id),
  );
export async function inspect(admin: CatalogAdmin, row: Row): Promise<Facts> {
  const ids = variantIds(row);
  const f = decode(await readNodes(admin, ids), ids, row);
  f.ownership = (await readOwnership(admin, [row], products))[row.id];
  return f;
}
// One pass over unique components. Never reuse these summaries for a write.
export async function scanCatalog(admin: CatalogAdmin) {
  const all = Array.from(new Set(rows.flatMap(variantIds)));
  const nodes = new Map<string, Nodes["nodes"][number]>();
  const at = new Date().toISOString();
  let shop: Nodes["shop"];
  for (let i = 0; i < all.length; i += 32) {
    const ids = all.slice(i, i + 32);
    const d = await readNodes(admin, ids);
    shop = d.shop;
    for (const [j, id] of ids.entries()) nodes.set(id, d.nodes[j]);
  }
  const ownership = await readOwnership(admin, rows, products);
  const ownerStates: Record<string, string> = {};
  const issues: Record<string, string> = {};
  const nested: string[] = [];
  for (const row of rows) {
    try {
      const ids = variantIds(row);
      const f = decode(
        { shop, nodes: ids.map((id) => nodes.get(id)) },
        ids,
        row,
      );
      f.ownership = ownership[row.id];
      const d = diagnosis(row, f, products);
      ownerStates[row.id] = d.ownerState;
      if (nestedParts(row, products, f).length) nested.push(row.id);
      issues[row.id] = d.issues.join("，");
    } catch {
      issues[row.id] = "数据不完整，请逐款核实";
    }
  }
  return { issues, at, nested, ownerStates };
}
export function makeCampaign(row: Row, f: Facts, base = products) {
  const issues = giftIssues(row, f, base);
  if (issues.length) throw Error(issues.join("，"));
  const main = f.products[row.id];
  const ref = (x: Inventory) => ({
    id: pid(x.product),
    handle: x.handle,
    title: x.title,
    variantIds: [gid(x.id)],
  });
  return {
    ...emptyCampaign(),
    id: campId(row.id),
    enabled: true,
    draft: false,
    title: "Free gift · " + main.code + " · " + main.title.slice(0, 90),
    kind: "gift" as const,
    presentation: "gift" as const,
    rewardMode: "all" as const,
    subtitle: "",
    triggerProducts: [ref(main)],
    giftProducts: row.free.map((g) => ({ ...ref(f.products[g.id]), qty: g.q })),
  };
}
