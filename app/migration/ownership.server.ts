import type { CatalogAdmin } from "../team/catalog.server";
import { batchOf, targetCode } from "./grouping";
import type { Product, Row, Ownership, BarcodeLink } from "./model";
import parents from "./reference-ids.json";

// 2026-12-21 index of known PK parents outside the current row. Recheck their
// live composition by variant ID. Never infer ownership from a component SKU.
const query = `query MigrationOwners($q:String!,$ids:[ID!]!){
 productVariants(first:100,query:$q) {
   pageInfo {hasNextPage}
   nodes {id barcode product{id status}}
 }
 nodes(ids:$ids){...on ProductVariant{
   id barcode product{id status}
   legacy:metafield(namespace:"bundles_app",key:"content"){value}
 }}
}`;
type Node = {
  id: string;
  barcode: string | null;
  product: { id: string; status: string };
  legacy?: { value: string } | null;
};
const gid = (id: string) => "gid://shopify/ProductVariant/" + id;
function link(v: Node): BarcodeLink {
  const id = v.id.split("/").pop()!,
    product = v.product.id.split("/").pop()!;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(product) || !v.product.status)
    throw Error("无法识别条码所属商品");
  return { id, product, status: v.product.status, code: v.barcode || "" };
}
export async function readOwnership(
  admin: CatalogAdmin,
  selection: Row[],
  products: Record<string, Product>,
) {
  const result: Record<string, Ownership> = {};
  const wanted = selection.filter((r) => batchOf(r) !== "kit");
  for (let start = 0; start < wanted.length; start += 15) {
    const batch = wanted.slice(start, start + 15);
    const codes = batch.map((r) => targetCode(r, products));
    if (!codes.every((c) => /^\d+$/.test(c))) continue;
    const childIds = batch.flatMap((r) => r.paid.map((g) => g.id));
    const parentIds = Object.entries(parents)
      .filter(([, children]) => children.some((id) => childIds.includes(id)))
      .map(([id]) => id);
    const ids = Array.from(new Set([...childIds, ...parentIds])).map(gid);
    const q = codes.map((code) => 'barcode:"' + code + '"').join(" OR ");
    try {
      const response = await (
        await admin.graphql(query, { variables: { q, ids } })
      ).json();
      const matches = response.data?.productVariants;
      const nodes: (Node | null)[] = response.data?.nodes;
      if (
        response.errors?.length ||
        matches?.pageInfo?.hasNextPage !== false ||
        !Array.isArray(matches.nodes) ||
        !Array.isArray(nodes) ||
        nodes.length !== ids.length ||
        nodes.some((n, i) => n && n.id !== ids[i])
      )
        continue;
      const hits: BarcodeLink[] = matches.nodes.map(link);
      const known = new Map(
        nodes.flatMap((n) => (n ? [[n.id, n] as const] : [])),
      );
      for (const row of batch) {
        const code = targetCode(row, products),
          childId = row.paid[0]?.id;
        const child = childId ? known.get(gid(childId)) : null;
        const owners = hits.filter((v) => v.code === code);
        // A search index may lag a direct read. A still-assigned child must never
        // disappear behind a search result containing only the new parent.
        if (child?.barcode === code && !owners.some((v) => v.id === childId))
          owners.push(link(child));
        const refs: BarcodeLink[] = [];
        let incomplete = false;
        if (childId)
          for (const parentId of parentIds) {
            if (parentId === row.id) continue;
            const v = known.get(gid(parentId));
            if (!v) {
              incomplete = true;
              continue;
            }
            try {
              const parts = JSON.parse(v.legacy?.value || "[]");
              if (
                parts.some(
                  (part: { variant_id?: string }) =>
                    String(part.variant_id) === childId,
                )
              )
                refs.push(link(v));
            } catch {
              incomplete = true;
            }
          }
        result[row.id] = {
          code,
          owners,
          refs,
          incomplete,
          child: child ? link(child) : null,
        };
      }
    } catch {
      // A missing result blocks the handoff. Still show the original recipe.
      continue;
    }
  }
  return result;
}
