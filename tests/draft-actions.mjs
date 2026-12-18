// Exercise both Shopify-built bundles in a mock Admin host. Run after app build with jsdom available.
import fs from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { JSDOM } = createRequire(import.meta.url)("jsdom");
const main = "gid://shopify/Product/1",
  part = "gid://shopify/Product/2",
  gift = "gid://shopify/Product/3";
const variant = (id) => "gid://shopify/ProductVariant/" + id;
const product = (id, title, vid) => ({
  id,
  title,
  status: "ACTIVE",
  handle: title.toLowerCase(),
  variants: {
    pageInfo: {},
    nodes: [
      {
        id: variant(vid),
        sku: title,
        price: "20.00",
        title: "Default Title",
        inventoryItem: { tracked: true },
        sellableOnlineQuantity: 10,
      },
    ],
  },
});
const motor = product(main, "Motor", 11);
motor.config = {
  jsonValue: {
    groups: [
      {
        id: "one",
        code: "PK123",
        title: "Camera Control",
        type: "bundle",
        discountPercent: 10,
        accessories: [{ productId: part, title: "Focus" }],
        gifts: [{ productId: gift }],
      },
    ],
  },
};
const products = [motor, product(part, "Focus", 22), product(gift, "Ring", 33)];
const money = (amount) => ({
  presentmentMoney: { amount: String(amount), currencyCode: "GBP" },
});
const priceOverride = money(8).presentmentMoney;
const initial = {
  id: "gid://shopify/DraftOrder/10",
  name: "#D10",
  updatedAt: "before",
  status: "OPEN",
  presentmentCurrencyCode: "GBP",
  discountCodes: ["WELCOME"],
  lineItems: {
    pageInfo: {},
    nodes: [
      {
        uuid: "A",
        variant: { id: variant(50) },
        quantity: 1,
        components: [],
        priceOverride,
        customAttributes: [{ key: "Engraving", value: "sample" }],
        discountedTotalSet: money(8),
      },
      {
        uuid: "B",
        custom: true,
        title: "Service",
        quantity: 1,
        originalUnitPriceWithCurrency: money(12).presentmentMoney,
        appliedDiscount: { value: 50, valueType: "PERCENTAGE", title: "Staff" },
        customAttributes: [],
        discountedTotalSet: money(6),
      },
    ],
  },
};
for (const scenario of [
  "create",
  "append",
  "reordered",
  "stale",
  "gift",
  "discount",
  "decline",
  "invoice",
  "large",
  "error",
  "change",
]) {
  const create = scenario === "create",
    handle = "draft-kitbundle" + (create ? "-create" : "");
  const dom = new JSDOM("<body></body>", {
    runScripts: "outside-only",
    url: "https://example.test/",
  });
  const w = dom.window;
  let start,
    partReads = 0,
    reads = 0,
    writes = 0,
    submitted,
    calc = 0;
  w.shopify = {
    data: { selected: create ? [] : [{ id: initial.id }] },
    extend: (target, cb) => {
      w.shopify.extension = { target };
      start = cb;
    },
    close() {},
    async query(op, { variables: { input, id } }) {
      if (op.includes("CurrentDraft")) {
        reads++;
        const d = structuredClone(initial);
        if (scenario === "stale" && reads > 1) d.updatedAt = "later";
        if (scenario === "invoice") d.status = "INVOICE_SENT";
        if (scenario === "large") d.lineItems.pageInfo.hasNextPage = true;
        return { data: { draftOrder: d } };
      }
      if (op.includes("query Kits"))
        return {
          data: {
            shop: { currencyCode: "GBP" },
            products: { nodes: [motor], pageInfo: {} },
          },
        };
      // Simulate a slow accessory response on the initial load only.
      if (
        scenario === "reordered" &&
        op.includes("query Part") &&
        id === part &&
        ++partReads === 1
      )
        await new Promise((resolve) => setTimeout(resolve, 4));
      if (op.includes("query Part"))
        return { data: { product: products.find((p) => p.id === id) } };
      const nodes = input.lineItems.map((l) => {
        const old = initial.lineItems.nodes.find((r) => r.uuid === l.uuid);
        if (old) return old;
        const free = l.variantId === variant(33);
        const amount = free
          ? scenario === "gift"
            ? 20
            : 0
          : scenario === "discount"
            ? 20
            : 18;
        return {
          ...l,
          variant: { id: l.variantId },
          discountedTotalSet: money(amount * l.quantity),
          originalTotalSet: money(20 * l.quantity),
        };
      });
      if (op.includes("PreviewKit")) {
        calc++;
        if (scenario === "change" && calc > 1)
          nodes[2].discountedTotalSet = money(2);
        return {
          data: {
            draftOrderCalculate: {
              calculatedDraftOrder: { lineItems: nodes },
              userErrors: [],
            },
          },
        };
      }
      writes++;
      submitted = JSON.parse(JSON.stringify(input));
      if (scenario === "error") throw new w.Error("Connection lost");
      assert.equal(id, create ? undefined : initial.id);
      return {
        data: {
          [create ? "draftOrderCreate" : "draftOrderUpdate"]: {
            draftOrder: { ...initial, lineItems: { nodes } },
            userErrors: [],
          },
        },
      };
    },
  };
  w.eval(
    fs.readFileSync("extensions/" + handle + "/dist/" + handle + ".js", "utf8"),
  );
  const tick = () => new Promise((r) => setTimeout(r, 15));
  await start();
  await new Promise((r) => setTimeout(r, 130));
  const body = w.document.body;
  const button = (t) =>
    [...body.querySelectorAll("s-button")].find((b) => b.textContent === t);
  if (scenario === "invoice" || scenario === "large") {
    assert.match(body.textContent, /open draft|too large/);
    assert.equal(writes, 0);
    dom.window.close();
    continue;
  }
  const fire = (el, event) =>
    el.dispatchEvent(new w.Event(event, { bubbles: true }));
  const field = body.querySelector("s-text-field");
  assert(field, body.innerHTML);
  field.value = "unmatched";
  fire(field, "input");
  await tick();
  assert(!button("Select kit"));
  field.value = "pk-123";
  fire(field, "input");
  await tick();
  button("Select kit").click();
  await tick();
  const n = body.querySelector("s-number-field");
  n.value = "2";
  fire(n, "input");
  await tick();
  if (scenario === "decline") {
    const c = body.querySelector("s-checkbox");
    c.checked = true;
    fire(c, "change");
    await tick();
  }
  button("Review prices").click();
  await tick();
  if (["gift", "discount"].includes(scenario)) {
    assert.match(body.textContent, /not free|did not apply/);
    assert.equal(writes, 0);
    dom.window.close();
    continue;
  }
  assert.match(body.textContent, /72\.00/);
  const confirm = button(create ? "Create draft" : "Add to #D10");
  confirm.click();
  confirm.click();
  await tick();
  if (["stale", "change"].includes(scenario)) {
    assert.match(body.textContent, /changed/);
    assert.equal(writes, 0);
  } else {
    assert.equal(writes, 1);
    assert.equal(submitted.acceptAutomaticDiscounts, true);
    assert.equal(
      submitted.lineItems.length,
      create ? 3 : scenario === "decline" ? 4 : 5,
    );
    if (!create) {
      assert.deepEqual(submitted.lineItems[0].priceOverride, priceOverride);
      assert.deepEqual(
        submitted.lineItems[0].customAttributes,
        initial.lineItems.nodes[0].customAttributes,
      );
      assert.deepEqual(
        submitted.lineItems[1].appliedDiscount,
        initial.lineItems.nodes[1].appliedDiscount,
      );
      assert.equal(submitted.lineItems[1].title, "Service");
    }
    assert.match(
      body.textContent,
      scenario === "error" ? /Connection lost/ : /Kit added/,
    );
  }
  dom.window.close();
}
console.log("11 built admin action scenarios passed");
