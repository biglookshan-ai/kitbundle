import { products, rows } from "./catalog.server";
import {
  labels,
  internalPart,
  withGifts,
  shape,
  store,
  type Job,
  type Part,
  type Inventory,
} from "./model";
import type { Change } from "./audit.server";

type Event = {
  target: string;
  createdAt: Date;
  actorName: string;
  action: string;
  title: string;
  outcome: string;
  detailJson: string;
  module: string;
};
type Entry = {
  at: string;
  who: string;
  title: string;
  status: string;
  lines: string[];
};
type Detail = {
  observed?: { old: string; next: string };
  job?: Job;
  message?: string;
  change?: Change;
  checks?: string[];
  auditVersion?: number;
};
const states: Record<string, string> = {
  succeeded: "成功",
  partial: "未确认",
  failed: "失败",
  pending: "已发起",
};
const fmt = (parts: Part[], map: Record<string, Inventory>) =>
  parts
    .map((p) => (map[p.id]?.code || products[p.id]?.code || p.id) + " × " + p.q)
    .join("、") || "无";
const money = (n: number) => "£" + (n / 100).toFixed(2);
const code = (id: string) => products[id]?.code || id;
function item(id: string, events: { e: Event; d: Detail; origin: string }[]) {
  const product = products[id],
    base = rows.find((r) => r.id === id)!;
  const timeline: Entry[] = [],
    tags = new Set<string>(),
    changes = new Set<string>(),
    warnings = new Set<string>();
  let job: Job = { stage: "todo" },
    last = "",
    who = "",
    broken = false,
    problem = "",
    observed = "",
    legacy = false,
    uncertain = false;
  let sharedContents = false,
    hasUpdate = false,
    hasCart = false;
  const issues = new Map<string, string>();
  const attributes = new Set<string>();
  const add = (tag: string, text: string) => {
    attributes.add(tag);
    changes.add(text);
  };
  const admin = (key: string) =>
    store + "/products/" + products[key].product + "/variants/" + key;
  const linked = new Map<string, string>();
  for (const { e, d, origin } of events) {
    const stamp = e.createdAt.toISOString();
    last = stamp;
    who = e.actorName;
    const lines: string[] = [];
    if (d.message) lines.push(d.message);
    const c = d.change;
    if (
      d.observed &&
      e.module === "migration-audit" &&
      e.action === "barcode"
    ) {
      const diff = d.observed.old + " → " + d.observed.next;
      add("条码变更", diff + "（回读）");
      lines.push("主品条码 " + diff + " · 外部操作人及时间未知");
    } else if (c) {
      if (c.kind === "gift") {
        linked.set(internalPart.code, admin(internalPart.id));
        if (c.partialProtection)
          add("单卖保护", internalPart.code + " · 异常后已确认单卖保护");
      }
      const scope = c.affected?.map(code).join("、");
      if (scope) lines.push("涉及款式 " + scope);
      lines.push(...c.lines);
      if (e.outcome !== "succeeded")
        issues.set(
          c.kind,
          c.codes.join("、") +
            " " +
            (e.outcome === "pending"
              ? "已发起，结果待确认"
              : d.message || "请核对商品"),
        );
      else {
        issues.delete(c.kind);
        if (c.kind === "gift" && c.verified) {
          add("前台上架", c.codes.join("、") + " · 草稿 → 前台赠品专用");
          attributes.add("单卖保护");
          linked.set(internalPart.code, admin(internalPart.id));
        }
        if (c.kind === "contents") {
          add("商品清单", "已补清单 · " + c.codes.join("、"));
          sharedContents = origin !== id;
        }
        if (c.kind === "heading") {
          tags.add("赠品标题");
          changes.add("已改赠品标题" + (origin !== id ? "（共用）" : ""));
        }
      }
    } else if (e.module === "migration-audit" && e.action === "blocked") {
      problem = d.message || "操作未完成";
    } else if (d.job) {
      const prev = job;
      job = d.job;
      if (!d.auditVersion && e.action !== "result") legacy = true;
      if (e.action !== "assign" && e.action !== "note") {
        if (e.outcome === "failed" || e.outcome === "partial")
          problem = d.message || "操作未完成";
        else if (e.outcome === "succeeded") problem = "";
      }
      for (const warning of d.checks || [])
        if (!warnings.has(warning)) {
          warnings.add(warning);
          lines.push("提示 · " + warning);
        }
      if (
        !d.auditVersion &&
        e.outcome === "succeeded" &&
        ["start", "enqueue"].includes(e.action) &&
        d.message?.startsWith(internalPart.code + " 已从草稿更新为赠品专用")
      ) {
        add("前台上架", internalPart.code + " · 草稿 → 赠品专用");
        attributes.add("单卖保护");
        linked.set(internalPart.code, admin(internalPart.id));
      }
      const before = job.before?.products[id],
        after = job.ready?.products[id];
      if (
        after &&
        before &&
        (!prev.ready || job.ready?.at !== prev.ready?.at)
      ) {
        if (
          before.id === id &&
          after.id === id &&
          before.product === product.product &&
          after.product === product.product
        ) {
          const from = job.before!.products,
            to = job.ready!.products;
          if (
            before.code &&
            after.code &&
            before.code !== after.code &&
            !changes.has(before.code + " → " + after.code + "（回读）")
          ) {
            add("条码变更", before.code + " → " + after.code + "（回读）");
            lines.push(
              "主品条码 " +
                before.code +
                " → " +
                after.code +
                " · 外部操作人及时间未知",
            );
          }
          if (shape(before.old) !== shape(after.old)) {
            observed = fmt(before.old, from) + " → " + fmt(after.old, to);
            lines.push("旧设置回读 · " + observed);
            tags.add("旧套装");
          }
          if (before.code !== product.code) {
            uncertain = true;
            lines.push("首次回读已与原清单编号不同，无法确认改码过程");
          }
          for (const key of Object.keys(from)) {
            const a = from[key],
              b = to[key];
            if (
              !b ||
              !products[key] ||
              a.product !== b.product ||
              a.id !== b.id
            )
              continue;
            const note = (tag: string, text: string) => {
              add(tag, b.code + " · " + text + "（回读）");
              lines.push(b.code + " · " + text + " · 仅观察到差异");
              linked.set(b.code, admin(key));
            };
            if (a.status !== b.status)
              note("商品状态", a.status + " → " + b.status);
            if (a.online !== b.online)
              note(
                b.online ? "前台上架" : "商品状态",
                b.online ? "未上架 → 已上架" : "已上架 → 未上架",
              );
            if (a.protected !== b.protected)
              note("单卖保护", b.protected ? "已限制单卖" : "已解除单卖限制");
            if (
              a.template !== undefined &&
              b.template !== undefined &&
              a.template !== b.template
            )
              note(
                "商品状态",
                "模板 " +
                  (a.template || "默认") +
                  " → " +
                  (b.template || "默认"),
              );
            if (a.price !== b.price)
              note("商品状态", money(a.price) + " → " + money(b.price));
          }
        } else uncertain = true;
      }
      if (["active", "done"].includes(job.stage)) hasUpdate = true;
      if (
        job.before &&
        job.before.at !== prev.before?.at &&
        job.selectedGifts
      ) {
        try {
          const actual = withGifts(base, job.selectedGifts);
          if (shape(actual.free) !== shape(base.free))
            lines.push(
              "手动调整赠品 · " +
                fmt(base.free, job.before.products) +
                " → " +
                fmt(actual.free, job.before.products),
            );
        } catch {
          broken = true;
        }
      }
      if (
        e.outcome === "succeeded" &&
        ["activate", "publish", "retry"].includes(e.action) &&
        job.draft
      ) {
        lines.push("赠品标题 · " + (job.draft.badgeText || "默认"));
        if (job.sharedFrom) lines.push("共用活动 · " + code(job.sharedFrom));
      }
      if (
        e.outcome === "succeeded" &&
        ["finish", "contents"].includes(e.action) &&
        job.contentsResult?.state === "updated" &&
        !d.auditVersion &&
        (e.action === "contents" || prev.contentsResult?.state !== "updated")
      ) {
        add(
          "商品清单",
          job.contentsResult.message.replace(
            "已补全商品描述并回读确认",
            "已补清单",
          ),
        );
      }
      if (
        e.action === "heading" &&
        e.outcome === "succeeded" &&
        !d.auditVersion
      ) {
        tags.add("赠品标题");
        changes.add("已改赠品标题");
      }
      if (e.action === "finish" && e.outcome === "succeeded") {
        hasCart = false;
        if (job.skippedCart) lines.push("当时缺货 · 未实测购物车");
        else {
          const receipts = (job.receipts || []).filter((r) => r.n === 1);
          hasCart = ["yes", "no"].every((p) =>
            receipts.some((r) => r.phase === p),
          );
          for (const r of receipts)
            lines.push(
              { old: "原购物车", yes: "领取", no: "拒赠" }[r.phase] +
                " " +
                money(r.total),
            );
        }
      }
    } else {
      broken = true;
      lines.push("历史记录不完整");
    }
    timeline.push({
      at: stamp,
      who,
      title: e.title,
      status:
        e.action === "enqueue" ? "已提交" : states[e.outcome] || e.outcome,
      lines,
    });
  }
  let row = base;
  try {
    row = withGifts(base, job.selectedGifts);
  } catch {
    broken = true;
  }
  if (hasUpdate) tags.add("Free Gift");
  if (job.skippedCart) tags.add("未测购物车");
  const needs = job.contentsResult;
  const reasons = [...issues.values()];
  if (problem) reasons.push(problem);
  if ((job.lastError || job.repair || job.cartPending) && !problem)
    reasons.push(job.lastError || "活动或购物车待复查");
  if (["waiting", "review"].includes(needs?.state || "") && !sharedContents)
    reasons.push(needs!.message);
  if (uncertain || broken) reasons.push("原始资料不足，请核实变更");
  const current = job.ready?.products[id] || job.before?.products[id];
  const done = job.stage === "done" && !job.queue;
  const simple =
    hasUpdate &&
    !!job.ready?.products[id] &&
    !!job.before?.products[id] &&
    !attributes.size &&
    !uncertain &&
    !broken &&
    !issues.size;
  const panel = attributes.size ? "product" : simple ? "basic" : "other";
  const gifts = job.draft ? fmt(row.free, job.before?.products || {}) : "";
  const cart = job.skippedCart
    ? "缺货未测"
    : done && hasCart
      ? "领取、拒赠通过"
      : "未确认";
  const flags = [...attributes, ...tags];
  const status = job.queue ? "队列中" : labels[job.stage] || "待核实";
  const search = [
    product.code,
    product.title,
    product.sku,
    product.variant,
    current?.code,
    id,
    gifts,
    observed,
    ...changes,
    ...linked.keys(),
    ...timeline.map((t) => t.who),
  ]
    .join(" ")
    .toLowerCase();
  return {
    id,
    code: product.code,
    title: product.title,
    variant: product.variant,
    sku: product.sku,
    last,
    who,
    flags,
    admin: admin(id),
    linked: [...linked],
    panel,
    done,
    status,
    cart,
    gifts,
    active: hasUpdate,
    changes: [...changes],
    observed,
    reasons: [...new Set(reasons)],
    timeline: timeline.reverse(),
    legacy,
    search,
    main: current?.code || product.code,
    shared: job.sharedFrom ? code(job.sharedFrom) : "",
  };
}
// Chronological input. Count one main variant even after retries or shared edits.
export function summarize(events: Event[]) {
  const groups = new Map<string, Parameters<typeof item>[1]>();
  const valid = new Set(rows.map((r) => r.id));
  for (const e of events) {
    const origin = e.target.split("variant=")[1];
    if (!valid.has(origin)) continue;
    let d: Detail;
    try {
      d = JSON.parse(e.detailJson) || {};
    } catch {
      d = {};
    }
    for (const id of new Set([origin, ...(d.change?.affected || [])])) {
      if (!valid.has(id) || products[id].product !== products[origin].product)
        continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push({ e, d, origin });
    }
  }
  return [...groups]
    .map(([id, events]) => item(id, events))
    .sort((a, b) => b.last.localeCompare(a.last));
}
