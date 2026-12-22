import prisma from "../db.server";
import { workspaceEnabled } from "../team/auth.server";
import { canAccess, parsePages, type WorkspaceActor } from "../team/policy";
import { publishNotice } from "../team/activity.server";
import { canCreateCampaign } from "../models/plan.server";
import { withProductWrite } from "../models/product-write.server";
import { shop, shape, withGifts } from "./model";
import { rows, products } from "./catalog.server";
import { targetCode } from "./grouping";
import { operate, progress, messageFor } from "./workflow.server";

// The enqueue event is durable. A process restart resumes at the latest
// persisted checkpoint, including an interrupted sync or cart verification.
const pending = () =>
  prisma.workspaceEvent.findFirst({
    where: { shop, module: "migration", action: "enqueue", outcome: "pending" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
type Ticket = NonNullable<Awaited<ReturnType<typeof pending>>>;
async function perform(task: Ticket, id: string, key: string) {
  const member = await prisma.workspaceMember.findUnique({
    where: { shop_larkId: { shop, larkId: task.actorId } },
  });
  if (!member || (member.role !== "admin" && member.role !== "editor"))
    throw Error("操作人已无编辑权限。");
  const actor: WorkspaceActor = {
    id: member.larkId,
    name: member.name,
    avatar: member.avatar,
    role: member.role,
    pages: parsePages(member.pagesJson),
  };
  if (!canAccess(actor, "migration", true) || !canAccess(actor, "gifts", true))
    throw Error("操作人已无赠品转换权限。");
  const base = rows.find((r) => r.id === id);
  if (!base || Date.now() - task.createdAt.getTime() > 30 * 60000)
    throw Error("任务已过期，请重新核对后加入队列。");
  const { unauthenticated } = await import("../shopify.server");
  const { admin } = await unauthenticated.admin(shop);
  for (let step = 0; step < 2; step++) {
    const current = (await progress(id))[id];
    if (!key || current?.job.queue?.key !== key)
      throw Error("任务已发生变化，未执行。");
    const { job, version } = current;
    const row = withGifts(base, job.selectedGifts);
    const intent =
      job.stage === "publishing"
        ? "retry"
        : ["done", "active"].includes(job.stage)
          ? "finish"
          : "activate";
    const form = new FormData();
    form.set("intent", intent);
    form.set("plan", shape(row.free));
    form.set("confirm", targetCode(row, products));
    form.set("accept", "apply");
    await operate({
      ticket: key,
      actor,
      admin,
      row: base,
      form,
      version,
      gate: () =>
        canCreateCampaign(
          { check: async () => ({ hasActivePayment: false }) },
          shop,
        ),
    });
    if (intent === "finish") return;
  }
  throw Error("未完成购物车实测，请重新检查。");
}
async function run(task: Ticket) {
  const id = task.target.split("variant=")[1];
  const key = JSON.parse(task.detailJson).job.queue.key;
  let error = "";
  try {
    await perform(task, id, key);
  } catch (e) {
    error = messageFor(e);
  }
  const notice = await withProductWrite(shop, "migration:" + id, async () => {
    const current = (await progress(id))[id];
    if (!key || current?.job.queue?.key !== key) {
      await prisma.workspaceEvent.update({
        where: { id: task.id },
        data: { outcome: "failed" },
      });
      return;
    }
    const job = { ...current.job };
    const ok = !error && job.stage === "done";
    const message = ok
      ? (job.skippedCart
          ? "主品缺货，设置已核对，未实测购物车。"
          : "领取和拒赠均已实测，价格与数量符合预期。") +
        (job.contentsResult?.message || "")
      : error || "验收未通过，请检查设置。";
    delete job.queue;
    job.result = { ok, at: new Date().toISOString() };
    if (!ok) {
      job.lastError = message;
      if (["active", "done"].includes(job.stage)) {
        job.stage = "active";
        job.repair = !job.cartPending;
      }
    }
    const outcome = ok ? "succeeded" : "failed";
    const title =
      products[id].code +
      (job.cartPending
        ? " · 已启用，购物车待复查"
        : ok
          ? job.contentsResult?.state === "review"
            ? " · 转换完成，清单需核对"
            : job.skippedCart
              ? " · 设置完成，未测购物车"
              : " · 赠品转换已完成"
          : " · 转换需要检查");
    const [, ev] = await prisma.$transaction([
      prisma.workspaceEvent.update({
        where: { id: task.id },
        data: { outcome },
      }),
      prisma.workspaceEvent.create({
        data: {
          shop,
          module: "migration",
          actorId: task.actorId,
          actorName: task.actorName,
          action: "result",
          target: task.target,
          outcome,
          title,
          detailJson: JSON.stringify({ job, message }),
        },
      }),
    ]);
    return { ok, title, message, eventId: ev.id };
  });
  if (notice)
    await publishNotice(
      shop,
      notice.ok ? "gifts.saved" : "sync.failed",
      notice.title,
      notice.message,
      task.target,
      notice.eventId,
    );
}
let running = false;
export async function drainQueue() {
  if (running || !workspaceEnabled() || process.env.NODE_ENV !== "production")
    return;
  running = true;
  try {
    for (let i = 0; i < 10; i++) {
      const task = await pending();
      if (!task) break;
      await withProductWrite(shop, "migration:runner", async () => {
        if ((await pending())?.id === task.id) await run(task);
      });
    }
  } catch (e) {
    console.error(
      "[migration] queue will recheck pending tasks",
      messageFor(e),
    );
  } finally {
    running = false;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
export function startMigrationQueue() {
  if (timer || !workspaceEnabled() || process.env.NODE_ENV !== "production")
    return;
  timer = setInterval(() => void drainQueue(), 10000);
  timer.unref();
}
