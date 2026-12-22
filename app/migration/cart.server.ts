import { campaignFor, type Facts, type Row, type Receipt } from "./model";
const origin = "https://www.cinegearpro.co.uk";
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
// remix-serve uses Web Fetch headers when singleFetch is off. Read each
// cookie separately: Expires may itself contain commas.
function responseCookies(headers: Headers) {
  const h = headers as Headers & { raw?: () => Record<string, string[]> };
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  if (typeof h.raw === "function") return h.raw()["set-cookie"] ?? [];
  if (!h.has("set-cookie")) return [];
  throw Error("无法读取独立购物车会话，请联系管理员。");
}
// Never forward the staff browser's cookies, session or token.
export async function cartCheck(
  row: Row,
  f: Facts,
  phase: Receipt["phase"],
  n: number,
  transport = fetch,
) {
  const jar = new Map<string, string>();
  async function call(path: string, data?: unknown) {
    const step =
      path === "/cart/add.js"
        ? "加入购物车"
        : path === "/cart/clear.js"
          ? "清空购物车"
          : "读取购物车";
    const resp = await transport(origin + path, {
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      method: data ? "POST" : "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
      },
      body: data ? JSON.stringify(data) : undefined,
    }).catch(() => {
      throw Error(step + "时连接店铺失败，请重试。");
    });
    for (const line of responseCookies(resp.headers)) {
      const pair = line.split(";")[0],
        i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    if (!resp.ok)
      throw Error(
        resp.status === 422
          ? "无法加入购物车，请核对所选数量和可售库存。"
          : step + "失败（" + resp.status + "），请重试。",
      );
    const dataOut = await resp.json().catch(() => null);
    if (!Array.isArray(dataOut?.items))
      throw Error(step + "未收到商品明细，请重试。");
    return dataOut as Cart;
  }
  const first = await call("/cart.js");
  if (first.currency !== "GBP" || first.items.length)
    throw Error("测试车非空或货币不是英镑");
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
  try {
    await call("/cart/add.js", { items });
    const current = await call("/cart.js");
    if (!current.items.length)
      throw Error("未读到刚加入的商品，请重试独立购物车检查。");
    return compareCart(row, f, phase, n, current);
  } finally {
    let empty = false;
    for (let i = 0; i < 2 && !empty; i++)
      try {
        await call("/cart/clear.js", {});
        empty = (await call("/cart.js")).items.length === 0;
      } catch {
        /* retry only cleanup */
      }
    if (!empty) throw Error("独立测试车未确认清空，不能计为通过");
  }
}
