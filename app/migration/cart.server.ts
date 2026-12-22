import { shop, campaignFor, type Facts, type Row, type Receipt } from "./model";

const declined = "_KitBundle gift selection";
export const refusal = "Customer selected No thanks for optional free gifts.";
type Line = {
  variant_id: number;
  quantity: number;
  final_line_price: number;
  product_title: string;
  properties?: Record<string, string>;
};
type Cart = { currency: string; items: Line[]; total_price: number };
export function compareCart(
  row: Row,
  f: Facts,
  phase: Receipt["phase"],
  n: number,
  cart: Cart,
): Receipt {
  const lines = cart.items,
    main = lines.find((l) => String(l.variant_id) === row.id),
    wanted = phase === "yes" ? row.free : [];
  const total = f.products[row.id].price * n;
  if (
    cart.currency !== "GBP" ||
    !main ||
    main.quantity !== n ||
    main.final_line_price !== total ||
    cart.total_price !== total ||
    lines.length !== 1 + wanted.length
  )
    throw Error(
      "购物车主品、数量、行数或总额不符。预计 £" +
        (total / 100).toFixed(2) +
        "，实测 " +
        cart.currency +
        " " +
        (cart.total_price / 100).toFixed(2),
    );
  if (
    phase === "no"
      ? main.properties?.[declined] !== refusal
      : !!main.properties?.[declined]
  )
    throw Error("拒赠记录不符合预期");
  for (const gift of wanted) {
    const line = lines.find((l) => String(l.variant_id) === gift.id),
      p = line?.properties;
    if (
      !line ||
      line.quantity !== n * gift.q ||
      line.final_line_price !== 0 ||
      p?._cgp_main !== row.id ||
      p._cgp_gift !== campaignFor(row) ||
      p._cgp_per !== String(gift.q) ||
      !p["Free gift"] ||
      p._cgp_inc ||
      p["Included with"]
    )
      throw Error(f.products[gift.id].code + " 赠品金额、数量或归属不符");
  }
  return {
    phase,
    n,
    total,
    at: new Date().toISOString(),
    lines: lines.map((l) => ({
      id: String(l.variant_id),
      name: l.product_title,
      qty: l.quantity,
      net: l.final_line_price,
      role: l === main ? (phase === "no" ? "No thanks" : "主品") : "Free gift",
    })),
  };
}

// Anonymous GB carts. The cart key stays in this call only. Never persist
// the Shopify response, a cart URL, cookies or a buyer identity.
const create = `mutation CheckGiftCart($lines: [CartLineInput!]!) @inContext(country: GB) {
  cartCreate(input: {lines: $lines, buyerIdentity: {countryCode: GB}}) {
    cart {
      id
      totalQuantity
      cost { totalAmount { amount currencyCode } }
      lines(first: 20) {
        pageInfo { hasNextPage }
        nodes {
          id quantity
          attributes { key value }
          merchandise { ... on ProductVariant {id product {title}} }
          cost { totalAmount { amount currencyCode } }
        }
      }
    }
    userErrors { code }
    warnings { code }
  }
}
`;
const remove = `mutation EmptyGiftCart($id: ID!, $lineIds: [ID!]!) @inContext(country: GB) {
  cartLinesRemove(cartId:$id, lineIds:$lineIds) {
    cart { totalQuantity lines(first: 1) { nodes { id } } }
    userErrors { code }
  }
}
`;
type Money = { amount: string; currencyCode: string };
type NodeLine = {
  id: string;
  quantity: number;
  merchandise: { id: string; product: { title: string } };
  attributes: { key: string; value: string }[];
  cost: { totalAmount: Money };
};
type Snapshot = {
  id: string;
  totalQuantity: number;
  cost: { totalAmount: Money };
  lines: { pageInfo: { hasNextPage: boolean }; nodes: NodeLine[] };
};
type Result = {
  cart?: Snapshot | null;
  userErrors: { code: string }[];
  warnings?: { code: string }[];
};
type Envelope = {
  data?: { cartCreate?: Result; cartLinesRemove?: Result };
  errors?: { extensions?: { code?: string } }[];
};

export class CartUnavailable extends Error {}
function pennies(m: Money) {
  const amount = String(m.amount);
  if (m.currencyCode !== "GBP" || !/^\d+(?:\.\d{1,2}0*)?$/.test(amount))
    throw Error("购物车金额格式或币种不符");
  const value = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(value)) throw Error("购物车金额异常");
  return value;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
export function cartLane(interval = 1200) {
  let next = 0,
    tail = Promise.resolve();
  return {
    pause(ms: number) {
      next = Math.max(next, Date.now() + ms);
    },
    async request<T>(deadline: number, fn: () => Promise<T>) {
      const prior = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      try {
        await prior;
        if (Math.max(next, Date.now()) > deadline)
          throw new CartUnavailable("购物车正在限流，请稍后复查。");
        if (next > Date.now()) await sleep(next - Date.now());
        next = Date.now() + interval;
        return await fn();
      } finally {
        release();
      }
    },
  };
}
const sharedLane = cartLane();
function retryDelay(header: string | null, attempt: number) {
  const value = header?.trim();
  const ms = !value
    ? 0
    : /^\d+$/.test(value)
      ? Number(value) * 1000
      : Date.parse(value) - Date.now();
  return Math.max(Number.isFinite(ms) ? ms : 0, attempt === 0 ? 5000 : 30000);
}

export async function cartCheck(
  row: Row,
  f: Facts,
  phase: Receipt["phase"],
  n: number,
  transport = fetch,
  lane = sharedLane,
) {
  const deadline = Date.now() + (phase === "old" ? 18000 : 110000);
  async function call(query: string, variables: object) {
    const cleanup = query === remove;
    const until = cleanup ? Math.max(deadline, Date.now() + 75000) : deadline;
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await lane.request(until, async () => {
        const response = await transport(
          "https://" + shop + "/api/2026-10/graphql.json",
          {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(15000),
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ query, variables }),
          },
        ).catch(() => {
          throw new CartUnavailable("连接购物车超时，请稍后复查。");
        });
        const body: Envelope | null = await response.json().catch(() => null);
        const data = cleanup
          ? body?.data?.cartLinesRemove
          : body?.data?.cartCreate;
        // Do not replay a create on an ambiguous timeout or partial success.
        if (
          !data?.cart &&
          (response.status === 429 ||
            body?.errors?.some((e) => e.extensions?.code === "THROTTLED"))
        ) {
          lane.pause(retryDelay(response.headers.get("retry-after"), attempt));
          return null;
        }
        if (!data)
          throw new CartUnavailable(
            "购物车暂时无法读取（" + response.status + "），请稍后复查。",
          );
        return { data, incomplete: !response.ok || !!body?.errors?.length };
      });
      if (result) return result;
    }
    throw new CartUnavailable(
      "购物车暂时限流，自动重试后仍未完成。请稍后复查。",
    );
  }
  const items = [
    {
      id: row.id,
      quantity: n,
      properties: phase === "no" ? { [declined]: refusal } : {},
    },
    ...(phase === "yes"
      ? row.free.map((g) => ({
          id: g.id,
          quantity: n * g.q,
          properties: {
            _cgp_gift: campaignFor(row),
            _cgp_per: String(g.q),
            _cgp_main: row.id,
            "Free gift": "with " + f.products[row.id].title.slice(0, 80),
          },
        }))
      : []),
  ];
  const { data, incomplete } = await call(create, {
    lines: items.map((i) => ({
      merchandiseId: "gid://shopify/ProductVariant/" + i.id,
      quantity: i.quantity,
      attributes: Object.entries(i.properties).map(([key, value]) => ({
        key,
        value,
      })),
    })),
  });
  const cart = data.cart;
  const lines = cart?.lines?.nodes || [];
  let receipt: Receipt | undefined;
  let problem: unknown;
  try {
    if (data.userErrors?.length || data.warnings?.length)
      throw Error("商品未按计划加入购物车，请核对款式、库存与数量。");
    if (
      incomplete ||
      !cart?.id ||
      !lines.length ||
      cart.lines.pageInfo.hasNextPage
    )
      throw new CartUnavailable("测试购物车未返回完整明细，请稍后复查。");
    if (cart.totalQuantity !== items.reduce((sum, l) => sum + l.quantity, 0))
      throw Error("购物车商品总件数不符合预期。");
    receipt = compareCart(row, f, phase, n, {
      currency: cart.cost.totalAmount.currencyCode,
      total_price: pennies(cart.cost.totalAmount),
      items: lines.map((l) => ({
        variant_id: Number(l.merchandise.id.split("/").pop()),
        quantity: l.quantity,
        final_line_price: pennies(l.cost.totalAmount),
        product_title: l.merchandise.product.title,
        properties: Object.fromEntries(
          l.attributes.map((a) => [a.key, a.value]),
        ),
      })),
    });
  } catch (e) {
    problem = e;
  }
  if (cart && (lines.length || cart.totalQuantity)) {
    let empty = false;
    try {
      if (cart.id && lines.length) {
        const cleared = await call(remove, {
          id: cart.id,
          lineIds: lines.map((l) => l.id),
        });
        empty =
          !cleared.incomplete &&
          !cleared.data.userErrors?.length &&
          cleared.data.cart?.totalQuantity === 0 &&
          cleared.data.cart.lines?.nodes?.length === 0;
      }
    } catch {
      /* No cart keys in errors or history. */
    }
    if (!empty) {
      const reason = "未确认独立测试车已清空，本次不计通过。";
      if (problem instanceof Error && !(problem instanceof CartUnavailable))
        throw Error(problem.message + " " + reason);
      throw new CartUnavailable(reason);
    }
  }
  if (problem) throw problem;
  if (!receipt) throw new CartUnavailable("缺少购物车回执。");
  return { ...receipt, source: "storefront" as const };
}
