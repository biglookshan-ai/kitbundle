import prisma from "../db.server";
import { actions, shop, type Inventory } from "./model";
import type { WorkspaceActor } from "../team/policy";
import { products } from "./catalog.server";

export type Change = {
  kind: "gift" | "contents" | "heading";
  codes: string[];
  lines: string[];
  affected?: string[];
  verified?: boolean;
  partialProtection?: boolean;
};
export type Track = <T>(change: Change, run: () => Promise<T>) => Promise<T>;
export function giftFields(v: Inventory) {
  return [
    "商品状态 " + v.status,
    "前台渠道 " + (v.online ? "已上架" : "未上架"),
    "禁止单卖 " + (v.protected ? "是" : "否"),
    "搜索隐藏 " + (v.hidden === "1" ? "是" : "否"),
    "模板 " + (v.template || "默认"),
  ];
}
// Never use migration for observations. Its latest event IS the queue checkpoint.
export function auditFor(actor: WorkspaceActor, id: string) {
  const base = {
    shop,
    actorId: actor.id,
    actorName: actor.name,
    module: "migration-audit",
    target: "/app/migration?variant=" + id,
  };
  const track: Track = async (change, run) => {
    const title =
      {
        gift: "更新赠品专用商品",
        contents: "更新商品清单",
        heading: "更新赠品标题",
      }[change.kind] +
      " · " +
      products[id].code;
    const event = await prisma.workspaceEvent.create({
      data: {
        ...base,
        action: change.kind,
        title,
        outcome: "pending",
        detailJson: JSON.stringify({ change }),
      },
    });
    const finish = (outcome: string, message: string) =>
      prisma.workspaceEvent.update({
        where: { id: event.id },
        data: {
          outcome,
          detailJson: JSON.stringify({
            change,
            message,
            endedAt: new Date().toISOString(),
          }),
        },
      });
    let value;
    try {
      value = await run();
    } catch (e) {
      const message =
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message.slice(0, 400)
          : "更新未确认，请核对后台商品。";
      await finish("partial", message);
      throw e;
    }
    await finish("succeeded", "已回读确认");
    return value;
  };
  const reject = async (intent: string, message: string) => {
    if (!Object.hasOwn(actions, intent)) return;
    await prisma.workspaceEvent.create({
      data: {
        ...base,
        action: "blocked",
        title:
          actions[intent as keyof typeof actions] + " · " + products[id].code,
        outcome: "failed",
        detailJson: JSON.stringify({ message }),
      },
    });
  };
  const observed = async (before: Inventory, current: Inventory) => {
    if (
      !before.code ||
      !current.code ||
      before.code === current.code ||
      before.id !== id ||
      current.id !== id ||
      before.product !== products[id].product ||
      current.product !== before.product
    )
      return;
    await prisma.workspaceEvent.create({
      data: {
        ...base,
        action: "barcode",
        title: "主品条码回读 · " + products[id].code,
        outcome: "succeeded",
        detailJson: JSON.stringify({
          observed: { old: before.code, next: current.code },
        }),
      },
    });
  };
  return { track, reject, observed };
}
