import prisma from "../db.server";
import { requireWorkspaceActor, workspaceEnabled } from "./auth.server";
import {
  normalizeDisplay,
  normalizePacking,
} from "../models/bundle-presentation";
import { parseConfig } from "../models/addon-config";
import { readJsonField } from "./catalog.server";
import { pageForPath, type WorkspaceActor } from "./policy";

import { normalizeRules, type NoticeKind } from "./notice-policy";
export { normalizeRules, NOTICE_KINDS, type NoticeKind } from "./notice-policy";
export async function notificationRules(shop: string) {
  const row = await prisma.workspaceSettings.findUnique({ where: { shop } });
  let raw: unknown = {};
  try {
    raw = JSON.parse(row?.rulesJson || "{}");
  } catch {
    /* defaults */
  }
  return normalizeRules(raw);
}
export async function publishNotice(
  shop: string,
  kind: NoticeKind,
  title: string,
  body: string,
  path: string,
  eventId?: string,
) {
  const rule = (await notificationRules(shop))[kind];
  if (!rule.enabled) return;
  await prisma.workspaceNotice.create({
    data: {
      shop,
      kind,
      level: rule.level,
      title: title.slice(0, 300),
      body: body.slice(0, 4000),
      path: /^\/app(?:\/|$)/.test(path) ? path : "/app",
      eventId,
    },
  });
}
/** Keep a useful, explicit summary without retaining submitted credentials or arbitrary form fields. */
export function actionDetails(form: FormData) {
  const intent = String(form.get("intent") || "save").slice(0, 80);
  let data: any;
  try {
    data = JSON.parse(
      String(form.get("config") || form.get("campaign") || "{}"),
    );
  } catch {
    data = {};
  }
  const detail = Array.isArray(data.groups)
    ? {
        groups: data.groups.map((g: any) => ({
          id: g.id,
          title: g.title,
          code: g.code,
          discountPercent: g.discountPercent,
          archived: !!g.archived,
          hidden: !!g.hidden,
          display: normalizeDisplay(g.display),
          packing: normalizePacking(g.packing),
          mainVariantIds: g.mainVariantIds,
          accessories: g.accessories,
          gifts: g.gifts,
        })),
      }
    : {
        title: data.title,
        enabled: data.enabled,
        draft: data.draft,
        presentation: data.presentation,
        showIncludedCard: data.showIncludedCard,
        triggerProducts: data.triggerProducts,
        giftProducts: data.giftProducts,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
      };
  const fields = Object.fromEntries(
    ["id", "role", "product", "variant", "tagOffers", "offerTag"]
      .filter((key) => form.has(key))
      .map((key) => [key, String(form.get(key)).slice(0, 300)]),
  );
  if (form.has("packing")) {
    try {
      Object.assign(detail, {
        packing: normalizePacking(JSON.parse(String(form.get("packing")))),
      });
    } catch {}
  }
  if (intent === "member")
    Object.assign(fields, { pages: form.getAll("page") });
  if (intent === "rules")
    Object.assign(fields, {
      rules: Object.fromEntries(
        [...form.entries()]
          .filter(([key]) => key.includes("."))
          .map(([key, value]) => [key, String(value).slice(0, 100)]),
      ),
    });
  return { intent, detail: { ...detail, ...fields } };
}
function resultFailed(value: unknown) {
  if (value instanceof Response) return value.status >= 400;
  return (
    value &&
    typeof value === "object" &&
    "ok" in value &&
    (value as { ok: unknown }).ok === false
  );
}
/** Create a pending history entry before a mutation; update its outcome after the real handler. */
export async function withWorkspaceAction<T>(
  request: Request,
  action: () => Promise<T>,
): Promise<T> {
  if (!workspaceEnabled()) return action();
  const path = new URL(request.url).pathname;
  const actor = await requireWorkspaceActor(request);
  const form = await request.clone().formData();
  const { intent, detail } = actionDetails(form);
  if (
    intent === "preview" ||
    (path === "/app/notifications" && intent === "read")
  )
    return action();
  const module = pageForPath(path);
  const before = await snapshot(path, form);
  const row = await prisma.workspaceEvent.create({
    data: {
      shop: "cinegearpro.myshopify.com",
      actorId: actor.id,
      actorName: actor.name,
      module,
      action: intent,
      target: path,
      title: `${intent} · ${module}`,
      outcome: "pending",
      detailJson: JSON.stringify({ submitted: detail, before }),
    },
  });
  let value: T;
  try {
    value = await action();
  } catch (error) {
    const redirected =
      error instanceof Response && error.status >= 300 && error.status < 400;
    await finish(
      row.id,
      actor,
      path,
      module,
      redirected ? "succeeded" : "failed",
      form,
      detail,
      before,
    );
    throw error;
  }
  await finish(
    row.id,
    actor,
    path,
    module,
    value && typeof value === "object" && "partial" in value && value.partial
      ? "partial"
      : resultFailed(value)
        ? "failed"
        : "succeeded",
    form,
    detail,
    before,
  );
  return value;
}
async function finish(
  id: string,
  actor: WorkspaceActor,
  path: string,
  module: string,
  outcome: string,
  form: FormData,
  submitted: unknown,
  before: unknown,
) {
  try {
    const after = await snapshot(path, form);
    if (
      outcome === "failed" &&
      after !== null &&
      JSON.stringify(before) !== JSON.stringify(after)
    )
      outcome = "partial";
    await prisma.workspaceEvent.update({
      where: { id },
      data: {
        outcome,
        detailJson: JSON.stringify({ submitted, before, after }),
      },
    });
    if (module === "notifications") return;
    const kind: NoticeKind =
      outcome === "failed" || outcome === "partial"
        ? "system.failed"
        : module === "gifts"
          ? "gifts.saved"
          : module === "packing"
            ? "packing.saved"
            : module === "management"
              ? "access.changed"
              : "offers.saved";
    await publishNotice(
      "cinegearpro.myshopify.com",
      kind,
      outcome === "failed" || outcome === "partial"
        ? "An operation needs attention"
        : `${actor.name} updated ${module}`,
      `${actor.name} · ${path} · ${outcome}`,
      path,
      id,
    );
  } catch {
    // The pending audit row survives. Do not silently report a fully recorded save.
    throw new Response(
      "The operation may have completed, but its history could not be finalized. Review the item before retrying.",
      { status: 503 },
    );
  }
}

async function snapshot(path: string, form: FormData) {
  const shop = "cinegearpro.myshopify.com",
    product = path.match(/^\/app\/products\/(\d+)$/)?.[1];
  if (product) {
    const { unauthenticated } = await import("../shopify.server");
    const { admin } = await unauthenticated.admin(shop);
    return parseConfig(
      JSON.stringify(
        (
          await readJsonField(
            admin,
            `gid://shopify/Product/${product}`,
            "addon_config",
          )
        ).value,
      ),
    );
  }
  if (path.startsWith("/app/gifts/")) {
    const id = path.split("/").pop()!;
    if (id.startsWith("camp_"))
      return prisma.giftCampaign.findFirst({ where: { shop, id } });
  }
  if (path === "/app/management") {
    if (form.get("intent") === "member")
      return prisma.workspaceMember.findFirst({
        where: { shop, id: String(form.get("id")) },
        select: { larkId: true, name: true, role: true, pagesJson: true },
      });
    return notificationRules(shop);
  }
  if (path === "/app/packing")
    return prisma.productPacking.findMany({
      where: {
        shop,
        productId: `gid://shopify/Product/${form.get("product")}`,
      },
    });
  return null;
}
