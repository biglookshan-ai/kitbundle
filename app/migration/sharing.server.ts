import prisma from "../db.server";
import { rowToCampaign, type GiftCampaign } from "../models/gift-campaign";
import { gid, products, rows, makeCampaign } from "./catalog.server";
import {
  campId,
  pendingCart,
  campaignFor,
  exactEntry,
  shop,
  shape,
  withGifts,
  type Row,
  type RecordView,
  type Facts,
} from "./model";

// Membership is reconstructed solely from confirmed migrations, never every
// variant of a product. An interrupted publish must be reconciled first.
export function matchingRows(row: Row, latest: Record<string, RecordView>) {
  return rows.filter((other) => {
    const job = latest[other.id]?.job;
    return (
      other.id !== row.id &&
      products[other.id].product === products[row.id].product &&
      job &&
      ["active", "done", "publishing"].includes(job.stage) &&
      shape(withGifts(other, job.selectedGifts).free) === shape(row.free)
    );
  });
}
export function scopeFor(
  row: Row,
  latest: Record<string, RecordView>,
  retry = false,
): Row {
  const peers = matchingRows(row, latest);
  const own = latest[row.id]?.job;
  const ids = new Set(peers.map((p) => latest[p.id].job.campaign));
  if (peers.some((p) => latest[p.id].job.stage === "publishing"))
    throw Error("请先完成同页款式的同步，再加入共用活动。");
  if (
    !["done", "active"].includes(own?.stage) &&
    peers.some((p) => latest[p.id].job.repair && !pendingCart(latest[p.id].job))
  )
    throw Error("共用活动有款式待修复，请先复查原款。");
  if (ids.size > 1) throw Error("同页有多条相同活动，请先核对新设置。");
  const campaign = peers.length
    ? latest[peers[0].id].job.campaign
    : campId(row.id);
  const members = [...peers.map((p) => p.id), row.id];
  if (
    !campaign ||
    !members.some((id) => campId(id) === campaign) ||
    (retry && own?.campaign !== campaign)
  )
    throw Error("活动来源与转换记录不一致，请核对新设置。");
  return { ...row, campaign, members };
}
export function compatible(
  c: GiftCampaign,
  expected: GiftCampaign,
  members: string[],
) {
  const terms = (v: GiftCampaign) =>
    Object.entries(v)
      .filter(
        ([key]) =>
          ![
            "id",
            "title",
            "badgeText",
            "triggerProducts",
            "giftProducts",
          ].includes(key),
      )
      .sort(([a], [b]) => a.localeCompare(b));
  const gifts = (v: GiftCampaign) =>
    v.giftProducts
      .map((x) => JSON.stringify([x.id, x.variantIds, x.qty]))
      .sort();
  return (
    members.length > 0 &&
    c.triggerProducts.length === 1 &&
    c.triggerProducts[0].id === expected.triggerProducts[0].id &&
    JSON.stringify([...(c.triggerProducts[0].variantIds || [])].sort()) ===
      JSON.stringify(members.map(gid).sort()) &&
    JSON.stringify(gifts(c)) === JSON.stringify(gifts(expected)) &&
    JSON.stringify(terms(c)) === JSON.stringify(terms(expected))
  );
}
export async function planWrite(row: Row, f: Facts, retry: boolean) {
  const id = campaignFor(row),
    members = row.members!,
    previous = members.filter((x) => x !== row.id);
  const raw = await prisma.giftCampaign.findFirst({ where: { id, shop } });
  if (!raw) {
    if (previous.length || f.entries.some((e) => e.id === id))
      throw Error("共用活动缺失或标记异常，未新建。");
    return { type: "create" as const };
  }
  const existing = rowToCampaign(raw),
    expected = makeCampaign(row, f);
  if (!raw.nodeId && retry && compatible(existing, expected, members))
    return { type: "resync" as const, badge: existing.badgeText };
  if (
    raw.nodeId ||
    !compatible(existing, expected, previous) ||
    !exactEntry({ ...row, id: previous[0], members: previous }, f)
  )
    throw Error("现有活动范围、赠品或同步状态不一致，未覆盖。");
  const trigger = existing.triggerProducts[0];
  return {
    type: "append" as const,
    badge: existing.badgeText,
    async append() {
      const title = existing.title.startsWith("Free gift · ")
        ? "Free gift · " +
          f.products[row.id].title.slice(0, 90) +
          " · " +
          row.free.map((g) => products[g.id].code + " × " + g.q).join("、")
        : existing.title;
      await prisma.$transaction(async (tx) => {
        const saved = await tx.giftCampaign.updateMany({
          where: {
            shop,
            id,
            updatedAt: raw.updatedAt,
            triggerProductsJson: raw.triggerProductsJson,
          },
          data: {
            title,
            triggerProductsJson: JSON.stringify([
              { ...trigger, variantIds: [...trigger.variantIds!, gid(row.id)] },
            ]),
          },
        });
        if (saved.count !== 1) throw Error("共用活动刚被修改，请重新核对。");
        await tx.giftCampaignEvent.create({
          data: {
            shop,
            campaignId: id,
            title,
            action: "updated",
            summary: "加入款式 " + products[row.id].code,
          },
        });
      });
    },
  };
}

// Update only the public heading. A sibling may have changed either the
// heading or the member list since this tab loaded.
export async function saveHeading(
  row: Row,
  f: Facts,
  previous: string,
  next: string,
) {
  const id = campaignFor(row);
  const raw = await prisma.giftCampaign.findFirst({ where: { shop, id } });
  if (
    !raw ||
    raw.nodeId ||
    !row.members ||
    !exactEntry(row, f) ||
    !compatible(rowToCampaign(raw), makeCampaign(row, f), row.members) ||
    (f.entries.find((e) => e.id === id)?.badge ?? "") !== previous ||
    (raw.badgeText !== previous && raw.badgeText !== next)
  )
    throw Error("活动范围或标题已变化，请刷新后核对。");
  // A previous request may have saved locally but not finished storefront sync.
  if (raw.badgeText === next) return;
  await prisma.$transaction(async (tx) => {
    const saved = await tx.giftCampaign.updateMany({
      where: {
        shop,
        id,
        updatedAt: raw.updatedAt,
        badgeText: previous,
        triggerProductsJson: raw.triggerProductsJson,
      },
      data: { badgeText: next },
    });
    if (saved.count !== 1) throw Error("活动刚被修改，请刷新后重试。");
    await tx.giftCampaignEvent.create({
      data: {
        shop,
        campaignId: id,
        title: raw.title,
        action: "updated",
        summary: "前台赠品标题改为 " + next,
      },
    });
  });
}
