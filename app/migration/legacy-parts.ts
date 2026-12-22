import type { Part } from "./model";

// Parse the recorded variant IDs only. Do not infer free items from SKUs.
export function legacyParts(raw?: string) {
  if (!raw) return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error("Invalid legacy composition.");
  return rows.map((row): Part & { sku?: string } => {
    const tail = String(row?.variant_id ?? "").replace(
      /^gid:\/\/shopify\/ProductVariant\//,
      "",
    );
    const quantity = row?.quantity;
    const q =
      typeof quantity === "number" ||
      (typeof quantity === "string" && /^[1-9]\d*$/.test(quantity))
        ? Number(quantity)
        : 0;
    if (!/^[1-9]\d*$/.test(tail) || !Number.isSafeInteger(q) || q < 1)
      throw Error(
        "Check legacy component IDs and quantities. SKU-only references need reconciliation.",
      );
    return { id: "gid://shopify/ProductVariant/" + tail, q, sku: row.sku };
  });
}
