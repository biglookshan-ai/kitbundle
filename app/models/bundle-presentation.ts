/** Shared by the editor, publisher and What's included renderer. No server imports. */
export type DisplayProduct = { id: string; title: string; handle: string };
export type BundleDisplay = { enabled: boolean; products: DisplayProduct[] };
export type PackingImage = { url: string; alt: string; caption: string };
export type PackingItem = {
  id: string;
  title: string;
  quantity: number;
  image: string;
};
export type PackingDocument = {
  enabled: boolean;
  title: string;
  images: PackingImage[];
  items: PackingItem[];
  notes: string;
};
export type AutomaticPackingItem = {
  variantId: string;
  productId?: string;
  title: string;
  quantity: number;
  image?: string;
  included: boolean;
};
export const emptyPacking = (): PackingDocument => ({
  enabled: false,
  title: "What's included",
  images: [],
  items: [],
  notes: "",
});
const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const productId = (v: unknown): v is string =>
  typeof v === "string" && /^gid:\/\/shopify\/Product\/\d+$/.test(v);
export function packingImageUrl(value: unknown): string {
  const v = text(value, 2048);
  if (!v) return "";
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
}
export function normalizeDisplay(raw: unknown): BundleDisplay {
  const v = raw as Partial<BundleDisplay> | null;
  const found = new Set<string>();
  const products = (Array.isArray(v?.products) ? v.products : [])
    .filter((p) => {
      if (!p || !productId(p.id) || found.has(p.id)) return false;
      found.add(p.id);
      return true;
    })
    .slice(0, 30)
    .map((p) => ({
      id: p.id,
      title: text(p.title, 200),
      handle: text(p.handle, 200),
    }));
  return { enabled: v?.enabled === true, products };
}
export function normalizePacking(raw: unknown): PackingDocument {
  const v = raw as Partial<PackingDocument> | null;
  const ids = new Set<string>();
  const items = (Array.isArray(v?.items) ? v.items : [])
    .slice(0, 100)
    .map((item, i) => {
      let id = text(item?.id, 80) || `item-${i + 1}`;
      if (ids.has(id)) id = `${id}-${i + 1}`;
      ids.add(id);
      return {
        id,
        title: text(item?.title, 300),
        quantity: Math.min(
          999,
          Math.max(1, Math.floor(Number(item?.quantity)) || 1),
        ),
        image: packingImageUrl(item?.image),
      };
    })
    .filter((item) => item.title);
  const images = (Array.isArray(v?.images) ? v.images : [])
    .slice(0, 12)
    .map((image) => ({
      url: packingImageUrl(image?.url),
      alt: text(image?.alt, 300),
      caption: text(image?.caption, 500),
    }))
    .filter((image) => image.url);
  return {
    enabled: v?.enabled === true,
    title: text(v?.title, 160) || "What's included",
    items,
    images,
    notes: text(v?.notes, 4000),
  };
}
/** Validation uses the actual paid composition, including resolved contents of a native base kit. */
export function validateDisplay(
  display: BundleDisplay,
  paidMembers: DisplayProduct[],
): string[] {
  if (!display.enabled) return [];
  const ids = new Set(paidMembers.map((p) => p.id));
  if (!display.products.length)
    return ["Choose at least one product page for this shared bundle."];
  return display.products
    .filter((p) => !ids.has(p.id))
    .map((p) => `${p.title || p.id} is not a paid member of this bundle.`);
}
/** Automatic quantities already come from the actual purchase selection; never multiply them again. */
export function buildPacking(
  document: PackingDocument,
  automatic: AutomaticPackingItem[],
  units = 1,
) {
  const quantity = Math.max(1, Math.floor(units) || 1);
  const groups = new Map<string, AutomaticPackingItem>();
  for (const item of automatic) {
    if (
      !item.variantId ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    )
      continue;
    const key = `${item.included ? "included" : "gift"}:${item.variantId}`;
    const previous = groups.get(key);
    // The same resolved line may be described by both a bundle and a campaign.
    // Inputs are the final selection lines, so distinct cart lines add; callers deduplicate source rules upstream.
    groups.set(key, {
      ...item,
      quantity: (previous?.quantity || 0) + Math.floor(item.quantity),
      image: packingImageUrl(item.image),
    });
  }
  const all = [...groups.values()];
  return {
    ...document,
    items: document.items.map((item) => ({
      ...item,
      quantity: item.quantity * quantity,
    })),
    included: all.filter((item) => item.included),
    gifts: all.filter((item) => !item.included),
  };
}
