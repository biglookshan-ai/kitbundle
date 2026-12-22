import { batchOf, targetCode, nestedParts } from "./grouping";
import {
  DEFAULT_GIFT_HEADING,
  type GiftCampaign,
} from "../models/gift-campaign";
export type Part = { id: string; q: number };
export type GiftSet = {
  id: string;
  product: string;
  code: string;
  handle: string;
};
export type Row = {
  campaign?: string;
  members?: string[];
  giftSets?: GiftSet[];
  id: string;
  scope: boolean;
  lines: number[];
  paid: Part[];
  free: Part[];
};
export type Product = {
  id: string;
  code: string;
  title: string;
  product: string;
  handle: string;
  price: number;
  sku: string;
  variant: string;
};
export type Inventory = Product & {
  status: string;
  online: boolean;
  qty: number;
  policy: string;
  tracked: boolean;
  protected: boolean;
  hidden?: string;
  template?: string;
  variants?: number;
  freeOnly?: boolean;
  native: boolean;
  legacyChild?: boolean;
  old: Part[];
  image: string;
};
export type Stamp = {
  badge?: string;
  id: string;
  kind?: string;
  included?: boolean;
  exclusive?: boolean;
  pct?: number;
  triggerVariants?: string[];
  giftIds?: string[];
  giftVariants?: Record<string, string[]>;
  giftQty?: Record<string, number>;
  rewardMode?: string;
  gifts?: string[];
};
export type BarcodeLink = {
  id: string;
  product: string;
  code: string;
  status: string;
};
export type Ownership = {
  code: string;
  owners: BarcodeLink[];
  refs: BarcodeLink[];
  child: BarcodeLink | null;
  incomplete: boolean;
};
export type Facts = {
  ownership?: Ownership;
  setChecks?: Record<string, boolean>;
  at: string;
  products: Record<string, Inventory>;
  entries: Stamp[];
  currency: string;
};
export type Person = { id: string; name: string };
export type Receipt = {
  source?: "storefront";
  at: string;
  phase: "old" | "yes" | "no";
  n: number;
  total: number;
  lines: { id: string; qty: number; net: number; name: string; role: string }[];
};
export type Stage =
  | "todo"
  | "prepared"
  | "ready"
  | "publishing"
  | "active"
  | "done";
export type Job = {
  queue?: { key: string; at: string };
  result?: { at: string; ok: boolean };
  skippedCart?: boolean;
  oldCartSkipped?: boolean;
  sharedFrom?: string;
  selectedGifts?: string[];
  repair?: boolean;
  cartPending?: boolean;
  draft?: GiftCampaign;
  headingSet?: boolean;
  contentsRevision?: string;
  contentsResult?: {
    state: "updated" | "checked" | "waiting" | "review";
    message: string;
  };
  stage: Stage;
  owner?: Person;
  note?: string;
  before?: Facts;
  ready?: Facts;
  receipts?: Receipt[];
  lastError?: string;
  campaign?: string;
  preparedAt?: string;
};
// Older jobs stored temporary cart errors in the generic repair flag.
export function pendingCart(job: Job) {
  return (
    job.stage === "active" &&
    (job.cartPending ??
      /读取购物车失败（429）|独立测试车未确认清空，不能计为通过/.test(
        job.lastError || "",
      ))
  );
}
export type RecordView = {
  version: string;
  job: Job;
  history: {
    date: string;
    who: string;
    action: string;
    note: string;
    outcome: string;
  }[];
};
export const labels: Record<Stage, string> = {
  todo: "待检查",
  prepared: "待检查旧设置",
  ready: "待启用",
  publishing: "待确认同步",
  active: "待验收",
  done: "已完成",
};
export const blank = (): RecordView => ({
  version: "",
  job: { stage: "todo" },
  history: [],
});
export const campId = (id: string) => "camp_cgp_free_" + id;
export const shop = "cinegearpro.myshopify.com";
export const store = "https://admin.shopify.com/store/cinegearpro";
export const appLink = store + "/apps/bundles";
export function giftHeading(raw?: string | null) {
  const text = raw?.trim() || DEFAULT_GIFT_HEADING;
  if (text.length > 120 || /[\r\n]/.test(text))
    throw Error("赠品标题请填写一行，最多 120 个字符。");
  return text;
}
export function draftHeading(job: Job) {
  const value = job.draft?.badgeText;
  // Upgrade untouched legacy drafts, preserving even an explicitly typed old label.
  return !value || (!job.headingSet && value === "🎁 Free gift")
    ? DEFAULT_GIFT_HEADING
    : value;
}
export const actions = {
  contents: "更新商品装箱清单",
  heading: "更新前台赠品标题",
  enqueue: "加入转换队列",
  assign: "分派",
  note: "记录调整",
  start: "保存方案并检查旧购物车",
  repair: "标记待修复",
  activate: "确认并启用赠品",
  prepare: "生成赠品待办",
  review: "核对赠品交接",
  publish: "启用 Free Gift",
  retry: "复查同步",
  cart: "检查购物车",
  finish: "完成验收",
  reset: "撤回待办配置",
  reopen: "重新验收",
};
export type Intent = keyof typeof actions;
// All 102 legacy rows in this fixed catalog matched links in the merchant's
// Bundles.app list. Its detail route uses the numeric variant ID, not the PK.
export function legacyLink(row: Row) {
  return row.paid.length && /^[1-9][0-9]+$/.test(row.id)
    ? "https://bundles.app/bundles/" + row.id
    : null;
}
export function campaignLink(
  id: string,
  job: Job,
  canRead: boolean,
  demo = false,
) {
  if (
    demo ||
    !canRead ||
    !["active", "done"].includes(job.stage) ||
    !job.campaign ||
    job.campaign !== campId(job.sharedFrom || id)
  )
    return null;
  return "/app/gifts/" + encodeURIComponent(job.campaign);
}
export const shape = (xs: Part[]) =>
  xs
    .map((a) => a.id + "x" + a.q)
    .sort()
    .join("|");
export const campaignFor = (row: Row) => row.campaign ?? campId(row.id);
export function exactEntry(row: Row, f: Facts) {
  const e = f.entries.find((a) => a.id === campaignFor(row));
  if (
    !e ||
    e.exclusive ||
    e.kind === "deal" ||
    e.included ||
    e.rewardMode !== "all" ||
    !e.triggerVariants?.includes(row.id) ||
    JSON.stringify([...e.triggerVariants].sort()) !==
      JSON.stringify([...(row.members ?? [row.id])].sort()) ||
    e.giftIds?.length !== row.free.length ||
    e.gifts?.length !== row.free.length
  )
    return false;
  return row.free.every((g) => {
    const v = f.products[g.id];
    if (!v) return false;
    const ids = e.giftVariants?.[v.product];
    const position = e.gifts?.indexOf(v.handle) ?? -1;
    return (
      position >= 0 &&
      e.giftIds?.[position] === v.product &&
      ids?.length === 1 &&
      ids[0] === v.id &&
      e.giftQty?.[v.product] === g.q
    );
  });
}
// Only the reward variants are eligible for decomposition. The trigger is
// identified separately by Shopify variant ID, even if its barcode is a PK.
export function giftIssues(row: Row, f: Facts, base: Record<string, Product>) {
  const issues: string[] = [];
  const codes = new Set<string>(),
    owners = new Set<string>();
  if (!row.free.length) issues.push("缺少独立赠品条码");
  for (const g of row.free) {
    const v = f.products[g.id],
      b = base[g.id];
    if (
      !v ||
      !b ||
      v.id !== g.id ||
      v.product !== b.product ||
      v.code !== b.code ||
      !/^\d+$/.test(v.code)
    ) {
      issues.push("赠品单件条码或款式未匹配 " + (b?.code || g.id));
      continue;
    }
    if (!Number.isSafeInteger(g.q) || g.q < 1)
      issues.push(v.code + " 赠品数量无效");
    if (codes.has(v.code) || owners.has(v.product))
      issues.push(v.code + " 赠品条码或商品重复，请核对数量");
    if (v.product === f.products[row.id].product)
      issues.push("主品和赠品属于同一商品，请人工核实");
    codes.add(v.code);
    owners.add(v.product);
  }
  for (const g of nestedParts(row, base, f))
    issues.push(g.role + " " + g.code + " 本身是组合，需单独处理");
  for (const set of row.giftSets || []) {
    if (!f.setChecks?.[set.id])
      issues.push(set.code + " 组合与单件赠品不一致或无法核实 · " + set.id);
    if (row.free.some((x) => x.id === set.id))
      issues.push("不能同时赠送组合及其单件");
  }
  return issues;
}
export function ownershipState(
  row: Row,
  f: Facts,
  base: Record<string, Product>,
) {
  if (batchOf(row) === "kit") return "kit";
  const evidence = f.ownership,
    target = targetCode(row, base);
  if (
    !evidence ||
    evidence.code !== target ||
    !evidence.owners.length ||
    evidence.owners.some((x) => x.code !== target)
  )
    return "unknown";
  const { owners, child } = evidence;
  if (new Set(owners.map((v) => v.product)).size > 1) return "duplicate";
  if (
    owners.some(
      (v) => v.id === row.id && v.product === base[row.id]?.product,
    ) &&
    f.products[row.id].code === target &&
    child?.code !== target
  )
    return "main";
  if (
    child &&
    child.id === row.paid[0]?.id &&
    child.product === base[child.id]?.product &&
    child.code === target &&
    child.status === "DRAFT" &&
    owners.some((v) => v.id === child.id) &&
    f.products[row.id].code === base[row.id]?.code
  )
    return "child";
  return "other";
}
export const ownerLabels = {
  kit: "保留原 PK",
  unknown: "归属待核实",
  duplicate: "多个商品链接同码",
  main: "主品链接唯一",
  child: "旧子链接持有",
  other: "条码归属异常",
};
// Only the selected parent variant can qualify for a stock skip.
export function soldOut(v?: Inventory) {
  return (
    !!v &&
    v.status === "ACTIVE" &&
    v.online &&
    v.tracked &&
    Number.isSafeInteger(v.qty) &&
    v.qty < 1 &&
    v.policy === "DENY"
  );
}
// Only verified legacy parts from the migration catalog qualify for automated
// publication. Never infer eligibility from a price, a # title or staff input.
export const internalPart = {
  id: "55258764018042",
  product: "15051241095546",
  code: "538797",
};
export const giftTemplate = "cgp-free-only";
export function giftMode(v: Inventory) {
  if (
    v.id !== internalPart.id &&
    v.product !== internalPart.product &&
    v.code !== internalPart.code
  )
    return "other";
  if (
    v.id !== internalPart.id ||
    v.product !== internalPart.product ||
    v.code !== internalPart.code ||
    v.sku !== internalPart.code ||
    v.variants !== 1 ||
    v.price !== 0 ||
    v.native ||
    v.legacyChild ||
    v.old.length ||
    !v.tracked ||
    v.policy !== "DENY" ||
    !v.handle ||
    !/^[a-z0-9-]+$/.test(v.handle)
  )
    return "review";
  const marked = v.freeOnly && v.hidden === "1" && v.protected;
  if (
    v.status === "DRAFT" &&
    !v.online &&
    (!v.template || v.template === giftTemplate) &&
    (marked || (!v.protected && v.hidden == null))
  )
    return "prepare";
  if (
    v.status === "ACTIVE" &&
    v.online &&
    marked &&
    v.template === giftTemplate
  )
    return "ready";
  return "review";
}
export const setupMessage = internalPart.code + " 需设为赠品专用";
export function diagnosis(
  row: Row,
  f: Facts,
  base: Record<string, Product>,
  after = false,
) {
  const x = f.products[row.id],
    original = row.paid.length ? [...row.paid, ...row.free] : [];
  const issues: string[] = [],
    checks: string[] = [];
  const applicable = f.entries.filter(
    (e) => !e.triggerVariants?.length || e.triggerVariants.includes(row.id),
  );
  if (f.currency !== "GBP") issues.push("店铺货币不是 GBP");
  if (x.native) issues.push("主品已有 Shopify 原生组成，须专项核实折扣和库存");
  if (x.protected) issues.push("主品被限制为赠品专用");
  if (!x.online || x.status !== "ACTIVE" || !x.tracked)
    issues.push("主品未公开销售或库存未跟踪");
  if (!Number.isSafeInteger(x.qty) || !["DENY", "CONTINUE"].includes(x.policy))
    issues.push("无法确认主品库存或缺货销售设置");
  if (soldOut(x))
    checks.push(
      "主品缺货，禁止加购。可正常转换，只核对后台设置，跳过购物车实测。",
    );
  if (x.price <= 0) issues.push("主品售价异常");
  if (!after && applicable.some((e) => e.kind !== "deal"))
    issues.push("该款已有赠品活动，不能重复启用");
  if (
    after &&
    (!exactEntry(row, f) ||
      applicable.filter((e) => e.kind !== "deal").length !== 1)
  )
    issues.push("新活动的款式、配件或数量未正确同步");
  if (applicable.some((e) => e.exclusive)) issues.push("存在独占活动");
  if (!row.paid.length && !row.giftSets?.length)
    checks.push(
      x.code === "540340"
        ? "商品说明写 PK3084。先查清包装、仓库和原配置。"
        : "没有旧组成记录。确认配件在包装外单独拣货，并停掉其他赠送流程。",
    );
  issues.push(...giftIssues(row, f, base));
  if (["PK2211", "PK2212", "PK2214"].includes(x.code))
    checks.push("飞书漏列或重复行不一致，按原组成暂列两件 EF 环，请核实。");
  const main = base[row.id];
  // A completed independent conversion may retire the old PK on the same
  // Shopify variant. Never infer or assign a replacement variant here.
  const single = batchOf(row) === "single",
    target = targetCode(row, base);
  const rekeyed =
    single &&
    x.code === target &&
    !!main &&
    /^PK\d+$/i.test(main.code) &&
    /^\d+$/.test(x.code) &&
    !x.old.length;
  if (
    !main ||
    x.id !== row.id ||
    x.product !== main.product ||
    (!rekeyed && x.code !== main.code)
  )
    issues.push("主品款式与清单不符，请核对触发商品");
  for (const g of row.free) {
    const v = f.products[g.id];
    if (!v) continue;
    const mode = giftMode(v);
    if (mode === "prepare" && !after) issues.push(setupMessage);
    else if (mode === "review" || mode === "prepare")
      issues.push(v.code + " 赠品专用状态异常，请核对商品、单卖保护与发布状态");
    else if (
      mode !== "ready" &&
      (!v.online || v.status !== "ACTIVE" || (v.price === 0 && !v.protected))
    )
      issues.push(
        v.code +
          (v.price === 0 ? " 零价赠品需核实上架及单卖保护" : " 赠品未上架"),
      );
    if (!v.tracked || !Number.isSafeInteger(v.qty))
      issues.push(v.code + " 无法确认赠品库存");
    else if (v.qty < g.q)
      issues.push(
        v.code + " 赠品库存不足，每套需 " + g.q + " 件，现有 " + v.qty + " 件",
      );
  }
  const ownerState = ownershipState(row, f, base);
  const ownershipOK = ownerState === "main" || ownerState === "kit";
  if (!ownershipOK && ownerState !== "child")
    issues.push(
      target + " " + ownerLabels[ownerState] + "，请先核对唯一主品链接",
    );
  const clean =
    ownershipOK &&
    (single
      ? rekeyed
      : x.code === main?.code && shape(x.old) === shape(row.paid));
  const handoff = clean
    ? ""
    : !ownershipOK && ownerState !== "child"
      ? "条码归属未核实，不能启用。"
      : single
        ? "请在原 PK 功能完成转码，再刷新核对主品条码 " +
          (target || "待核实") +
          " 和旧赠送状态。"
        : "请确认原赠送已停止，组件和原编号保持不变。";
  const intact = shape(x.old) === shape(original);
  if (!rekeyed && !clean && !intact)
    issues.push("原组合已变化，无法核实旧赠送状态，请在原 PK 功能核对");
  if (after && !clean) issues.push(handoff);
  return { clean, intact, issues, checks, handoff, ownerState };
}
// Inventory can move between checks. Product identity, terms and pre-existing
// promotions must remain the same, while sibling variants may migrate independently.
export function signature(row: Row, f: Facts) {
  const canonical = (_: string, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v;
  return JSON.stringify(
    [
      f.currency,
      f.setChecks,
      [row, ...row.free]
        .map((g) => f.products[g.id])
        .map((x) => [
          x.id,
          x.id === row.id ? "" : x.sku,
          x.id === row.id ? "" : x.code,
          x.product,
          x.handle,
          x.price,
          x.tracked,
          x.policy,
          x.status,
          x.online,
          x.protected,
          x.native,
          x.id === row.id ? "" : shape(x.old),
        ]),
      f.entries
        .filter(
          (e) =>
            e.id !== campaignFor(row) &&
            (!e.triggerVariants?.length || e.triggerVariants.includes(row.id)),
        )
        .sort((a, b) => a.id.localeCompare(b.id)),
    ],
    canonical,
  );
}

// Only reassign complete component lines. Quantities and allowed IDs always
// come from the original composition, never from client-supplied products.
export function withGifts(base: Row, selected?: string[]): Row {
  if (!selected) return base;
  const all = [...base.paid, ...base.free];
  const ids = new Set(selected);
  if (
    !base.paid.length ||
    base.giftSets?.length ||
    !ids.size ||
    ids.size !== selected.length ||
    ids.size >= all.length ||
    new Set(all.map((x) => x.id)).size !== all.length ||
    selected.some((id) => !all.some((x) => x.id === id))
  )
    throw Error("请从原 PK 中选择赠品，并至少保留一件主品。");
  return {
    ...base,
    paid: all.filter((x) => !ids.has(x.id)),
    free: all.filter((x) => ids.has(x.id)),
  };
}

export function difference(
  row: Row,
  f: Facts,
  catalog: Record<string, Product>,
) {
  if (batchOf(row) !== "kit") return "";
  const actual = f.products[row.id].old;
  const qty = (parts: Part[], id: string) =>
    parts.filter((x) => x.id === id).reduce((n, x) => n + x.q, 0);
  return [...new Set([...row.paid, ...actual].map((x) => x.id))]
    .flatMap((id) => {
      const expected = qty(row.paid, id),
        seen = qty(actual, id);
      if (seen === expected) return [];
      const code = catalog[id]?.code || id;
      if (!expected) return [code + " 仍有 " + seen + " 件，应移出"];
      return [code + " 应保留 " + expected + " 件，当前 " + seen + " 件"];
    })
    .join("；");
}
