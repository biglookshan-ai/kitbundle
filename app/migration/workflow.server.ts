import { auditFor } from "./audit.server";
import { ensureFreeOnly, checkFreeOnly } from "./gift-only.server";
import { syncContents } from "./contents.server";
import { randomUUID } from "node:crypto";
import { targetCode } from "./grouping";
import { scopeFor, planWrite, saveHeading } from "./sharing.server";
import prisma from "../db.server";
import type { CatalogAdmin } from "../team/catalog.server";
import type { WorkspaceActor } from "../team/policy";
import { parsePages, canAccess } from "../team/policy";
import { withProductWrite } from "../models/product-write.server";
import {
  saveCampaign,
  getCampaign,
  resyncAll,
} from "../models/gift-campaign.server";
import {
  soldOut,
  giftMode,
  internalPart,
  setupMessage,
  actions,
  giftHeading,
  draftHeading,
  exactEntry,
  withGifts,
  difference,
  shape,
  blank,
  shop,
  diagnosis,
  signature,
  campId,
  type Intent,
  type Row,
  type Person,
  type Job,
  type RecordView,
  type Facts,
} from "./model";
import { rows, products, inspect, makeCampaign } from "./catalog.server";
import { cartCheck, CartUnavailable } from "./cart.server";

const moduleName = "migration";
const target = (id: string) => "/app/migration?variant=" + id;
const historyWhere = (id?: string) => ({
  shop,
  module: moduleName,
  ...(id ? { target: target(id) } : {}),
});
export async function progress(id?: string) {
  const entries = await prisma.workspaceEvent.findMany({
    where: historyWhere(id),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: id ? undefined : ["target"],
    take: id ? 25 : rows.length,
  });
  const result: Record<string, RecordView> = {};
  for (const e of entries) {
    const key = e.target.split("variant=")[1];
    if (!key) continue;
    const detail = JSON.parse(e.detailJson);
    const value = (result[key] ??= {
      version: e.id,
      job: detail.job,
      history: [],
    });
    value.history.push({
      date: e.createdAt.toISOString(),
      who: e.actorName,
      action: e.title,
      note: detail.message || "",
      outcome: e.outcome,
    });
  }
  return result;
}
export async function team(): Promise<Person[]> {
  const people = await prisma.workspaceMember.findMany({
    where: { shop, role: { in: ["admin", "editor"] } },
    select: { larkId: true, name: true, pagesJson: true, role: true },
  });
  return people
    .filter(
      (p) =>
        p.role === "admin" || parsePages(p.pagesJson).includes("migration"),
    )
    .map((p) => ({ id: p.larkId, name: p.name }));
}
export function requireClean(row: Row, job: Job, f: Facts, after: boolean) {
  const diag = diagnosis(row, f, products, after);
  const diff = difference(row, f, products);
  if (diff) throw Error("旧设置未通过。" + diff + "。请修改旧设置后再检查。");
  if (diag.issues.length) throw Error(diag.issues.join("，"));
  if (!diag.clean) throw Error(diag.handoff);
  for (const part of row.paid) {
    const before = job.before?.products[part.id],
      current = f.products[part.id];
    if (row.paid.length === 1 && part.q === 1) continue; // ownership is checked separately after re-keying
    if (
      before &&
      (!current ||
        before.code !== current.code ||
        before.product !== current.product)
    )
      throw Error("保留的组件已变化，请核对 " + before.code);
  }
  if (!job.before || signature(row, job.before) !== signature(row, f))
    throw Error("价格、商品身份或原有优惠有变化，请重新核对转换前快照。");
}
export function ensureOwner(
  actor: WorkspaceActor,
  job: Job,
  version: string,
  current: string,
) {
  if (!canAccess(actor, "migration", true)) throw Error("没有编辑权限");
  if (current !== version)
    throw Error("其他同事已经更新了这款，请刷新再操作。");
  if (job.owner && job.owner.id !== actor.id && actor.role !== "admin")
    throw Error("此款已由其他同事接手。");
}
function friendly(e: unknown) {
  const msg = e instanceof Error ? e.message : "";
  return /[\u4e00-\u9fff]/.test(msg)
    ? msg.slice(0, 400)
    : "操作未完成，请刷新并检查授权、网络、并发保存或商品状态。";
}
export const messageFor = friendly;
type Options = {
  ticket?: string;
  admin: CatalogAdmin;
  actor: WorkspaceActor;
  gate: () => Promise<{ ok: boolean; error?: string }>;
  row: Row;
  form: FormData;
  version: string;
};
export async function operate({
  ticket,
  admin,
  actor,
  gate,
  row,
  form,
  version,
}: Options) {
  const id = row.id,
    intent = String(form.get("intent")) as Intent;
  if (!Object.hasOwn(actions, intent)) throw Error("无效操作");
  const { track, observed } = auditFor(actor, id);
  let checks: string[] = [];
  const actorRef = { id: actor.id, name: actor.name };
  return withProductWrite(shop, "migration:" + id, async () => {
    const now = (await progress(id))[id] || blank();
    ensureOwner(actor, now.job, version, now.version);
    let job = { ...now.job };
    if (job.queue?.key !== ticket)
      throw Error("该款已在队列中或任务已更新，请刷新。");
    if (!ticket && ["activate", "publish", "retry", "finish"].includes(intent))
      throw Error("转换页已更新，请刷新后通过队列启用。");
    const note = String(form.get("note") || "")
      .trim()
      .slice(0, 800);
    const write = async (outcome: string, message: string) => {
      const rec = await prisma.workspaceEvent.create({
        data: {
          shop,
          actorId: actor.id,
          actorName: actor.name,
          module: moduleName,
          action: intent,
          title: actions[intent] + " · " + products[id].code,
          target: target(id),
          outcome,
          detailJson: JSON.stringify({ job, message, checks, auditVersion: 1 }),
        },
      });
      return rec.id;
    };
    if (intent === "assign") {
      const uid = String(form.get("who") || "");
      if (actor.role !== "admin" && uid !== actor.id)
        throw Error("仅管理员能分派给其他同事");
      const person =
        uid === actor.id ? actorRef : (await team()).find((p) => p.id === uid);
      if (uid && !person) throw Error("负责人未开通转换权限");
      job.owner = person;
      return write("succeeded", person?.name || "取消分派");
    }
    if (intent === "note") {
      job.note = note;
      return write("succeeded", note);
    }
    if (intent === "reopen" && job.stage === "done") {
      job.stage = "active";
      job.receipts = job.receipts?.filter((r) => r.phase === "old");
      return write("succeeded", note);
    }
    if (intent === "reset" && ["prepared", "ready"].includes(job.stage)) {
      if (await getCampaign(shop, campId(id)))
        throw Error("已存在活动，不能撤回");
      job = { owner: job.owner, note: job.note, stage: "todo" };
      return write("succeeded", "已撤回赠品待办，未更改原组合。");
    }
    if (intent === "repair" && ["active", "done"].includes(job.stage)) {
      job.stage = "active";
      job.repair = true;
      job.cartPending = false;
      delete job.lastError;
      delete job.result;
      job.receipts = job.receipts?.filter((r) => r.phase === "old");
      return write("succeeded", "待修复，现有活动仍在运行。");
    }
    const starting =
      intent === "start" && ["todo", "prepared"].includes(job.stage);
    const base = row;
    const selection =
      starting && base.paid.length
        ? form.getAll("gift").map(String)
        : job.selectedGifts;
    row = withGifts(base, selection);
    if (intent === "contents") {
      if (
        !canAccess(actor, "gifts", true) ||
        job.stage !== "done" ||
        !job.campaign
      )
        throw Error("请先完成转换并核对编辑权限。");
      const applied = await syncContents(
        admin,
        base,
        await progress(),
        String(form.get("contentsRevision") || ""),
        false,
        track,
      );
      if (applied.state === "waiting" || applied.state === "review")
        throw Error(applied.message);
      job.contentsResult = applied;
      return write("succeeded", applied.message);
    }
    if (intent === "heading") {
      if (
        !canAccess(actor, "gifts", true) ||
        !["done", "active"].includes(job.stage) ||
        !job.campaign
      )
        throw Error("无法修改此活动的标题。");
      const next = giftHeading(String(form.get("heading") ?? ""));
      const previous = form.get("previousHeading");
      if (typeof previous !== "string") throw Error("请刷新标题。");
      return withProductWrite(shop, "migration:publish", async () => {
        const latest = await progress();
        row = scopeFor(row, latest, true);
        if (
          row.members!.some((key) => latest[key]?.job.queue) ||
          form.get("members") !== [...row.members!].sort().join(",")
        )
          throw Error("共用款式正在更新或范围已变化，请刷新后重试。");
        const live = await inspect(admin, row);
        await track(
          {
            kind: "heading",
            codes: row.members!.map((key) => products[key].code),
            affected: row.members!,
            lines: [(previous || "默认") + " → " + next],
          },
          async () => {
            await saveHeading(row, live, previous, next);
            const result = await resyncAll(admin, shop);
            const synced = await inspect(admin, row);
            if (
              !result.ok ||
              !exactEntry(row, synced) ||
              synced.entries.find((e) => e.id === job.campaign)?.badge !== next
            )
              throw Error("前台标题同步尚未确认，请刷新并核对新设置。");
          },
        );
        return write("succeeded", "已更新前台赠品标题 · " + next);
      });
    }
    const direct =
      intent === "enqueue" && !base.paid.length && job.stage === "todo";
    if (intent === "enqueue") {
      if (!canAccess(actor, "gifts", true)) throw Error("需要赠品编辑权限。");
      if (
        (!direct && (job.stage === "todo" || !job.before || !job.draft)) ||
        form.get("accept") !== "apply" ||
        form.get("confirm") !== targetCode(row, products) ||
        form.get("plan") !== shape(row.free)
      )
        throw Error("方案已变化，请刷新并核对预览。");
      if (job.draft && ["prepared", "ready"].includes(job.stage)) {
        job.draft = {
          ...job.draft,
          badgeText: giftHeading(
            String(form.get("heading") ?? draftHeading(job)),
          ),
        };
        job.headingSet = true;
      }
      job.owner ??= actorRef;
      delete job.cartPending;
      // A recheck of an already finished conversion must remain a cart-only check.
      delete job.contentsRevision;
      if (job.stage !== "done") {
        job.contentsRevision = String(form.get("contentsRevision") || "").slice(
          0,
          64,
        );
        delete job.contentsResult;
      }
      job.queue = { key: randomUUID(), at: new Date().toISOString() };
      delete job.lastError;
      delete job.result;
      if (!direct) return write("pending", "等待核对旧设置并启用。");
    }
    if (["active", "done", "publishing"].includes(job.stage))
      row = scopeFor(row, await progress(), true);
    let f = await inspect(admin, row);
    let d = diagnosis(row, f, products);
    checks = [...d.checks];
    const previousMain = job.before?.products[id];
    if (previousMain && (intent === "review" || intent === "activate"))
      await observed(previousMain, f.products[id]);
    const usesPart = row.free.some((g) => g.id === internalPart.id);
    if (usesPart && ["activate", "retry", "finish", "review"].includes(intent))
      await checkFreeOnly(admin, f.products[internalPart.id]);
    job.owner ??= actorRef;
    if ((intent === "prepare" && job.stage === "todo") || starting || direct) {
      if (
        (starting || direct) &&
        Number(form.get("price")) !== f.products[id].price
      )
        throw Error("主品售价已变，请刷新并核对预览。");
      if (direct && (!d.clean || !d.intact))
        throw Error("请先确认主品条码及原组合状态。");
      if (!d.intact && (job.stage === "prepared" || !d.clean))
        throw Error("旧设置已变化，不能改选赠品。请核对原 PK 组成。");
      if (starting && !d.intact && shape(base.free) !== shape(row.free))
        throw Error("原 PK 组成已改变，不能重新指定赠品。");
      if (await getCampaign(shop, campId(id)))
        throw Error("存在同编号活动，请检查历史");
      if (
        usesPart &&
        (starting || direct) &&
        d.issues.length === 1 &&
        d.issues[0] === setupMessage
      ) {
        if (
          !canAccess(actor, "gifts", true) ||
          !base.free.some((g) => g.id === internalPart.id) ||
          form.get("preparePart") !== internalPart.id ||
          form.get("plan") !== shape(row.free) ||
          !d.intact ||
          (row.paid.length === 1 && row.paid[0].q === 1)
        )
          throw Error("请刷新并确认赠品专用设置，暂不要修改旧设置。");
        const updated = await withProductWrite(
          shop,
          "free-only:" + internalPart.product,
          () => ensureFreeOnly(admin, row, () => inspect(admin, row), track),
        );
        if (updated)
          checks.push(
            internalPart.code +
              " 已从草稿更新为赠品专用，已核对单卖保护与前台隐藏。",
          );
        f = await inspect(admin, row);
        d = diagnosis(row, f, products);
        if (!d.intact || Number(form.get("price")) !== f.products[id].price)
          throw Error("赠品状态已更新，原设置或售价发生变化，请刷新核对。");
      }
      if (d.issues.length) throw Error(d.issues.join("，"));
      if (usesPart && giftMode(f.products[internalPart.id]) === "ready")
        await checkFreeOnly(admin, f.products[internalPart.id]);
      // Only an individual start tests a separate anonymous cart.
      // A batch can still prepare drafts without sending storefront traffic.
      if (intent === "start" && d.intact) {
        job.oldCartSkipped = soldOut(f.products[id]);
        job.receipts = job.oldCartSkipped
          ? []
          : [await cartCheck(row, f, "old", 1)];
      }
      job.lastError = undefined;
      delete job.result;
      // Staged configurations are not ordinary campaigns: no sync or generic publish button yet.
      job = {
        ...job,
        selectedGifts: selection,
        headingSet: true,
        draft: {
          ...makeCampaign(row, f),
          badgeText: giftHeading(
            String(form.get("heading") ?? draftHeading(job)),
          ),
          enabled: false,
          draft: true,
        },
        stage: "prepared",
        before: f,
        preparedAt: f.at,
        campaign: campId(id),
      };
      if (direct)
        return write("pending", "原赠送已由操作人确认停止，等待购物车核对。");
      return write("succeeded", "已生成独立条码赠品配置，未改动原组合");
    }
    const activate =
      intent === "activate" && ["prepared", "ready"].includes(job.stage);
    if (
      activate &&
      (form.get("accept") !== "apply" ||
        !job.draft ||
        !job.before ||
        form.get("plan") !== shape(row.free))
    )
      throw Error("方案已变化，请重新核对改后内容。");
    if (
      activate ||
      (intent === "review" && ["prepared", "ready"].includes(job.stage))
    ) {
      requireClean(row, job, f, false);
      if (
        !activate &&
        (form.get("inventory") !== "yes" || form.get("content") !== "yes")
      )
        throw Error("请核实赠品条码、每件数量及旧赠送是否停止");
      if (
        activate &&
        !row.paid.length &&
        !soldOut(f.products[id]) &&
        !job.receipts?.some((x) => x.phase === "old" && x.n === 1)
      ) {
        job.receipts = [await cartCheck(row, f, "old", 1)];
        requireClean(row, job, await inspect(admin, row), false);
      }
      job.ready = f;
      job.stage = "ready";
      if (!activate)
        return write("succeeded", "已核对独立赠品、数量及旧赠送交接。" + note);
    }
    if (
      ((intent === "publish" || activate) && job.stage === "ready") ||
      (intent === "retry" && job.stage === "publishing")
    ) {
      if (
        !canAccess(actor, "gifts", true) ||
        form.get("confirm") !== f.products[id].code
      )
        throw Error("需要赠品编辑权限和正确的款式确认码");
      const retry = intent === "retry";
      row = scopeFor(row, await progress(), retry);
      const plan = await planWrite(row, f, retry);
      // Always retain the current title of a shared campaign, including legacy titles.
      const badgeText =
        plan.type === "create" ? giftHeading(job.draft?.badgeText) : plan.badge;
      if (job.draft) job.draft = { ...job.draft, badgeText };
      requireClean(
        row,
        job,
        f,
        plan.type === "resync" &&
          f.entries.some(
            (e) => e.id === row.campaign && e.triggerVariants?.includes(id),
          ),
      );
      if (plan.type === "create" && !(await gate()).ok)
        throw Error("当前计划不允许新建活动");
      job.campaign = row.campaign;
      job.sharedFrom = row.members!.find(
        (v) => campId(v) === row.campaign && v !== row.id,
      );
      job.stage = "publishing";
      await write("pending", "等待活动和商品标记回读");
      try {
        const saved = await withProductWrite(
          shop,
          "migration:publish",
          async () => {
            if (plan.type === "create")
              return saveCampaign(
                admin,
                shop,
                { ...makeCampaign(row, f), badgeText },
                true,
              );
            if (plan.type === "append") await plan.append();
            return resyncAll(admin, shop);
          },
        );
        if (!saved.ok)
          throw Error(
            "同步报告错误，请检查 Free gifts 及同步历史。请勿再次建活动。",
          );
        const synced = await inspect(admin, row);
        requireClean(row, job, synced, true);
        if (
          (synced.entries.find((e) => e.id === job.campaign)?.badge ?? "") !==
          badgeText
        )
          throw Error("前台赠品标题尚未同步，请复查。");
        job.stage = "active";
        job.lastError = undefined;
        return await write("succeeded", "已核对线上活动及配件数量");
      } catch (e) {
        job.stage = "publishing";
        job.lastError = friendly(e);
        await write("partial", job.lastError);
        throw e;
      }
    }
    if (intent === "cart") {
      if (soldOut(f.products[id])) throw Error("主品缺货，已跳过购物车实测。");
      const phase = String(form.get("phase")),
        n = Number(form.get("n"));
      if (
        ![1, 2].includes(n) ||
        (phase !== "old" &&
          phase !== "yes" &&
          phase !== "no" &&
          phase !== "both")
      )
        throw Error("无效购物车检查");
      if (phase === "old") {
        if (
          !["todo", "prepared"].includes(job.stage) ||
          !d.intact ||
          f.entries.some(
            (e) =>
              e.kind !== "deal" &&
              (!e.triggerVariants?.length || e.triggerVariants.includes(id)),
          )
        )
          throw Error("不再是旧设置，不能覆盖旧记录");
      } else {
        if (job.stage !== "active") throw Error("新活动未通过回读");
        requireClean(row, job, f, true);
      }
      const tests =
        phase === "both" ? (["yes", "no"] as const) : ([phase] as const);
      job.receipts = (job.receipts || []).filter(
        (x) => x.n !== n || !tests.some((t) => t === x.phase),
      );
      try {
        for (const test of tests) {
          job.receipts.push(await cartCheck(row, f, test, n));
        }
        job.lastError = undefined;
      } catch (e) {
        job.lastError = friendly(e);
        await write("failed", job.lastError);
        throw e;
      }
      return write(
        "succeeded",
        { old: "旧购物车", yes: "领取", no: "拒赠", both: "领取及拒赠" }[
          phase
        ] +
          " ×" +
          n +
          " 已核对并清空",
      );
    }
    if (intent === "finish" && ["active", "done"].includes(job.stage)) {
      requireClean(row, job, f, true);
      job.stage = "active";
      // Both decisions must pass on the current configuration, not old receipts.
      job.receipts = (job.receipts || []).filter(
        (x) => x.phase === "old" || x.n !== 1,
      );
      try {
        const latestFacts = await inspect(admin, row);
        requireClean(row, job, latestFacts, true);
        job.skippedCart = soldOut(latestFacts.products[id]);
        if (!job.skippedCart) {
          for (const test of ["yes", "no"] as const)
            job.receipts.push(await cartCheck(row, latestFacts, test, 1));
          requireClean(row, job, await inspect(admin, row), true);
        }
        job.lastError = undefined;
        job.repair = false;
        delete job.cartPending;
      } catch (e) {
        job.cartPending = e instanceof CartUnavailable;
        job.repair = !job.cartPending;
        job.lastError =
          (job.cartPending ? "" : "购物车或活动复查未通过。") + friendly(e);
        await write("failed", job.lastError);
        throw Error(job.lastError);
      }
      job.stage = "done";
      // Description changes are independent of checkout. Never replay activation
      // because a merchant needs to confirm a line in the product description.
      if (job.contentsRevision) {
        try {
          const latest = await progress();
          latest[id] = { ...now, job };
          job.contentsResult = await syncContents(
            admin,
            base,
            latest,
            job.contentsRevision,
            true,
            track,
          );
        } catch (e) {
          job.contentsResult = {
            state: "review",
            message: "商品描述需核对。" + messageFor(e),
          };
        }
      }
      delete job.contentsRevision;
      return write(
        "succeeded",
        (job.skippedCart
          ? "设置已回读。主品缺货，未测试购物车。"
          : "设置回读、领取及拒赠购物车实测通过。") +
          note +
          (job.contentsResult?.message || ""),
      );
    }
    throw Error("当前进度不允许这个操作，请刷新");
  });
}
