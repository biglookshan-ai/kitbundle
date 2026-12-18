import {
  customPages,
  search,
  tail,
  percent,
  selectedParts,
  buildLines,
} from "./kits.js";

const fields = `id title handle status
  config:metafield(namespace:"custom",key:"addon_config"){jsonValue}
  stamp:metafield(namespace:"custom",key:"gift_trigger"){jsonValue}`;
const money = "presentmentMoney {amount currencyCode}";
const discount = "title description value valueType";
const totals = `uuid quantity variant{id} customAttributes{key value}
  discountedTotalSet{${money}} originalTotalSet{${money}}`;
const summary = `id name presentmentCurrencyCode lineItems(first:100){pageInfo{hasNextPage} nodes{${totals}}}`;
export const operations = {
  catalog: `query Kits($after:String,$filter:String!){
    shop{currencyCode} products(first:50,after:$after,query:$filter){pageInfo{hasNextPage endCursor} nodes{${fields}}}}`,
  product: `query Part($id:ID!,$after:String){
    product(id:$id){${fields} variants(first:100,after:$after){
      pageInfo{hasNextPage endCursor}
      nodes{id title sku price inventoryPolicy inventoryItem{tracked} sellableOnlineQuantity}
    }}}`,
  draft: `query CurrentDraft($id:ID!){draftOrder(id:$id){
    ${summary} updatedAt status invoiceSentAt acceptAutomaticDiscounts
    discountCodes appliedDiscount{${discount}} transformerFingerprint
    taxExempt
    lineItems(first:100){nodes{custom title sku requiresShipping taxable weight{value unit}
      originalUnitPriceWithCurrency{amount currencyCode} priceOverride{amount currencyCode}
      appliedDiscount{${discount}} components{uuid quantity variant{id}}
    }}
  }}`,
  calculate: `mutation PreviewKit($input:DraftOrderInput!){draftOrderCalculate(input:$input){
    calculatedDraftOrder{lineItems{${totals}} transformerFingerprint}
    userErrors{message field}
  }}`,
  create: `mutation CreateKit($input:DraftOrderInput!){draftOrderCreate(input:$input){
    draftOrder{${summary}} userErrors{message field}
  }}`,
  update: `mutation AppendKit($id:ID!,$input:DraftOrderInput!){draftOrderUpdate(id:$id,input:$input){
    draftOrder{${summary}} userErrors{message field}
  }}`,
};
/** @returns {Promise<Record<string, any>>} */
async function request(op, variables) {
  const { data, errors } = await shopify.query(operations[op], {
    variables,
    version: "2026-10",
  });
  if (errors?.length || !data)
    throw Error(
      errors?.map((e) => e.message).join(" ") || "Shopify did not return data.",
    );
  return /** @type {Record<string, any>} */ (data);
}
function check(result) {
  if (result.userErrors.length)
    throw Error(result.userErrors.map((e) => e.message).join(" "));
  return result;
}
export async function catalog() {
  const filter =
    "status:active AND (tag:kb* OR " +
    Object.keys(customPages)
      .map((id) => "id:" + id)
      .join(" OR ") +
    ")";
  const products = [];
  let after, currency;
  do {
    const page = await request("catalog", { filter, after });
    products.push(
      ...page.products.nodes.filter((p) => p.config && p.status === "ACTIVE"),
    );
    currency = page.shop.currencyCode;
    after = page.products.pageInfo.hasNextPage
      ? page.products.pageInfo.endCursor
      : null;
  } while (after);
  return { products, currency };
}
async function product(id) {
  let after, result;
  do {
    const { product: p } = await request("product", { id, after });
    if (!p) return null;
    if (!result) result = p;
    else result.variants.nodes.push(...p.variants.nodes);
    after = p.variants.pageInfo.hasNextPage
      ? p.variants.pageInfo.endCursor
      : null;
  } while (after);
  return result;
}
export async function loadKit({ main, g }) {
  const current = await product(main.id);
  const kit =
    current?.status === "ACTIVE" &&
    search([current], "").find((x) => x.g.id === g.id);
  if (!kit) throw Error("This kit is no longer available. Reopen KitBundle.");
  const ids = new Set(
    [
      ...kit.g.accessories,
      ...(kit.g.gifts || []),
      ...current.config.jsonValue.groups
        .filter((f) => f.type === "free" && !f.archived && !f.hidden)
        .flatMap((f) => f.accessories),
    ].map((a) => a.productId),
  );
  for (const c of current.stamp?.jsonValue || []) {
    if (
      c.kind !== "deal" &&
      (!c.triggerVariants?.length ||
        !kit.g.mainVariantIds?.length ||
        kit.g.mainVariantIds.some((v) => c.triggerVariants.includes(tail(v))))
    )
      for (const id of c.giftIds || [])
        ids.add("gid://shopify/Product/" + tail(id));
  }
  const products = new Map([[current.id, current]]);
  const list = [...ids];
  // Keep config order stable across price reviews, even if requests finish out of order.
  for (let i = 0; i < list.length; i += 3) {
    const batch = list.slice(i, i + 3);
    const results = await Promise.all(batch.map(product));
    batch.forEach((id, index) => products.set(id, results[index]));
  }
  return { kit, products };
}
export async function readDraft(id) {
  if (!id) return null;
  const { draftOrder: d } = await request("draft", { id });
  if (!d || d.status !== "OPEN" || d.invoiceSentAt)
    throw Error("Use an open draft before sending its invoice.");
  if (d.lineItems.pageInfo.hasNextPage)
    throw Error(
      "This draft is too large to safely append. Create a separate draft.",
    );
  return d;
}
export function preserve(row) {
  const {
    uuid,
    quantity,
    customAttributes,
    appliedDiscount,
    priceOverride,
    custom,
    title,
    sku,
    taxable,
    requiresShipping,
    weight,
    originalUnitPriceWithCurrency,
  } = row;
  const base = { uuid, quantity, customAttributes, appliedDiscount };
  if (custom) {
    if (!originalUnitPriceWithCurrency)
      throw Error("Cannot preserve this custom price.");
    return {
      ...base,
      title,
      sku,
      taxable,
      requiresShipping,
      weight,
      originalUnitPriceWithCurrency,
    };
  }
  if (!row.variant || row.components.some((c) => !c.variant || !c.uuid))
    throw Error(
      "A saved item is unavailable. Check the draft before continuing.",
    );
  return {
    ...base,
    variantId: row.variant.id,
    priceOverride,
    ...(row.components.length
      ? {
          components: row.components.map((c) => ({
            uuid: c.uuid,
            quantity: c.quantity,
            variantId: c.variant.id,
          })),
        }
      : {}),
  };
}
const cents = (money) => Math.round(Number(money.amount) * 100);
const net = (r) => {
  const amount = cents(r.discountedTotalSet.presentmentMoney);
  if (!Number.isFinite(amount) || amount < 0)
    throw Error("Cannot confirm the Shopify price.");
  return amount;
};
function attr(r) {
  return Object.fromEntries(r.customAttributes.map((a) => [a.key, a.value]));
}
export function verify(lines, rows) {
  if (rows.length !== lines.length)
    throw Error("The draft item count changed.");
  const index = new Map(rows.map((r) => [r.uuid, r]));
  return lines.map((line, i) => {
    const row = line.uuid ? index.get(line.uuid) : rows[i];
    if (
      !row ||
      row.quantity !== line.quantity ||
      row.variant?.id !== line.variantId ||
      line.customAttributes.some((a) => attr(row)[a.key] !== a.value)
    )
      throw Error("Shopify changed an item, quantity or kit selection.");
    return net(row);
  });
}
// The UUID only identifies a draft line. Shopify's extension sandbox may lack randomUUID.
function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}
export async function preview(d, loaded, selection, qty, currency) {
  const { kit, products } = loaded;
  const parts = selectedParts(kit, products, selection);
  const added = buildLines(kit, parts, qty, "b" + uuid(), uuid);
  const existing = d?.lineItems.nodes || [];
  const lineItems = [...existing.map(preserve), ...added];
  if (lineItems.length > 100)
    throw Error("This would exceed 100 lines. Start another draft.");
  const input = {
    lineItems,
    acceptAutomaticDiscounts: true,
    ...(d?.transformerFingerprint
      ? { transformerFingerprint: d.transformerFingerprint }
      : {}),
  };
  const context = d
    ? {
        presentmentCurrencyCode: d.presentmentCurrencyCode,
        discountCodes: d.discountCodes,
        appliedDiscount: d.appliedDiscount,
        taxExempt: d.taxExempt,
      }
    : {};
  const { draftOrderCalculate: result } = await request("calculate", {
    input: { ...input, ...context },
  });
  const calc = check(result).calculatedDraftOrder;
  const amounts = verify(lineItems, calc.lineItems);
  const prices = amounts.slice(existing.length);
  const code = d?.presentmentCurrencyCode || currency;
  const rate = percent(kit.g);
  for (const [i, row] of parts.rows.entries()) {
    if (i > kit.g.accessories.length) {
      if (prices[i] !== 0)
        throw Error(
          row.label + " is not free in Shopify. Check the offer before adding.",
        );
    } else {
      const v = row.variant;
      const orig = calc.lineItems.find((r) => r.uuid === added[i].uuid)
        .originalTotalSet.presentmentMoney;
      const unit = cents(orig) / qty;
      const expected = Math.round(unit * (1 - rate / 100)) * qty;
      if (
        !Number.isFinite(expected) ||
        orig.currencyCode !== code ||
        prices[i] > expected + (kit.g.roundBundlePerUnit ? 0 : qty)
      )
        throw Error(
          "Shopify did not apply the expected kit price for " +
            v.sku +
            ". Check the discount.",
        );
    }
  }
  if (calc.transformerFingerprint)
    input.transformerFingerprint = calc.transformerFingerprint;
  return {
    input,
    amounts,
    prices,
    code,
    existingChanges: existing
      .map((r, i) => ({ name: r.title, old: net(r), next: amounts[i] }))
      .filter((c) => c.old !== c.next),
  };
}
export async function save(d, plan) {
  if (d) {
    const fresh = await readDraft(d.id);
    if (JSON.stringify(fresh) !== JSON.stringify(d))
      throw Error(
        "The draft changed. Close and reopen KitBundle to reload it.",
      );
  }
  const response = await request(d ? "update" : "create", {
    id: d?.id,
    input: plan.input,
  });
  const saved = check(
    response.draftOrderUpdate || response.draftOrderCreate,
  ).draftOrder;
  let warning = "";
  try {
    const amounts = verify(plan.input.lineItems, saved.lineItems.nodes);
    if (amounts.some((a, i) => a !== plan.amounts[i]))
      warning =
        "Prices changed after saving. Review this draft before invoicing.";
  } catch (e) {
    warning = e.message + " Review the saved draft before invoicing.";
  }
  return { saved, warning };
}
