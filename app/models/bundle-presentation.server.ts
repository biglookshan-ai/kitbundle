import prisma from "../db.server";
import {
  PAID_CONTENTS,
  readJsonField,
  writeJsonField,
  type CatalogAdmin,
} from "../team/catalog.server";
import {
  normalizeDisplay,
  normalizePacking,
  validateDisplay,
  type DisplayProduct,
} from "./bundle-presentation";
import type { AddonGroup, ProductSummary, AddonConfig } from "./addon-config";
function parse(raw: string | undefined, fallback: any = null) {
  try {
    return JSON.parse(raw || "null") ?? fallback;
  } catch {
    throw Error(
      "A native kit has invalid contents. Review its composition first.",
    );
  }
}
/** Resolve only variants offered by this bundle. Gift-only components never become display pages. */
export async function paidMembers(
  admin: CatalogAdmin,
  product: ProductSummary,
  group: AddonGroup,
  variants: Record<string, { id: string }[]>,
): Promise<DisplayProduct[]> {
  const direct = [
    {
      productId: product.id,
      handle: product.handle,
      title: product.title,
      variantIds: group.mainVariantIds,
    },
    ...group.accessories.filter((a) => !a.included),
  ];
  let pending = direct.flatMap((p) =>
    (variants[p.productId] || [])
      .filter((v) => !p.variantIds?.length || p.variantIds.includes(v.id))
      .map((v) => v.id),
  );
  const members = new Map<string, DisplayProduct>(),
    seen = new Set<string>(),
    nodes = new Map<string, { product: any; parts: string[] }>();
  for (let depth = 0; pending.length; depth++) {
    if (depth > 8 || seen.size + pending.length > 250)
      throw Error(
        "This kit is too large or has cyclic contents. Review it before sharing.",
      );
    const ids = [...new Set(pending)].filter((id) => !seen.has(id));
    if (!ids.length) break;
    ids.forEach((id) => seen.add(id));
    pending = [];
    const json = await (
      await admin.graphql(PAID_CONTENTS, { variables: { ids } })
    ).json();
    if (json.errors?.length || json.data?.nodes?.some((n: any) => !n))
      throw Error("Unable to verify the paid bundle composition.");
    for (const v of json.data?.nodes || []) {
      const p = v.product;
      if (!p?.giftOnly)
        members.set(p.id, { id: p.id, title: p.title, handle: p.handle });
      const kit = parse(v.kit?.value),
        legacy = parse(v.legacy?.value, []);
      const parts = Array.isArray(kit?.p)
        ? kit.p.map((p: any) => ({ id: p.v, q: p.q }))
        : Array.isArray(legacy)
          ? legacy.map((p: any) => ({ id: p.variant_id, q: p.quantity }))
          : [];
      const children: string[] = [];
      for (const part of parts) {
        const id = String(part.id || "").replace(
          /^gid:\/\/shopify\/ProductVariant\//,
          "",
        );
        if (
          /^\d+$/.test(id) &&
          (part.q == null ? 1 : Number(part.q)) > 0 &&
          `gid://shopify/ProductVariant/${id}` !== v.id
        ) {
          const child = `gid://shopify/ProductVariant/${id}`;
          children.push(child);
          if (!seen.has(child)) pending.push(child);
        }
      }
      nodes.set(v.id, { product: p, parts: children });
    }
  }
  if (!members.has(product.id))
    throw Error("The main product cannot be a gift-only item.");
  function collect(id: string, trail = new Set<string>()): Set<string> {
    if (trail.has(id))
      throw Error(
        "A native kit has cyclic contents. Review it before sharing.",
      );
    const node = nodes.get(id);
    if (!node) throw Error("A kit component could not be verified.");
    if (node.product?.giftOnly) return new Set();
    const result = new Set<string>([node.product.id]),
      next = new Set(trail);
    next.add(id);
    for (const child of node.parts)
      for (const pid of collect(child, next)) result.add(pid);
    return result;
  }
  const eligible = new Set<string>();
  for (const part of direct) {
    if (
      part.variantIds?.some(
        (id) => !(variants[part.productId] || []).some((v) => v.id === id),
      )
    )
      throw Error(
        "An offered variant could not be verified. Reload the product and review its allowed variants.",
      );
    const offered = (variants[part.productId] || []).filter(
      (v) => !part.variantIds?.length || part.variantIds.includes(v.id),
    );
    if (!offered.length)
      throw Error("A paid component has no offered variants.");
    const sets = offered.map((v) => collect(v.id));
    for (const pid of sets[0])
      if (sets.every((set) => set.has(pid))) eligible.add(pid);
  }
  return [...members.values()].filter((product) => eligible.has(product.id));
}
export async function validatePresentations(
  admin: CatalogAdmin,
  product: ProductSummary,
  config: AddonConfig,
  variants: Record<string, { id: string }[]>,
) {
  for (const group of config.groups) {
    if (group.type !== "bundle") {
      delete group.display;
      delete group.packing;
      continue;
    }
    group.display = normalizeDisplay(group.display);
    group.packing = normalizePacking(group.packing);
    if (!group.display.enabled || group.archived || group.hidden) continue;
    const members = await paidMembers(admin, product, group, variants),
      errors = validateDisplay(group.display, members);
    if (errors.length) throw Error(errors.join(" "));
    group.display.products = group.display.products.map(
      (p) => members.find((m) => m.id === p.id)!,
    );
  }
}
/** Only pointers are mirrored. A stale pointer cannot enable an unselected page: the renderer rechecks canonical config. */
export async function publishSharedBundles(
  admin: CatalogAdmin,
  shop: string,
  product: ProductSummary,
  config: AddonConfig,
) {
  // Legacy scripts that have never opted into sharing retain their existing save path.
  if (
    config.groups.length &&
    config.groups.every((g) => g.display === undefined)
  )
    return;
  const old = await prisma.bundleDisplay.findMany({
    where: { shop, ownerProductId: product.id },
  });
  const desired = config.groups
    .filter(
      (g) =>
        g.type === "bundle" && !g.archived && !g.hidden && g.display?.enabled,
    )
    .flatMap((g) =>
      g
        .display!.products.filter((p) => p.id !== product.id)
        .map((p) => ({
          shop,
          ownerProductId: product.id,
          groupId: g.id,
          displayProductId: p.id,
          ownerHandle: product.handle,
          displayHandle: p.handle,
          title: g.title,
        })),
    );
  const targets = [
    ...new Set([
      ...old.map((r) => r.displayProductId),
      ...desired.map((r) => r.displayProductId),
    ]),
  ];
  for (const id of targets) {
    const { value, digest } = await readJsonField(
      admin,
      id,
      "kb_shared_bundles",
    );
    const retained = (Array.isArray(value) ? value : []).filter(
      (r) => r.ownerProductId !== product.id,
    );
    const rows = desired.filter((r) => r.displayProductId === id);
    // Stage target identities before a storefront write so partial saves can always be cleaned up.
    if (rows.length)
      await prisma.bundleDisplay.createMany({
        data: rows,
        skipDuplicates: true,
      });
    await writeJsonField(
      admin,
      id,
      "kb_shared_bundles",
      [
        ...retained,
        ...rows.map((r) => ({
          ownerProductId: r.ownerProductId,
          ownerHandle: r.ownerHandle,
          groupId: r.groupId,
        })),
      ],
      digest,
    );
    await prisma.$transaction([
      prisma.bundleDisplay.deleteMany({
        where: { shop, ownerProductId: product.id, displayProductId: id },
      }),
      prisma.bundleDisplay.createMany({ data: rows }),
    ]);
  }
}
