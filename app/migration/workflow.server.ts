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
  actions,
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
import { cartCheck } from "./cart.server";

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
  admin: CatalogAdmin;
  actor: WorkspaceActor;
  gate: () => Promise<{ ok: boolean; error?: string }>;
  row: Row;
  form: FormData;
  version: string;
};
export async function operate({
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
  const actorRef = { id: actor.id, name: actor.name };
  return withProductWrite(shop, "migration:" + id, async () => {
    const now = (await progress(id))[id] || blank();
    ensureOwner(actor, now.job, version, now.version);
    let job = { ...now.job };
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
          detailJson: JSON.stringify({ job, message }),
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
    const f = await inspect(admin, row);
    const d = diagnosis(row, f, products);
    job.owner ??= actorRef;
    if ((intent === "prepare" && job.stage === "todo") || starting) {
      if (!d.intact && (job.stage === "prepared" || !d.clean))
        throw Error("旧设置已变化，不能改选赠品。请核对原 PK 组成。");
      if (starting && !d.intact && shape(base.free) !== shape(row.free))
        throw Error("原 PK 组成已改变，不能重新指定赠品。");
      if (d.issues.length)
        throw Error(
          d.issues.join("，") || "旧组成已变，不能依据过期清单建配置",
        );
      if (await getCampaign(shop, campId(id)))
        throw Error("存在同编号活动，请检查历史");
      // Only an individual start tests a separate anonymous cart.
      // A batch can still prepare drafts without sending storefront traffic.
      if (intent === "start" && d.intact) {
        job.receipts = [await cartCheck(row, f, "old", 1)];
      }
      job.lastError = undefined;
      // Staged configurations are not ordinary campaigns: no sync or generic publish button yet.
      job = {
        ...job,
        selectedGifts: selection,
        draft: { ...makeCampaign(row, f), enabled: false, draft: true },
        stage: "prepared",
        before: f,
        preparedAt: f.at,
        campaign: campId(id),
      };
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
      const exists = await getCampaign(shop, campId(id));
      if (intent !== "retry" && exists) throw Error("活动编号已被占用，未覆盖");
      if (!exists) {
        requireClean(row, job, f, false);
        const can = await gate();
        if (!can.ok) throw Error("当前计划不允许新建活动");
      } else {
        if (
          !exists.enabled ||
          exists.draft ||
          exists.presentation !== "gift" ||
          exists.kind !== "gift" ||
          exists.rewardMode !== "all"
        )
          throw Error("活动被其他操作修改，已停止重试");
        const expected = makeCampaign(row, f);
        const config = (c: typeof exists) =>
          JSON.stringify([
            c.triggerProducts.map((x) => [x.id, x.variantIds]),
            c.giftProducts.map((x) => [x.id, x.variantIds, x.qty]),
            c.allProducts,
            c.triggerTags,
            c.triggerTypes,
            c.triggerVendors,
            c.triggerCollections,
            c.startsAt,
            c.endsAt,
            c.notSoldSeparately,
            c.exclusive,
          ]);
        if (config(exists) !== config(expected))
          throw Error("活动范围已变，未覆盖");
        requireClean(
          row,
          job,
          f,
          f.entries.some((e) => e.id === campId(id)),
        );
      }
      job.stage = "publishing";
      await write("pending", "等待活动和商品标记回读");
      try {
        const saved = await withProductWrite(
          shop,
          "migration:publish",
          async () =>
            exists
              ? resyncAll(admin, shop)
              : saveCampaign(admin, shop, makeCampaign(row, f)),
        );
        if (!saved.ok)
          throw Error(
            "同步报告错误，请检查 Free gifts 及同步历史。请勿再次建活动。",
          );
        requireClean(row, job, await inspect(admin, row), true);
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
    if (intent === "finish" && job.stage === "active") {
      requireClean(row, job, f, true);
      if (form.get("front") !== "yes") throw Error("请先核对前台和后台。");
      // Both decisions must pass on the current configuration, not old receipts.
      job.receipts = (job.receipts || []).filter(
        (x) => x.phase === "old" || x.n !== 1,
      );
      try {
        for (const test of ["yes", "no"] as const) {
          job.receipts.push(await cartCheck(row, f, test, 1));
        }
        requireClean(row, job, await inspect(admin, row), true);
        job.lastError = undefined;
        job.repair = false;
      } catch (e) {
        job.repair = true;
        job.lastError = "购物车或活动复查未通过。" + friendly(e);
        await write("failed", job.lastError);
        throw Error(job.lastError);
      }
      job.stage = "done";
      return write("succeeded", "已验收商品页和购物车。" + note);
    }
    throw Error("当前进度不允许这个操作，请刷新");
  });
}
