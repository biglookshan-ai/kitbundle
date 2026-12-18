import { withProductWrite } from "./product-write.server";
import { publishSharedBundles } from "./bundle-presentation.server";
import prisma from "../db.server";
import { syncOfferTag } from "./shop-settings.server";
import {
  METAFIELD_NAMESPACE,
  METAFIELD_KEY,
  EMPTY_CONFIG,
  parseConfig,
  countAccessories,
  summarizeConfig,
  parseSummaries,
  groupBucket,
  groupForm,
  displayCode,
  offerStateOf,
  isEndedSale,
  effectiveAccessoryPercent,
  clampPercent,
  type Bucket,
  type AddonConfig,
  type ProductSummary,
  type GroupSummary,
} from "./addon-config";
/**
 * Server-only operations for add-on config. Config lives in two places kept in
 * sync by `saveConfig`:
 *
 *  1. The `custom.addon_config` JSON metafield on each MAIN product — the
 *     source of truth, read by the storefront block and the discount Function.
 *  2. A `BundleConfig` row in the app DB — a dashboard index so the admin home
 *     can list configured products without scanning the catalog.
 */

type AdminGraphql = {
  graphql: (query: string, options?: { variables?: any }) => Promise<Response>;
};

/** Fetch a single product's summary + its current add-on config from Shopify. */
export async function readConfig(
  admin: AdminGraphql,
  productId: string,
): Promise<{
  product: ProductSummary | null;
  config: AddonConfig;
  digest: string | null;
}> {
  const response = await admin.graphql(
    `#graphql
      query AddonConfig($id: ID!, $ns: String!, $key: String!) {
        product(id: $id) {
          id
          title
          handle
          featuredImage { url }
          metafield(namespace: $ns, key: $key) {
            value
            compareDigest
          }
        }
      }`,
    {
      variables: {
        id: productId,
        ns: METAFIELD_NAMESPACE,
        key: METAFIELD_KEY,
      },
    },
  );
  const json = await response.json();
  const product = json?.data?.product;
  if (!product)
    return { product: null, config: { ...EMPTY_CONFIG }, digest: null };
  return {
    product: {
      id: product.id,
      title: product.title,
      handle: product.handle,
      image: product.featuredImage?.url ?? null,
    },
    config: parseConfig(product.metafield?.value),
    digest: product.metafield?.compareDigest ?? null,
  };
}

/**
 * Write the config to the product metafield AND mirror it to the dashboard
 * index. If the config has no groups, the metafield is deleted and the mirror
 * row removed so the product no longer shows as "configured".
 */
export async function saveConfig(
  admin: AdminGraphql,
  shop: string,
  product: ProductSummary,
  config: AddonConfig,
  compareDigest?: string | null,
): Promise<{ ok: boolean; userErrors: string[] }> {
  const save = () =>
    saveConfigUnlocked(admin, shop, product, config, compareDigest);
  if (
    compareDigest === undefined &&
    config.groups.every((group) => group.display === undefined)
  )
    return save();
  try {
    return await withProductWrite(shop, product.id, save);
  } catch (error) {
    return {
      ok: false,
      userErrors: [
        error instanceof Error
          ? error.message
          : "The product could not be saved. Reload before retrying.",
      ],
    };
  }
}

async function saveConfigUnlocked(
  admin: AdminGraphql,
  shop: string,
  product: ProductSummary,
  config: AddonConfig,
  compareDigest?: string | null,
): Promise<{ ok: boolean; userErrors: string[] }> {
  const hasGroups = config.groups.length > 0;
  const hasLiveOffer = config.groups.some(
    (g) =>
      !g.archived &&
      !g.hidden &&
      !g.storefrontHidden &&
      g.accessories.length > 0,
  );

  // Search tags that were present before this save (to prune ones now removed).
  const prevRow = await prisma.bundleConfig.findUnique({
    where: { shop_productId: { shop, productId: product.id } },
  });
  const oldTags = searchTagsFromSummaries(parseSummaries(prevRow?.groupsJson));

  if (!hasGroups) {
    await publishSharedBundles(admin, shop, product, config);
    await clearMetafield(admin, product.id);
    await deleteBundleCards(admin, product.id);
    await prisma.bundleConfig.deleteMany({
      where: { shop, productId: product.id },
    });
    await syncOfferTag(admin, shop, product.id, false); // remove our tag
    await syncCodeTags(admin, product.id, oldTags, []); // remove code + name tags
    return { ok: true, userErrors: [] };
  }

  const response = await admin.graphql(
    `#graphql
      mutation SetAddonConfig($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { id }
          userErrors { field message }
        }
      }`,
    {
      variables: {
        metafields: [
          {
            ownerId: product.id,
            namespace: METAFIELD_NAMESPACE,
            key: METAFIELD_KEY,
            type: "json",
            value: JSON.stringify(config),
            ...(compareDigest !== undefined ? { compareDigest } : {}),
          },
        ],
      },
    },
  );
  const json = await response.json();
  const userErrors: string[] = (
    json?.data?.metafieldsSet?.userErrors ?? []
  ).map((e: any) => e.message);

  if (userErrors.length > 0) {
    return { ok: false, userErrors };
  }

  const groupsJson = JSON.stringify(summarizeConfig(config));
  await prisma.bundleConfig.upsert({
    where: { shop_productId: { shop, productId: product.id } },
    create: {
      shop,
      productId: product.id,
      productTitle: product.title,
      productHandle: product.handle,
      productImage: product.image ?? null,
      groupCount: config.groups.length,
      accessoryCount: countAccessories(config),
      groupsJson,
    },
    update: {
      productTitle: product.title,
      productHandle: product.handle,
      productImage: product.image ?? null,
      groupCount: config.groups.length,
      accessoryCount: countAccessories(config),
      groupsJson,
    },
  });

  await syncOfferTag(admin, shop, product.id, hasLiveOffer);
  await syncCodeTags(admin, product.id, oldTags, searchTagsFromConfig(config));
  await writeBundleCards(admin, product, config);
  try {
    await publishSharedBundles(admin, shop, product, config);
  } catch (error) {
    return {
      ok: false,
      userErrors: [
        `Bundle saved, but shared pages need another save: ${error instanceof Error ? error.message : "Publishing failed"}`,
      ],
    };
  }

  return { ok: true, userErrors: [] };
}

/**
 * Reflect bundle codes as product tags so native (and most third-party) storefront
 * search can find a product by its bundle code. Only touches tags we manage: adds
 * the current codes, removes codes that were present on the previous save but are
 * now gone. Never disturbs unrelated tags. Best-effort (never throws).
 */
async function syncCodeTags(
  admin: AdminGraphql,
  productId: string,
  oldCodes: string[],
  newCodes: string[],
): Promise<void> {
  const nextSet = new Set(newCodes.filter(Boolean));
  const toAdd = [...nextSet];
  const toRemove = oldCodes.filter((c) => c && !nextSet.has(c));

  const run = (mutation: "tagsAdd" | "tagsRemove", tags: string[]) =>
    tags.length === 0
      ? Promise.resolve()
      : admin
          .graphql(
            `#graphql
              mutation CodeTag($id: ID!, $tags: [String!]!) {
                ${mutation}(id: $id, tags: $tags) { userErrors { message } }
              }`,
            { variables: { id: productId, tags } },
          )
          .then(() => {})
          .catch(() => {});

  await run("tagsRemove", toRemove);
  await run("tagsAdd", toAdd);
}

/** A kit (bundle/limited) is the only form whose NAME we also make searchable. */
function isKitForm(form: string): boolean {
  return form === "bundle" || form === "limited";
}
const dedupe = (a: string[]): string[] => [...new Set(a.filter(Boolean))];

/**
 * Prefix so KitBundle-managed tags are easy to spot in the admin (they cluster
 * together) and a merchant can search "kb" to list every bundle. It's a SPACE,
 * not a colon: Shopify's search tokenizer splits on whitespace but NOT on ":",
 * so "kb PK0002" still matches a bare "PK0002" query, whereas "kb:PK0002" would
 * not (verified against the live store).
 */
const TAG_PREFIX = "kb ";

/**
 * Terms to expose as product tags so search can find this product by its bundle.
 * Every live group's CODE, plus the NAME of kit groups so "Thunder 5 Kit" is
 * searchable, not just "PK0002" — each written with the `kb ` prefix.
 */
function searchTagsFromConfig(config: AddonConfig): string[] {
  const out: string[] = [];
  for (const g of config.groups) {
    if (g.archived || g.hidden || g.storefrontHidden) continue;
    if (g.code) out.push(TAG_PREFIX + g.code);
    if (isKitForm(groupForm(g)) && g.title) out.push(TAG_PREFIX + g.title);
  }
  return dedupe(out);
}
/**
 * Terms to REMOVE, from the previous save's summaries. Includes both the current
 * `kb `-prefixed form and the legacy bare form, so any tags written before the
 * prefix existed get cleaned up on the next save.
 */
function searchTagsFromSummaries(summaries: GroupSummary[]): string[] {
  const out: string[] = [];
  for (const s of summaries) {
    if (s.code) out.push(TAG_PREFIX + s.code, s.code);
    if (isKitForm(s.form) && s.title) out.push(TAG_PREFIX + s.title, s.title);
  }
  return dedupe(out);
}

/** Metafield holding pre-computed search cards for this product's bundles. */
const CARDS_KEY = "kitbundle_cards"; // custom.kitbundle_cards (JSON)

/**
 * Write a self-contained card summary for each bundle so the search UI can render
 * a composite bundle card in pure Liquid — no all_products lookups (which cap at
 * 20/page). Only plain bundles (stable price); sale-kits are time-dependent and
 * excluded for now. Best-effort; never blocks the save.
 */
async function writeBundleCards(
  admin: AdminGraphql,
  product: ProductSummary,
  config: AddonConfig,
): Promise<void> {
  const kits = config.groups.filter(
    (g) =>
      !g.archived &&
      !g.hidden &&
      !g.storefrontHidden &&
      groupBucket(g) === "bundle",
  );
  if (kits.length === 0) {
    await deleteBundleCards(admin, product.id);
    return;
  }
  const ids = new Set<string>([product.id]);
  for (const g of kits) for (const a of g.accessories) ids.add(a.productId);

  const {
    prices,
    info,
    variants,
    compareAt: originals,
  } = await fetchProductPrices(admin, [...ids]);
  const toCents = (n: number) => Math.round(n * 100);

  const cards = kits.map((g) => {
    const pct = clampPercent(g.discountPercent);
    const rep = (pid: string, allowed?: string[]) => {
      const all = variants[pid] || [],
        v = (
          allowed?.length ? all.filter((x) => allowed.includes(x.id)) : all
        )[0];
      const now = v?.price ?? (Number(prices[pid]) || 0);
      return {
        now,
        was: Math.max(now, v?.compareAt ?? (Number(originals[pid]) || now)),
      };
    };
    const components = [
      rep(product.id, g.mainVariantIds),
      ...g.accessories.map((a) => rep(a.productId, a.variantIds)),
    ];
    const compareAt = components.reduce((s, x) => s + toCents(x.was), 0);
    const price = components.reduce(
      (s, x) => s + Math.round(toCents(x.now) * (1 - pct / 100)),
      0,
    );
    const images = g.accessories
      .map((a) => info[a.productId]?.image)
      .filter(Boolean);
    return {
      code: displayCode(g),
      title: g.title,
      items: g.accessories.length + 1, // main + accessories
      price, // cents — theme renders with `| money`
      compareAt, // cents
      cover: g.coverImage || "", // bundle cover image URL ("" = none → fall back to product image)
      images, // accessory image URLs (main image comes from the product itself)
    };
  });

  await admin
    .graphql(
      `#graphql
        mutation SetBundleCards($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) { userErrors { message } }
        }`,
      {
        variables: {
          metafields: [
            {
              ownerId: product.id,
              namespace: METAFIELD_NAMESPACE,
              key: CARDS_KEY,
              type: "json",
              value: JSON.stringify(cards),
            },
          ],
        },
      },
    )
    .then(() => {})
    .catch(() => {});
}

async function deleteBundleCards(admin: AdminGraphql, productId: string) {
  await admin
    .graphql(
      `#graphql
        mutation DelBundleCards($metafields: [MetafieldIdentifierInput!]!) {
          metafieldsDelete(metafields: $metafields) {
            deletedMetafields { key }
            userErrors { message }
          }
        }`,
      {
        variables: {
          metafields: [
            {
              ownerId: productId,
              namespace: METAFIELD_NAMESPACE,
              key: CARDS_KEY,
            },
          ],
        },
      },
    )
    .then(() => {})
    .catch(() => {});
}

async function clearMetafield(admin: AdminGraphql, productId: string) {
  await admin.graphql(
    `#graphql
      mutation ClearAddonConfig($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) {
          deletedMetafields { key }
          userErrors { message }
        }
      }`,
    {
      variables: {
        metafields: [
          {
            ownerId: productId,
            namespace: METAFIELD_NAMESPACE,
            key: METAFIELD_KEY,
          },
        ],
      },
    },
  );
}

export type VariantOption = {
  id: string;
  title: string;
  /** Selling price of this variant. */
  price?: number;
  /** True original (compare-at) of this variant; equals price when not on sale. */
  compareAt?: number;
};
export type ProductMeta = {
  title: string;
  handle: string;
  image: string | null;
};

/**
 * Live prices (major units) + variant lists + current title/handle/image for a
 * set of products, for the editor's preview, variant picker, and to keep the
 * stored accessory title/handle in sync with Shopify.
 */
export async function fetchProductPrices(
  admin: AdminGraphql,
  ids: string[],
): Promise<{
  prices: Record<string, number>;
  compareAt: Record<string, number>;
  variants: Record<string, VariantOption[]>;
  info: Record<string, ProductMeta>;
  /** Total stock across variants (null = not tracked / unknown). read_products. */
  inventory: Record<string, number | null>;
  currency: string;
}> {
  const unique = Array.from(new Set(ids)).filter(Boolean);
  if (unique.length === 0)
    return {
      prices: {},
      compareAt: {},
      variants: {},
      info: {},
      inventory: {},
      currency: "USD",
    };
  const prices: Record<string, number> = {};
  // True original (compare-at) of the representative variant, so a product that
  // is ALREADY on sale shows its real MSRP — not the already-discounted price.
  const compareAt: Record<string, number> = {};
  const variants: Record<string, VariantOption[]> = {};
  const info: Record<string, ProductMeta> = {};
  const inventory: Record<string, number | null> = {};
  let currency = "USD";

  // Shopify's `nodes` query is capped at 250 ids, so batch (a store with 200+
  // bundles easily references more products than that).
  const nodes: any[] = [];
  for (let i = 0; i < unique.length; i += 250) {
    const chunk = unique.slice(i, i + 250);
    const resp = await admin.graphql(
      `#graphql
        query Prices($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on Product {
              id
              title
              handle
              totalInventory
              featuredImage { url }
              priceRangeV2 { minVariantPrice { amount currencyCode } }
              variants(first: 100) { nodes { id title price compareAtPrice } }
            }
          }
        }`,
      { variables: { ids: chunk } },
    );
    const json = await resp.json();
    for (const n of json?.data?.nodes ?? []) nodes.push(n);
  }

  for (const n of nodes) {
    if (!n?.id) continue;
    info[n.id] = {
      title: n.title ?? "",
      handle: n.handle ?? "",
      image: n.featuredImage?.url ?? null,
    };
    inventory[n.id] =
      typeof n.totalInventory === "number" ? n.totalInventory : null;
    const mp = n?.priceRangeV2?.minVariantPrice;
    if (mp) {
      prices[n.id] = Number(mp.amount) || 0;
      currency = mp.currencyCode || currency;
    }
    const rawVariants = (n?.variants?.nodes ?? []).filter((v: any) => v?.id);
    // Representative variant = the lowest-priced one (matches minVariantPrice).
    let rep: any = null;
    for (const v of rawVariants) {
      const p = Number(v.price) || 0;
      if (!rep || p < (Number(rep.price) || 0)) rep = v;
    }
    if (rep) {
      const repPrice = Number(rep.price) || prices[n.id] || 0;
      const repCompare = Number(rep.compareAtPrice) || 0;
      // Use compare-at only when it's a real higher MSRP; else there's no
      // pre-existing discount and the "original" equals the current price.
      compareAt[n.id] = repCompare > repPrice ? repCompare : repPrice;
    }
    const vs = rawVariants.map((v: any) => {
      const p = Number(v.price) || 0;
      const c = Number(v.compareAtPrice) || 0;
      return { id: v.id, title: v.title, price: p, compareAt: c > p ? c : p };
    });
    if (vs.length) variants[n.id] = vs;
  }
  return { prices, compareAt, variants, info, inventory, currency };
}

/** List all configured products for the dashboard, newest first. */
export function listConfigs(shop: string) {
  return prisma.bundleConfig.findMany({
    where: { shop },
    orderBy: { updatedAt: "desc" },
  });
}

export type DetailedConfig = {
  productId: string;
  numericId: string;
  title: string;
  handle: string;
  image: string | null;
  updatedAt: Date;
  config: AddonConfig;
};

/**
 * Dashboard data straight from the source of truth: one batched query reads the
 * live `addon_config` metafield (+ image) of every configured product, so the
 * "by bundle / by add-on" views are always correct without needing a re-save.
 */
export async function listConfigsDetailed(
  admin: AdminGraphql,
  shop: string,
): Promise<DetailedConfig[]> {
  const rows = await prisma.bundleConfig.findMany({
    where: { shop },
    orderBy: { updatedAt: "desc" },
  });
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.productId);
  const response = await admin.graphql(
    `#graphql
      query DashboardConfigs($ids: [ID!]!, $ns: String!, $key: String!) {
        nodes(ids: $ids) {
          ... on Product {
            id
            title
            handle
            featuredImage { url }
            metafield(namespace: $ns, key: $key) { value }
          }
        }
      }`,
    { variables: { ids, ns: METAFIELD_NAMESPACE, key: METAFIELD_KEY } },
  );
  const json = await response.json();
  const nodes: any[] = json?.data?.nodes ?? [];
  const byId = new Map<string, any>();
  for (const n of nodes) if (n?.id) byId.set(n.id, n);

  const out: DetailedConfig[] = [];
  for (const row of rows) {
    const node = byId.get(row.productId);
    if (!node) continue; // product deleted since it was configured
    out.push({
      productId: row.productId,
      numericId: row.productId.replace("gid://shopify/Product/", ""),
      title: node.title ?? row.productTitle,
      handle: node.handle ?? row.productHandle,
      image: node.featuredImage?.url ?? null,
      updatedAt: row.updatedAt,
      config: parseConfig(node.metafield?.value),
    });
  }
  return out;
}

/**
 * Build the admin overview: per-product summaries + per-bucket group lists +
 * counts. Shared by the Dashboard and the Bundles / Add-ons list pages so they
 * all read the same source.
 */
export async function buildOffersOverview(admin: AdminGraphql, shop: string) {
  const detailed = await listConfigsDetailed(admin, shop);

  // Prices for every product referenced (mains + accessories), for the list
  // pages' original/discounted totals. One batched query.
  const allIds = new Set<string>();
  for (const d of detailed) {
    allIds.add(d.productId);
    for (const g of d.config.groups)
      for (const a of g.accessories) allIds.add(a.productId);
  }
  const {
    prices,
    info: priceInfo,
    currency,
  } = await fetchProductPrices(admin, [...allIds]);
  const priceOf = (id: string) => Number(prices[id]) || 0;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  const products = detailed.map((d) => {
    const counts: Record<Bucket, number> = {
      bundle: 0,
      sale: 0,
      addon: 0,
      free: 0,
    };
    let accessoryCount = 0;
    for (const g of d.config.groups) {
      if (g.archived) continue;
      counts[groupBucket(g)] += 1;
      accessoryCount += g.accessories.length;
    }
    return {
      id: d.productId,
      numericId: d.numericId,
      title: d.title,
      image: d.image,
      accessoryCount,
      updatedAt: d.updatedAt,
      counts,
    };
  });

  const lists: Record<Bucket, any[]> = {
    bundle: [],
    sale: [],
    addon: [],
    free: [],
  };
  for (const d of detailed) {
    for (const g of d.config.groups) {
      if (g.archived) continue;
      const bucket = groupBucket(g);
      const saleState = bucket === "sale" ? offerStateOf(g.limited) : null;

      // The discount % currently in effect (drives the "now" price):
      //  - normal bundle -> group %
      //  - live sale -> deep %; upcoming -> normal until it starts;
      //    ended+revert -> normal; ended+"end" -> full price (0)
      const salePct = g.limited ? clampPercent(g.limited.discountPercent) : 0;
      const groupPct = clampPercent(g.discountPercent);
      let bundlePct = groupPct;
      if (bucket === "sale") {
        if (saleState === "active") bundlePct = salePct;
        else if (saleState === "ended")
          bundlePct = g.limited?.mode === "end" ? 0 : groupPct;
        else bundlePct = groupPct; // upcoming: normal price until it starts
      }

      // Per-accessory rows. Bundles apply ONE % to the whole kit; add-ons use
      // each accessory's own effective %.
      const accessories = g.accessories.map((a) => {
        const price = priceOf(a.productId);
        const pct =
          bucket === "addon" ? effectiveAccessoryPercent(g, a) : bundlePct;
        return {
          title: priceInfo[a.productId]?.title || a.title || a.handle,
          image: priceInfo[a.productId]?.image ?? null,
          price,
          pct,
          now: round2(price * (1 - pct / 100)),
        };
      });

      const mainPrice = priceOf(d.productId);
      // Bundle = main + accessories at the kit %. Add-on = accessories only
      // (each at its own %); the main product is just where they appear.
      const origTotal =
        bucket === "addon"
          ? round2(accessories.reduce((s, a) => s + a.price, 0))
          : round2(mainPrice + accessories.reduce((s, a) => s + a.price, 0));
      const nowTotal =
        bucket === "addon"
          ? round2(accessories.reduce((s, a) => s + a.now, 0))
          : round2(
              mainPrice * (1 - bundlePct / 100) +
                accessories.reduce((s, a) => s + a.now, 0),
            );

      lists[bucket].push({
        key: d.numericId + ":" + g.id,
        groupId: g.id,
        code: displayCode(g),
        title: g.title,
        productTitle: d.title,
        productImage: d.image,
        numericId: d.numericId,
        accessoryCount: g.accessories.length,
        discountPercent: groupPct,
        mainPrice,
        accessories,
        origTotal,
        nowTotal,
        effectivePct: bundlePct,
        salePct: bucket === "sale" ? salePct : null,
        saleState,
        saleMode: bucket === "sale" ? (g.limited?.mode ?? "revert") : null,
        startsAt: bucket === "sale" ? (g.limited?.startsAt ?? "") : null,
        endsAt: bucket === "sale" ? (g.limited?.endsAt ?? "") : null,
        dim: bucket === "sale" ? isEndedSale(g) : false,
      });
    }
  }

  return {
    products,
    currency,
    lists,
    stats: {
      products: products.length,
      bundle: lists.bundle.length,
      sale: lists.sale.length,
      addon: lists.addon.length,
      free: lists.free.length,
    },
  };
}
