import type { CatalogAdmin } from "../team/catalog.server";
import {
  giftMode,
  giftTemplate,
  internalPart,
  diagnosis,
  setupMessage,
  type Inventory,
  type Facts,
  type Row,
} from "./model";
import { products } from "./catalog.server";
const id = "gid://shopify/Product/" + internalPart.product;
const gate = `query GiftAccess{currentAppInstallation{app{id}accessScopes{handle}}}`,
  check = `query GiftChannels($id:ID!){
 validations(first:100){nodes{enabled shopifyFunction{title app{id}}} pageInfo{hasNextPage}}
 publications(first:100){nodes{id name catalog{title}} pageInfo{hasNextPage}}
 productVariants(first:2,query:"barcode:538797"){nodes{id} pageInfo{hasNextPage}}
 product(id:$id){resourcePublicationsV2(first:100,onlyPublished:false){nodes{publication{id} isPublished} pageInfo{hasNextPage}}}
}`,
  update = `mutation GiftVisibility($product:ProductUpdateInput!){productUpdate(product:$product){product{id status templateSuffix}userErrors{field message}}}`,
  mark = `mutation GiftLabels($metafields:[MetafieldsSetInput!]!){metafieldsSet(metafields:$metafields){userErrors{field message}}}`,
  publish = `mutation GiftChannel($id:ID!,$input:[PublicationInput!]!){publishablePublish(id:$id,input:$input){userErrors{field message}}}`;
async function graphql(
  admin: CatalogAdmin,
  query: string,
  variables: Record<string, unknown> = {},
  mutation?: string,
) {
  const result = await (await admin.graphql(query, { variables })).json();
  if (result.errors?.length || !result.data)
    throw Error("无法核实 Shopify 赠品状态，请检查权限并刷新。");
  if (mutation && result.data[mutation]?.userErrors?.length !== 0)
    throw Error("Shopify 未确认赠品更新，请刷新并核对后台商品。");
  return result.data;
}
async function channel(admin: CatalogAdmin) {
  const app = (await graphql(admin, gate)).currentAppInstallation;
  const scopes = new Set(
    app?.accessScopes?.map((s: { handle: string }) => s.handle),
  );
  if (
    !app?.app?.id ||
    !["write_products", "write_publications", "read_validations"].every(
      (x) =>
        scopes.has(x) ||
        (x === "read_validations" && scopes.has("write_validations")),
    )
  )
    throw Error(
      "请管理员先授权 KitBundle 发布商品和读取结账保护，暂不要修改旧设置。",
    );
  const data = await graphql(admin, check, { id });
  if (
    !data.validations.nodes.some(
      (v: any) =>
        v.enabled &&
        v.shopifyFunction?.app?.id === app.app.id &&
        v.shopifyFunction.title === "KitBundle gift guard",
    )
  )
    throw Error("未确认 KitBundle 单卖保护已启用。请先核对结账规则。");
  const variants = data.productVariants;
  if (
    variants.pageInfo.hasNextPage ||
    variants.nodes.length !== 1 ||
    variants.nodes[0].id !== "gid://shopify/ProductVariant/" + internalPart.id
  )
    throw Error("538797 条码归属变化，请人工核实。");
  const matches = data.publications.nodes.filter(
    (p: any) =>
      p.name === "Online Store" || p.catalog?.title === "Online Store",
  );
  const links = data.product?.resourcePublicationsV2;
  if (
    data.publications.pageInfo.hasNextPage ||
    matches.length !== 1 ||
    !links ||
    links.pageInfo.hasNextPage ||
    links.nodes.some((l: any) => l.publication.id !== matches[0].id)
  )
    throw Error("无法确认仅发布至 Online Store，请核对商品销售渠道。");
  return {
    publicationId: matches[0].id,
    published: links.nodes.some((l: any) => l.isPublished),
  };
}
async function verifyTemplate(handle: string, preview = false) {
  if (!/^[a-z0-9-]+$/.test(handle)) throw Error("无法核实赠品模板。");
  const url =
    "https://www.cinegearpro.co.uk/products/" +
    handle +
    (preview ? "?view=" + giftTemplate : "");
  const result = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(6000),
  });
  if (
    !result.ok ||
    !(await result.text()).includes("<body data-cgp-free-only>")
  )
    throw Error("未确认赠品专用模板，暂不要更改旧设置。");
}
export async function checkFreeOnly(admin: CatalogAdmin, v: Inventory) {
  if (!v || giftMode(v) !== "ready" || !(await channel(admin)).published)
    throw Error("538797 赠品专用状态未就绪，请核对商品与发布渠道。");
  await verifyTemplate(v.handle);
}
export async function checkPartAccess(admin: CatalogAdmin, f: Facts, row: Row) {
  const v = f.products[internalPart.id];
  if (!v || !row.free.some((g) => g.id === v.id)) return "";
  try {
    if (giftMode(v) === "ready") await checkFreeOnly(admin, v);
    else if (giftMode(v) === "prepare") await channel(admin);
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return /[\u4e00-\u9fff]/.test(message)
      ? message.slice(0, 190)
      : "暂无法核实赠品保护，请稍后刷新。";
  }
  return "";
}
export async function ensureFreeOnly(
  admin: CatalogAdmin,
  row: Row,
  read: () => Promise<Facts>,
) {
  const f = await read(),
    v = f.products[internalPart.id],
    d = diagnosis(row, f, products);
  if (giftMode(v) === "ready") return false;
  if (
    giftMode(v) !== "prepare" ||
    !d.intact ||
    d.issues.length !== 1 ||
    d.issues[0] !== setupMessage
  )
    throw Error("原组合或赠品状态已变化，请刷新。");
  const { publicationId } = await channel(admin);
  await verifyTemplate(f.products[row.id].handle, true);
  const change = (fields: Record<string, string>) =>
    graphql(admin, update, { product: { id, ...fields } }, "productUpdate");
  // Protect the draft before publication. Never overwrite an existing merchant mark.
  if (!v.freeOnly) {
    await graphql(
      admin,
      mark,
      {
        metafields: [
          {
            ownerId: id,
            namespace: "custom",
            key: "kb_gift_only",
            type: "json",
            value: JSON.stringify({
              with: "a qualifying product",
              freeOnly: true,
            }),
            compareDigest: null,
          },
          {
            ownerId: id,
            namespace: "seo",
            key: "hidden",
            type: "number_integer",
            value: "1",
            compareDigest: null,
          },
        ],
      },
      "metafieldsSet",
    );
  }
  if (v.template !== giftTemplate)
    await change({ templateSuffix: giftTemplate });
  const prepared = (await read()).products[internalPart.id];
  if (
    giftMode(prepared) !== "prepare" ||
    !prepared.freeOnly ||
    prepared.template !== giftTemplate
  )
    throw Error("未确认草稿保护设置，已停止发布。");
  try {
    await change({ status: "ACTIVE" });
    if (!(await channel(admin)).published)
      await graphql(
        admin,
        publish,
        { id, input: [{ publicationId }] },
        "publishablePublish",
      );
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await checkFreeOnly(admin, (await read()).products[internalPart.id]);
        return true;
      } catch (e) {
        if (attempt === 2) throw e;
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  } catch {
    try {
      const restored = await change({ status: "DRAFT" });
      if (restored.productUpdate.product?.status !== "DRAFT") throw Error();
    } catch {
      throw Error(
        "紧急：未能确认 538797 已恢复草稿，请立即在后台核查。暂停转换。",
      );
    }
    throw Error(
      "538797 发布验证失败，已退回草稿并保留保护标记。请保留旧设置。",
    );
  }
  return false;
}
