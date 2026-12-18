// The custom product templates intentionally hide these cards in the generic picker.
export const customPages = {
  15762296209786: [
    "g_sf_hybrid_075_tw",
    "g_sf_hybrid_075_grip",
    "g_sf_hybrid_12_tw",
    "g_sf_hybrid_12_grip",
  ],
  15184806510970: ["g_la_20261212_la4_tw", "g_la_20261212_la4_grip"],
  6996881473615: ["g_la3_20261214_la3_tw", "g_la3_20261214_la3_grip"],
};
export const tail = (id) => String(id).split("/").pop();
const gid = (id) => "gid://shopify/Product/" + tail(id);
const allowed = (ids, id) =>
  !ids?.length || ids.some((v) => tail(v) === tail(id));
const clean = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const active = (g, now) =>
  !g.archived &&
  !g.hidden &&
  (!g.limited?.enabled ||
    ((!g.limited.startsAt || Date.parse(g.limited.startsAt) <= now) &&
      (g.limited.mode === "revert" ||
        !g.limited.endsAt ||
        Date.parse(g.limited.endsAt) > now)));
export function search(products, query, now = Date.now()) {
  const words = query.trim().split(/\s+/).map(clean);
  const exact = clean(query);
  return products
    .flatMap((main) =>
      (main.config?.jsonValue?.groups || [])
        .filter(
          (g) =>
            g.type === "bundle" &&
            g.accessories?.length &&
            active(g, now) &&
            (!g.storefrontHidden || customPages[tail(main.id)]?.includes(g.id)),
        )
        .map((g) => ({ main, g })),
    )
    .filter(({ main, g }) => {
      const haystack = [
        g.code,
        g.title,
        main.title,
        main.handle,
        ...g.accessories.flatMap((a) => [a.title, a.handle]),
      ]
        .map(clean)
        .join(" ");
      return words.every((w) => haystack.includes(w));
    })
    .sort(
      (a, b) =>
        Number(clean(b.g.code) === exact) - Number(clean(a.g.code) === exact) ||
        (a.g.title || "").localeCompare(b.g.title || ""),
    );
}
export function percent(g, now = Date.now()) {
  const l = g.limited;
  return (
    Number(
      l?.enabled && (!l.endsAt || Date.parse(l.endsAt) > now)
        ? l.discountPercent
        : g.discountPercent,
    ) || 0
  );
}
export function campaigns(main, variant, now = Date.now()) {
  const list = (main.stamp?.jsonValue || [])
    .filter(
      (c) =>
        c.id &&
        allowed(c.triggerVariants, variant) &&
        (!c.startsAt || Date.parse(c.startsAt) <= now) &&
        (!c.endsAt || Date.parse(c.endsAt) > now),
    )
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));
  return (
    list[0]?.exclusive ? [list[0]] : list.filter((c) => !c.exclusive)
  ).filter((c) => c.kind !== "deal");
}
export function selectedParts(kit, products, selection, now = Date.now()) {
  const { main, g } = kit;
  const rows = [],
    choices = [];
  function add(key, ref, role, per = 1, campaign = null) {
    const product = products.get(gid(ref.productId));
    const variants =
      product?.status === "ACTIVE"
        ? product.variants.nodes.filter((v) => allowed(ref.variantIds, v.id))
        : [];
    const variant = selection[key]
      ? variants.find((v) => v.id === selection[key])
      : variants.find((v) => canSell(v, 1)) || variants[0];
    const row = {
      key,
      product,
      variants,
      variant,
      role,
      per,
      campaign,
      label: product?.title || ref.title || ref.productId,
    };
    rows.push(row);
    return row;
  }
  const primary = add(
    "main",
    { productId: main.id, variantIds: g.mainVariantIds },
    "Main",
  );
  g.accessories.forEach((a, i) => add("part" + i, a, "Component"));
  (g.gifts || []).forEach((a, i) =>
    add("gift" + i, a, a.included ? "Included" : "Gift"),
  );
  function choose(key, refs, count, role, campaign = null) {
    const offered = refs.map((a, i) =>
      add(key + "-" + i, a, role, a.qty || 1, campaign),
    );
    if (count >= offered.length) return;
    const picked =
      selection[key] ??
      offered
        .filter((r) => canSell(r.variant, r.per))
        .slice(0, count)
        .map((r) => r.key);
    choices.push({ key, offered, count, picked, role });
    for (const r of offered) r.skipped = !picked.includes(r.key);
  }
  for (const c of campaigns(main, primary.variant?.id, now)) {
    const refs = (c.giftIds || []).map((id) => ({
      productId: gid(id),
      variantIds: c.giftVariants?.[id],
      qty: Number(
        c.giftQty?.[id] ||
          c.qtyPerGift ||
          (c.rewardMode !== "all" && c.perQualifying) ||
          1,
      ),
    }));
    const count =
      c.included || c.rewardMode === "all"
        ? refs.length
        : c.rewardMode === "choice"
          ? Number(c.chooseCount) || 1
          : 1;
    choose(
      "campaign" + c.id,
      c.rewardMode === "fixed" && !c.included ? refs.slice(0, 1) : refs,
      count,
      c.included ? "Included" : "Gift",
      c,
    );
  }
  for (const f of main.config.jsonValue.groups) {
    if (
      f.type === "free" &&
      active(f, now) &&
      !f.storefrontHidden &&
      allowed(f.mainVariantIds, primary.variant?.id)
    )
      choose("free" + f.id, f.accessories, 1, "Bonus");
  }
  const optional = rows.some((r) => r.role === "Gift");
  const decline = optional && !!selection.decline;
  const rank = { Main: 0, Component: 1, Included: 2, Gift: 3, Bonus: 4 };
  rows.sort(
    (a, b) =>
      rank[a.role] - rank[b.role] ||
      Number(!!b.campaign) - Number(!!a.campaign),
  );
  return {
    optional,
    decline,
    choices: choices.filter((c) => !decline || c.role !== "Gift"),
    rows: rows.filter((r) => !r.skipped && (!decline || r.role !== "Gift")),
  };
}
export function canSell(v, n) {
  return (
    !!v &&
    (v.inventoryPolicy === "CONTINUE" ||
      !v.inventoryItem.tracked ||
      v.sellableOnlineQuantity >= n)
  );
}
export function buildLines(kit, parts, qty, group, uuid) {
  const { main, g } = kit;
  const { rows, decline, choices } = parts;
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 9999)
    throw Error("Choose a whole number of kits from 1 to 9999.");
  if (choices.some((c) => c.picked.length !== c.count))
    throw Error("Complete your gift selection.");
  const used = new Map();
  const paid = rows.filter((r) => ["Main", "Component"].includes(r.role));
  const variantTitle = rows[0].variant?.title;
  const mainLabel =
    main.title +
    (variantTitle && variantTitle !== "Default Title"
      ? " (" + variantTitle + ")"
      : "");
  const name = g.title || "Bundle";
  const tags = {
    _cgp_grp: group,
    _cgp_bid: g.id,
    _cgp_kit: name + (g.code ? " · " + g.code : ""),
  };
  if (g.limited?.enabled && g.offerId) tags._cgp_lo = g.offerId;
  return rows.map((r) => {
    const { variant: v, campaign: c, role } = r;
    const quantity = role === "Bonus" ? 1 : qty * r.per;
    const count = (used.get(v?.id) || 0) + quantity;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !canSell(v, count))
      throw Error("Check availability and variant for " + r.label);
    used.set(v.id, count);
    /** @type {Record<string,string>} */
    let props = { ...tags };
    if (role === "Main" && decline)
      props["_KitBundle gift selection"] =
        "Customer selected No thanks for optional free gifts.";
    if (role === "Component") props._addon_for = main.handle;
    if (role === "Bonus")
      props = { _cgp_free: "1", _cgp_free_for: tail(main.id) };
    if (role === "Gift" || role === "Included") {
      const included = role === "Included";
      props = c
        ? { _cgp_gift: c.id, _cgp_per: String(r.per) }
        : {
            ...tags,
            _addon_for: main.handle,
            _cgp_free: "1",
            _cgp_bundle_gift: "1",
            _cgp_requires: paid.map((x) => tail(x.variant.id)).join(","),
          };
      props._cgp_main = tail(rows[0].variant.id);
      if (included)
        Object.assign(props, {
          _cgp_inc: "1",
          _cgp_per: String(r.per),
          "Included with": c ? mainLabel : name,
        });
      else props["Free gift"] = "with " + (c ? mainLabel : name);
      if (c?.endsLabel) props["Free until"] = c.endsLabel;
    }
    return {
      uuid: uuid(),
      variantId: v.id,
      quantity,
      customAttributes: Object.entries(props).map(([key, value]) => ({
        key,
        value,
      })),
    };
  });
}
