// @ts-check

/**
 * Product-discount Function for the Add-on / Bundle / Free-gift app.
 *
 * Tamper-proof on the discount itself: every percentage and the list of which
 * products are accessories always come from a MAIN product's `custom.addon_config`
 * metafield, never from a client value. Cart line attributes only GROUP a kit.
 *
 * ONE Function powers several automatic-discount nodes:
 *
 *  - The MAIN node (no `discountNode` metafield) handles ADD-ON, FREE gifts, and
 *    BUNDLE prices. A bundle's `discountPercent` is its NORMAL/standing price and
 *    also the "revert" price after a limited offer ends. A bundle whose limited
 *    offer is mode "end" gets NO main-node discount (full price outside the
 *    window). Always on.
 *
 *  - Each LIMITED node carries an `offerId` in its app-reserved metafield and a
 *    native `startsAt`/`endsAt` window, so Shopify only invokes it inside the
 *    window — the deep price is time-gated server-side. The limited node and the
 *    main node are set NOT to combine, so on a limited bundle line the deeper of
 *    {limited deep price, main normal price} wins: inside the window the deep
 *    price; after expiry only the normal price (mode "revert") or nothing (mode
 *    "end") remains. No clock needed in the (stateless) Function.
 *
 * @typedef {import("../generated/api").RunInput} RunInput
 * @typedef {import("../generated/api").FunctionRunResult} FunctionRunResult
 */

/** @type {FunctionRunResult} */
const EMPTY = {
  discountApplicationStrategy: /** @type {any} */ ("ALL"),
  discounts: [],
};

/** Clamp a raw percent into a safe 0–100 number. */
function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/**
 * Which campaigns on ONE product are given (same rule as the admin and the
 * storefront). Highest priority first (ties keep stamp order): the top one is
 * exclusive → only it; otherwise every non-exclusive campaign.
 * @param {any[]} list
 */
function overlapWinners(list) {
  if (list.length <= 1) return list;
  const sorted = list
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) =>
        (Number(b.c.priority) || 0) - (Number(a.c.priority) || 0) || a.i - b.i,
    )
    .map((x) => x.c);
  if (sorted[0].exclusive) return [sorted[0]];
  return sorted.filter((c) => !c.exclusive);
}

/**
 * A gift campaign's reward rule from its stamp: k = how many DIFFERENT gifts
 * may be free, q = free units of each gift per qualifying unit. Stamps written
 * before `chooseCount`/`qtyPerGift` existed: "all" gave one of every gift per
 * unit (perQualifying was ignored); "fixed"/"choice" gave perQualifying units of
 * one gift.
 */
function giftRuleOf(e) {
  const mode = e && e.rewardMode;
  const nGifts = Array.isArray(e && e.giftIds) ? e.giftIds.length : 0;
  const k =
    mode === "all"
      ? Math.max(1, nGifts)
      : mode === "choice"
        ? Math.max(1, Math.floor(Number(e.chooseCount)) || 1)
        : 1;
  const q = Math.max(
    1,
    Math.floor(
      Number(e && e.qtyPerGift) ||
        (mode === "all" ? 1 : Number(e && e.perQualifying)) ||
        1,
    ),
  );
  // Per-gift quantities { productIdTail: n } (current stamps); q is the
  // fallback for gifts without an entry and for older stamps.
  /** @type {Record<string, number>} */
  const qmap = {};
  const gq = e && e.giftQty;
  if (gq && typeof gq === "object") {
    for (const t of Object.keys(gq)) {
      const n = Math.floor(Number(gq[t]));
      if (n >= 1) qmap[String(t)] = n;
    }
  }
  return { k, q, qmap };
}

/** Numeric tail of a gid, for tolerant variant id comparison. */
function gidTail(id) {
  return String(id ?? "").split("/").pop();
}

/**
 * Is a gift campaign inside its date window TODAY (store's local date)?
 * Server-side cutoff: without it an old cart — or a hand-made `_cgp_gift`
 * line — could claim a gift free after the campaign ended (the storefront only
 * stops OFFERING it). Uses the publisher's store-local `startDate`/`endDate`
 * (YYYY-MM-DD), falling back to the UTC date of `startsAt`/`endsAt` for stamps
 * written before those fields existed. ISO dates compare as plain strings.
 */
function campaignDateOk(e, today) {
  if (!today) return true;
  const start =
    (typeof e.startDate === "string" && e.startDate) ||
    (typeof e.startsAt === "string" ? e.startsAt.slice(0, 10) : "");
  const end =
    (typeof e.endDate === "string" && e.endDate) ||
    (typeof e.endsAt === "string" ? e.endsAt.slice(0, 10) : "");
  if (start && today < start) return false;
  if (end && today > end) return false;
  return true;
}

/**
 * Does this add-on group apply to the given main variant?
 * No restriction (empty mainVariantIds) = applies to every variant.
 * Mirrors the storefront's show/hide rule so the discount cap can't be
 * inflated by adding a non-participating variant to the cart.
 */
function groupAllowsVariant(group, variantId) {
  const ids = group?.mainVariantIds;
  if (!Array.isArray(ids) || ids.length === 0) return true;
  const tail = gidTail(variantId);
  return ids.some((g) => gidTail(g) === tail);
}

/**
 * Is this accessory line's variant one the group OFFERS? An accessory with
 * `variantIds` offers only those variants (the storefront shows nothing else);
 * without the check a hand-made cart could swap in a pricier variant of the
 * same product and still get the group's %. No list = every variant.
 */
function accVariantOk(group, pid, variantId) {
  const accessories = Array.isArray(group?.accessories) ? group.accessories : [];
  const a = accessories.find((x) => x?.productId === pid);
  const ids = a?.variantIds;
  if (!Array.isArray(ids) || ids.length === 0) return true;
  const tail = gidTail(variantId);
  return ids.some((g) => gidTail(g) === tail);
}

/** A group that is not on offer: archived, or hidden while being edited. */
function offGroup(group) {
  return !!(group?.archived || group?.hidden);
}

/** Find the bundle group with this group id inside a main's config. */
function findBundleById(config, bid) {
  if (!bid) return null;
  const groups = Array.isArray(config?.groups) ? config.groups : [];
  for (const group of groups) {
    if (offGroup(group)) continue;
    if (group?.type === "bundle" && group?.id === bid) return group;
  }
  return null;
}

/*
 * Discount names customers see (cart, checkout, order, emails), 11/6: "Bundle & Save N%" (bundle and its limited offer),
 * "Add-on & Save N%", "Combo deal: extra N%" / "Combo deal N%", "Free gift", "Included". The bundle's own name and
 * code stay internal: the product block adds them to each bundle line as the hidden property _cgp_kit (staff see it on
 * the order in admin; customers don't).
 */

/** Find the bundle group with this offerId inside a main's config. */
function findBundleByOffer(config, offerId) {
  const groups = Array.isArray(config?.groups) ? config.groups : [];
  for (const group of groups) {
    if (offGroup(group)) continue;
    if (group?.type === "bundle" && group?.offerId === offerId) return group;
  }
  return null;
}

function allPresentUnder(group, present) {
  const accessories = Array.isArray(group?.accessories) ? group.accessories : [];
  return (
    accessories.length > 0 &&
    accessories.every(
      (a) => typeof a?.productId === "string" && present && present.has(a.productId),
    )
  );
}

/**
 * How many COMPLETE kits of `group` exist under a grp tag: the min of the main
 * quantity and every accessory's quantity. A bundle is 1:1, so bumping only the
 * main's quantity does NOT create more discounted kits.
 */
function kitCount(group, mainQty, qmap) {
  let n = Math.max(0, Number(mainQty) || 0);
  const accessories = Array.isArray(group?.accessories) ? group.accessories : [];
  for (const a of accessories) {
    const q = (qmap && qmap.get(a?.productId)) ?? 0;
    if (q < n) n = q;
  }
  return n;
}

function groupHasProduct(group, pid) {
  const accessories = Array.isArray(group?.accessories) ? group.accessories : [];
  return accessories.some((a) => a?.productId === pid);
}

/** Effective % for one accessory: its own override, else the group's. */
function accPercent(group, pid) {
  const accessories = Array.isArray(group?.accessories) ? group.accessories : [];
  for (const a of accessories) {
    if (a?.productId === pid) {
      const v = a?.discountPercent;
      return clampPercent(typeof v === "number" ? v : group?.discountPercent);
    }
  }
  return clampPercent(group?.discountPercent);
}

/**
 * @param {RunInput} input
 * @returns {FunctionRunResult}
 */
/**
 * Discounts on PART of a line (e.g. a combo deal for 1 of 2 units, the 1st of 4 accessories, gifts above the
 * allowance) used to name the units: { cartLine: { id, quantity: n } }. Shopify then SPLITS the line in the cart and at
 * checkout (one line discounted, one not), so the customer sees the same product twice (user 11/11). Same money,
 * no split: give the whole line the equivalent fixed amount (unit price × n × %), not shared between units.
 * @param {FunctionRunResult} result
 * @param {RunInput} input
 * @returns {FunctionRunResult}
 */
/** Exact unit rounding for an explicitly opted-in bundle; other groups retain their existing rules. */
function roundedBundleValue(group, pct, line, qty) {
  if (!group?.roundBundlePerUnit) return { percentage: { value: pct.toFixed(1) } };
  const unit = Math.round(Number(line?.cost?.amountPerQuantity?.amount || 0) * 100);
  const net = Math.round(unit * (1 - pct / 100));
  return { fixedAmount: { amount: ((unit - net) * qty / 100).toFixed(2), appliesToEachItem: false } };
}

function wholeLines(result, input) {
  const byId = new Map();
  for (const l of input?.cart?.lines ?? []) {
    byId.set(l.id, { qty: Number(l?.quantity) || 0, unit: Number(/** @type {any} */ (l)?.cost?.amountPerQuantity?.amount) || 0 });
  }
  const out = [];
  for (const d of result.discounts || []) {
    const pct = Number(/** @type {any} */ (d)?.value?.percentage?.value);
    const targets = /** @type {any[]} */ (d.targets || []);
    const partial = targets.some((t) => {
      const l = t?.cartLine && byId.get(t.cartLine.id);
      return l && t.cartLine.quantity != null && t.cartLine.quantity < l.qty;
    });
    if (!partial || !(pct > 0)) { out.push(d); continue; }
    for (const t of targets) {
      const l = t?.cartLine && byId.get(t.cartLine.id);
      const n = t?.cartLine?.quantity != null ? Math.min(t.cartLine.quantity, l ? l.qty : 0) : (l ? l.qty : 0);
      if (!l || n <= 0) continue;
      if (n >= l.qty) { out.push({ ...d, targets: [t] }); continue; }
      const amount = Math.round(l.unit * n * pct) / 100;
      if (!(amount > 0)) continue;
      out.push({ message: d.message, targets: [{ cartLine: { id: t.cartLine.id } }], value: { fixedAmount: { amount: amount.toFixed(2), appliesToEachItem: false } } });
    }
  }
  return { ...result, discounts: out };
}

/**
 * @param {RunInput} input
 * @returns {FunctionRunResult}
 */
export function run(input) {
  return wholeLines(compute(input), input);
}

export function compute(input) {
  const lines = input?.cart?.lines ?? [];
  if (lines.length === 0) return EMPTY;
  // Store-local date ("YYYY-MM-DD") for gift-campaign date windows.
  const today = /** @type {any} */ (input)?.shop?.localTime?.date || "";

  // 1. Index the cart.
  /** @type {Map<string, number>} */
  const presentQty = new Map();
  /** @type {Map<string, Set<string>>} */
  const presentByGrp = new Map(); // kit instance tag -> product ids present under it
  /** @type {Map<string, Map<string, number>>} */
  const qtyByGrp = new Map(); // kit instance tag -> (product id -> quantity)
  /** @type {Map<string, any>} */
  const mainConfigByGrp = new Map(); // tag -> backing main's config
  /** @type {Map<string, number>} */
  const mainQtyByGrp = new Map(); // tag -> backing main quantity
  /** @type {Array<{config: any, mainQty: number, variantId: string|undefined}>} */
  const mainLines = [];
  /** @type {Map<string, Array<{pid: string, vid: string, qty: number, main: boolean}>>} */
  const linesByGrp = new Map(); // kit instance tag -> its lines (variant-aware checks)

  for (const line of lines) {
    const merch = /** @type {any} */ (line?.merchandise);
    const product = merch?.product;
    const pid = product?.id;
    if (typeof pid !== "string") continue;
    const variantId = merch?.id;
    const qty = Number(line?.quantity) || 0;
    presentQty.set(pid, (presentQty.get(pid) ?? 0) + qty);

    const grp = /** @type {any} */ (line)?.cgpGrp?.value;
    if (grp) {
      let set = presentByGrp.get(grp);
      if (!set) {
        set = new Set();
        presentByGrp.set(grp, set);
      }
      set.add(pid);
      // Track quantity per (grp, product) so a bundle can be capped to the number
      // of COMPLETE kits present (a bundle is 1:1 — bumping only the main's
      // quantity must not discount the extra mains).
      let qmap = qtyByGrp.get(grp);
      if (!qmap) {
        qmap = new Map();
        qtyByGrp.set(grp, qmap);
      }
      qmap.set(pid, (qmap.get(pid) ?? 0) + qty);
      const list = linesByGrp.get(grp) ?? [];
      list.push({ pid, vid: String(variantId ?? ""), qty, main: !(/** @type {any} */ (line)?.cgpFor?.value) });
      linesByGrp.set(grp, list);
    }

    // A line only acts as a MAIN (its config drives add-on/free/bundle prices)
    // when it is NOT itself an accessory or a free gift. This matters when an
    // accessory product is ALSO a configured main elsewhere: tagged `_addon_for`
    // here, its own config must not overwrite its bundle main's config for the
    // shared `_cgp_grp`, nor make its own add-ons eligible.
    const isAccessory = !!(/** @type {any} */ (line)?.cgpFor?.value);
    const isFreeGift = !!(/** @type {any} */ (line)?.cgpFree?.value);
    const isGift = !!(/** @type {any} */ (line)?.cgpGift?.value);
    const raw = product?.addonConfig?.value;
    if (raw && !isAccessory && !isFreeGift && !isGift) {
      let config;
      try {
        config = JSON.parse(raw);
      } catch {
        continue;
      }
      mainLines.push({ config, mainQty: qty, variantId });
      if (grp) {
        mainConfigByGrp.set(grp, config);
        mainQtyByGrp.set(grp, (mainQtyByGrp.get(grp) ?? 0) + qty);
      }
    }
  }

  // A kit counts only the variants its bundle is for: the main's `mainVariantIds`
  // and each accessory's offered `variantIds`. Off-list lines don't complete the
  // kit and get no bundle price (a hand-made cart can't swap in pricier variants).
  /** @param {string} grp @param {any} group */
  const kitView = (grp, group) => {
    const present = new Set();
    /** @type {Map<string, number>} */
    const qmap = new Map();
    let mainQty = 0;
    for (const l of linesByGrp.get(grp) ?? []) {
      if (l.main) {
        if (groupAllowsVariant(group, l.vid)) mainQty += l.qty;
        continue;
      }
      if (!groupHasProduct(group, l.pid) || !accVariantOk(group, l.pid, l.vid)) continue;
      present.add(l.pid);
      qmap.set(l.pid, (qmap.get(l.pid) ?? 0) + l.qty);
    }
    return { present, qmap, mainQty };
  };

  // ---- GIFT-CAMPAIGN node: a gift, time-gated by the node, given when one of
  // the campaign's trigger products is in the cart. Allowance scales with the
  // qualifying quantity (buy 2 -> 2 free). ----
  const giftRaw = /** @type {any} */ (input)?.discountNode?.giftMeta?.value;
  if (giftRaw) {
    let camp;
    try {
      camp = JSON.parse(giftRaw);
    } catch {
      return EMPTY;
    }
    const campId = camp && camp.id;
    const giftIds = Array.isArray(camp && camp.giftProducts)
      ? camp.giftProducts
      : [];
    const perQ = Number(camp && camp.perQualifying) || 1;
    if (!campId || !giftIds.length) return EMPTY;

    // Qualifying quantity: non-gift lines whose product triggers this campaign.
    let qualifyingQty = 0;
    for (const line of lines) {
      if (/** @type {any} */ (line)?.cgpGift?.value) continue; // skip gift lines
      const trig = /** @type {any} */ (line?.merchandise)?.product?.giftTrigger
        ?.value;
      if (!trig) continue;
      let entries;
      try {
        entries = JSON.parse(trig);
      } catch {
        continue;
      }
      // Each entry is a campaign id string (legacy) or { id, ... } (current).
      const triggersCamp =
        Array.isArray(entries) &&
        entries.some(function (e) {
          return (e && typeof e === "object" ? e.id : e) === campId;
        });
      if (triggersCamp) {
        qualifyingQty += Number(line?.quantity) || 0;
      }
    }
    let allowance = qualifyingQty * perQ;
    if (allowance <= 0) return EMPTY;

    const giftSet = new Set(giftIds.map(gidTail));
    /** @type {FunctionRunResult["discounts"]} */
    const giftDiscounts = [];
    for (const line of lines) {
      if (/** @type {any} */ (line)?.cgpGift?.value !== campId) continue;
      const pid = /** @type {any} */ (line?.merchandise)?.product?.id;
      if (typeof pid !== "string" || !giftSet.has(gidTail(pid))) continue;
      const q = Math.min(Number(line?.quantity) || 0, allowance);
      if (q <= 0) continue;
      allowance -= q;
      giftDiscounts.push({
        message: "Free gift",
        targets: [{ cartLine: { id: line.id, quantity: q } }],
        value: { percentage: { value: "100.0" } },
      });
    }
    return giftDiscounts.length === 0
      ? EMPTY
      : {
          discountApplicationStrategy: /** @type {any} */ ("ALL"),
          discounts: giftDiscounts,
        };
  }

  // Is this a LIMITED node? Its metafield names the offer it runs for.
  let limitedOfferId = null;
  const offerRaw = /** @type {any} */ (input)?.discountNode?.metafield?.value;
  if (offerRaw) {
    try {
      const parsed = JSON.parse(offerRaw);
      if (parsed && typeof parsed.offerId === "string") {
        limitedOfferId = parsed.offerId;
      }
    } catch {
      // ignore: behave like the main node
    }
  }

  // ---- LIMITED node: deep, time-gated price for this one offer. ----
  if (limitedOfferId) {
    /** @type {FunctionRunResult["discounts"]} */
    const limited = [];
    for (const line of lines) {
      const lo = /** @type {any} */ (line)?.cgpLo?.value;
      if (lo !== limitedOfferId) continue;
      const grp = /** @type {any} */ (line)?.cgpGrp?.value;
      if (!grp) continue;
      const product = /** @type {any} */ (line?.merchandise)?.product;
      const pid = product?.id;
      if (typeof pid !== "string") continue;
      const lineQty = Number(line?.quantity) || 0;
      if (lineQty <= 0) continue;

      const config = mainConfigByGrp.get(grp);
      if (!config) continue; // kit main removed
      const group = findBundleByOffer(config, limitedOfferId);
      if (!group || !group.limited || !group.limited.enabled) continue;
      const kv = kitView(grp, group);
      if (!kv.mainQty || !allPresentUnder(group, kv.present)) continue;
      // A bundle is one deep discount on the WHOLE kit: the main (no `_addon_for`)
      // always qualifies; an accessory must belong to this group. (Tag-based so a
      // product that is itself a configured main can still be discounted here.)
      const isAcc = !!(/** @type {any} */ (line)?.cgpFor?.value);
      if (isAcc && (!groupHasProduct(group, pid) || !accVariantOk(group, pid, line?.merchandise?.id))) continue;
      if (!isAcc && !groupAllowsVariant(group, /** @type {any} */ (line?.merchandise)?.id)) continue;

      const deep = clampPercent(group.limited.discountPercent);
      if (deep <= 0) continue;
      // The limited node COMBINES with the main node (so add-ons still get
      // discounted while a limited bundle is in the cart). Shopify applies the
      // GREATER of two combining product discounts on the same line, so we emit
      // the FULL deep %: max(main's normal %, deep %) = deep inside the window;
      // after expiry this node is time-gated off and only the main % remains.
      const cap = kitCount(group, kv.mainQty, kv.qmap);
      const qty = Math.min(lineQty, cap);
      if (qty <= 0) continue;
      limited.push({
        message: `Bundle & Save ${deep}%`,
        targets: [{ cartLine: { id: line.id, quantity: qty } }],
        value: { percentage: { value: deep.toFixed(1) } },
      });
    }
    return limited.length === 0
      ? EMPTY
      : { discountApplicationStrategy: /** @type {any} */ ("ALL"), discounts: limited };
  }

  // ================= MAIN node from here on =================

  // 2. ADD-ON eligibility (shared main, capped). Each main line contributes its
  //    quantity to the allowance ONCE; bundle/free groups are handled separately.
  /** @type {Map<string, {percent: number, allowance: number}>} */
  const addonEligible = new Map();
  /** @type {Map<string, Set<string>|null>} */ // add-on product -> offered variant tails (null = any)
  const addonVariants = new Map();
  for (const { config, mainQty, variantId } of mainLines) {
    if (mainQty <= 0) continue;
    /** @type {Map<string, number>} */
    const lineBest = new Map();
    const groups = Array.isArray(config?.groups) ? config.groups : [];
    for (const group of groups) {
      if (offGroup(group)) continue;
      if (group?.type === "bundle" || group?.type === "free") continue;
      // Only count this main toward the cap if its variant participates in the
      // group. Otherwise a hidden-add-on variant (e.g. Kit4) would let extra
      // add-on units sneak in at the discounted price.
      if (!groupAllowsVariant(group, variantId)) continue;
      for (const accessory of group?.accessories ?? []) {
        const apid = accessory?.productId;
        if (typeof apid !== "string") continue;
        if ((presentQty.get(apid) ?? 0) <= 0) continue;
        // Per-accessory override wins; else the group discount.
        const v = accessory?.discountPercent;
        const percent = clampPercent(
          typeof v === "number" ? v : group?.discountPercent,
        );
        if (percent <= 0) continue;
        lineBest.set(apid, Math.max(lineBest.get(apid) ?? 0, percent));
        // offered variants of this add-on (null = any variant)
        const vids = Array.isArray(accessory?.variantIds) && accessory.variantIds.length ? accessory.variantIds.map(gidTail) : null;
        const prevV = addonVariants.get(apid);
        addonVariants.set(apid, prevV === null || vids === null ? null : new Set([...(prevV ?? []), ...vids]));
      }
    }
    for (const [apid, percent] of lineBest) {
      const prev = addonEligible.get(apid);
      addonEligible.set(apid, {
        percent: prev ? Math.max(prev.percent, percent) : percent,
        allowance: (prev?.allowance ?? 0) + mainQty,
      });
    }
  }

  // 2b. FREE-gift eligibility: products in a "free" group of a present main.
  //     Hard-capped to ONE free unit per gift product, regardless of main qty.
  /** @type {Map<string, number>} */
  const freeRemaining = new Map();
  /** @type {Map<string, Set<string>|null>} */ // free product -> offered variant tails (null = any)
  const freeVariants = new Map();
  for (const { config, variantId } of mainLines) {
    for (const group of Array.isArray(config?.groups) ? config.groups : []) {
      if (group?.type !== "free" || offGroup(group)) continue;
      if (!groupAllowsVariant(group, variantId)) continue; // this main variant doesn't come with it
      for (const accessory of group?.accessories ?? []) {
        const apid = accessory?.productId;
        if (typeof apid !== "string") continue;
        freeRemaining.set(apid, 1);
        const vids = Array.isArray(accessory?.variantIds) && accessory.variantIds.length ? accessory.variantIds.map(gidTail) : null;
        const prevV = freeVariants.get(apid);
        freeVariants.set(apid, prevV === null || vids === null ? null : new Set([...(prevV ?? []), ...vids]));
      }
    }
  }

  /** @type {Map<string, number>} */
  const remaining = new Map();
  for (const [apid, e] of addonEligible) remaining.set(apid, e.allowance);

  // 2c. GIFT-CAMPAIGN eligibility, handled by the MAIN node (not a separate gift
  //     node — a 3rd product-discount would be dropped when a limited-bundle node
  //     is also active). Read each trigger product's `gift_trigger` stamp.
  //     One rule for every reward mode ("pick k of N gifts, q of each, per
  //     qualifying unit"):
  //       - each gift PRODUCT may take up to (qualifying units × q) free units;
  //       - at most k DIFFERENT gift products are free (fixed = 1, choice =
  //         chooseCount, all = every gift). With more in the cart, the CHEAPEST
  //         k win, so stuffing in pricier extras gains nothing.
  //     A "qualifying" unit is a real purchase: a plain/shared/bundle MAIN.
  //     Bundle & add-on COMPONENTS (`_addon_for`) do NOT count — otherwise one
  //     bundle (with several trigger components) would inflate the gift count.
  /** @type {Map<string, number>} */ // campaign -> qualifying units
  const giftQual = new Map();
  /** @type {Map<string, {k: number, q: number, qmap: Record<string, number>}>} */
  const giftRule = new Map();
  // Campaigns shown as "included" (part of the product, not a gift).
  /** @type {Set<string>} */
  const includedCamps = new Set();
  /** @type {Map<string, Set<string>>} */
  const giftIdsByCamp = new Map();
  // Per campaign: product-id-tail -> Set of offered variant-id-tails. A product
  // absent here (or with an empty set) offers ALL its variants free.
  /** @type {Map<string, Map<string, Set<string>>>} */
  const giftVariantsByCamp = new Map();
  // ADD-ON DEALS (stamp entries with kind "deal", 2026-10-22): the reward
  // products get `pct`% off — ONE discounted unit per qualifying unit, pooled
  // across the deal's reward products. Unlike gifts, a reward line needs no
  // `_cgp_gift` property: it's recognised by product id, so a reward added from
  // its OWN product page still gets the deal when a trigger is in the cart.
  /** @type {Map<string, number>} */ // deal -> qualifying units
  const dealQual = new Map();
  /** @type {Map<string, number>} */
  const dealPctByCamp = new Map();
  /** @type {Map<string, Set<string>>} */
  const dealIdsByCamp = new Map();
  /** @type {Map<string, Map<string, Set<string>>>} */
  const dealVariantsByCamp = new Map();
  for (const line of lines) {
    if (/** @type {any} */ (line)?.cgpGift?.value) continue; // a gift isn't a trigger
    if (/** @type {any} */ (line)?.cgpFor?.value) continue; // component, not a unit
    if (/** @type {any} */ (line)?.cgpFree?.value) continue; // a free item isn't a purchase
    const raw = /** @type {any} */ (line?.merchandise)?.product?.giftTrigger
      ?.value;
    if (!raw) continue;
    let entries;
    try {
      entries = JSON.parse(raw);
    } catch {
      continue;
    }
    if (!Array.isArray(entries)) continue;
    const q = Number(line?.quantity) || 0;
    const triggerVid = /** @type {any} */ (line?.merchandise)?.id;
    const valid = entries.filter(
      (e) =>
        e &&
        e.id &&
        // Date gate: an ended (or not-yet-started) campaign grants no
        // allowance, so its gift lines stay at full price at checkout.
        campaignDateOk(e, today) &&
        // Trigger-variant gate: an off-list variant of this product doesn't
        // qualify for a campaign that restricts variants.
        !(
          Array.isArray(e.triggerVariants) &&
          e.triggerVariants.length &&
          !e.triggerVariants.map(String).includes(gidTail(triggerVid))
        ),
    );
    // Several campaigns on this product: priority / exclusive decide which
    // are given (among the campaigns live today).
    for (const e of overlapWinners(valid)) {
      const cid = e.id;
      if (e.kind === "deal") {
        dealQual.set(cid, (dealQual.get(cid) ?? 0) + q);
        if (!dealPctByCamp.has(cid)) dealPctByCamp.set(cid, Math.min(99, Math.max(0, Math.round(Number(e.pct)) || 0)));
        if (!dealIdsByCamp.has(cid))
          dealIdsByCamp.set(cid, new Set((Array.isArray(e.giftIds) ? e.giftIds : []).map(String)));
        if (!dealVariantsByCamp.has(cid)) {
          /** @type {Map<string, Set<string>>} */
          const vmap = new Map();
          const gv = e && e.giftVariants;
          if (gv && typeof gv === "object") {
            for (const k of Object.keys(gv)) {
              const arr = Array.isArray(gv[k]) ? gv[k].map(String) : [];
              if (arr.length) vmap.set(String(k), new Set(arr));
            }
          }
          dealVariantsByCamp.set(cid, vmap);
        }
        continue;
      }
      giftQual.set(cid, (giftQual.get(cid) ?? 0) + q);
      if (!giftRule.has(cid)) giftRule.set(cid, giftRuleOf(e));
      if (e.included) includedCamps.add(cid);
      if (!giftIdsByCamp.has(cid))
        giftIdsByCamp.set(
          cid,
          new Set((Array.isArray(e.giftIds) ? e.giftIds : []).map(String)),
        );
      if (!giftVariantsByCamp.has(cid)) {
        /** @type {Map<string, Set<string>>} */
        const vmap = new Map();
        const gv = e && e.giftVariants;
        if (gv && typeof gv === "object") {
          for (const k of Object.keys(gv)) {
            const arr = Array.isArray(gv[k]) ? gv[k].map(String) : [];
            if (arr.length) vmap.set(String(k), new Set(arr));
          }
        }
        giftVariantsByCamp.set(cid, vmap);
      }
    }
  }

  /** @type {Map<string, number>} */ // cart line id -> free quantity
  const giftFreeQty = new Map();
  {
    // campaign -> gift product tail -> { cost, lines[] }
    /** @type {Map<string, Map<string, {cost: number, lines: Array<{id: string, qty: number}>}>>} */
    const byCamp = new Map();
    for (const line of lines) {
      const cid = /** @type {any} */ (line)?.cgpGift?.value;
      if (!cid || !giftQual.get(cid)) continue;
      const pid = /** @type {any} */ (line?.merchandise)?.product?.id;
      const tail = gidTail(pid);
      const set = giftIdsByCamp.get(cid);
      if (set && set.size > 0 && !set.has(tail)) continue; // not a valid gift
      // Variant enforcement: if this gift product restricts variants, the line's
      // variant must be one of them — otherwise it isn't a free gift.
      const vmap = giftVariantsByCamp.get(cid);
      if (vmap && vmap.size > 0) {
        const allowed = vmap.get(tail);
        if (allowed && allowed.size > 0) {
          const vid = /** @type {any} */ (line?.merchandise)?.id;
          if (!vid || !allowed.has(gidTail(vid))) continue; // off-list variant
        }
      }
      const cost =
        Number(/** @type {any} */ (line)?.cost?.amountPerQuantity?.amount) || 0;
      const prods = byCamp.get(cid) ?? new Map();
      const cur = prods.get(tail) ?? { cost, lines: [] };
      cur.cost = Math.min(cur.cost, cost);
      cur.lines.push({ id: line.id, qty: Number(line?.quantity) || 0 });
      prods.set(tail, cur);
      byCamp.set(cid, prods);
    }
    for (const [cid, prods] of byCamp) {
      const rule = giftRule.get(cid) ?? { k: 1, q: 1, qmap: {} };
      const qual = giftQual.get(cid) ?? 0;
      // Cheapest gift products first; only the first k are free, each up to
      // (qualifying units × that gift's own quantity).
      const ranked = [...prods.entries()]
        .map(([tail, p]) => ({ tail, ...p }))
        .sort((a, b) => a.cost - b.cost);
      for (const p of ranked.slice(0, rule.k)) {
        let left = qual * (rule.qmap[p.tail] || rule.q);
        for (const l of p.lines) {
          if (left <= 0) break;
          const take = Math.min(left, l.qty);
          giftFreeQty.set(l.id, (giftFreeQty.get(l.id) ?? 0) + take);
          left -= take;
        }
      }
    }
  }

  // 2d. ADD-ON DEAL allocation. Candidates = any line of a deal's reward product
  //     (plain, or added by the storefront deal picker), except free gifts of a
  //     gift campaign and bundle / add-on parts (those keep their own pricing).
  //     The MOST EXPENSIVE reward units get the deal first; a line takes one
  //     deal only (the best %).
  /** @type {Map<string, {qty: number, pct: number}>} */ // cart line id -> units + %
  const dealQty = new Map();
  {
    const camps = [...dealQual.keys()].sort(
      (a, b) => (dealPctByCamp.get(b) ?? 0) - (dealPctByCamp.get(a) ?? 0),
    );
    for (const cid of camps) {
      const pct = dealPctByCamp.get(cid) ?? 0;
      let left = dealQual.get(cid) ?? 0;
      if (pct <= 0 || left <= 0) continue;
      const ids = dealIdsByCamp.get(cid);
      const vmap = dealVariantsByCamp.get(cid);
      const cands = [];
      for (const line of lines) {
        const gc = /** @type {any} */ (line)?.cgpGift?.value;
        if (gc && !dealQual.has(gc)) continue; // a free gift of a gift campaign
        if (
          /** @type {any} */ (line)?.cgpFor?.value ||
          /** @type {any} */ (line)?.cgpFree?.value
        )
          continue;
        let candidateQty = Number(line?.quantity) || 0;
        const grp = /** @type {any} */ (line)?.cgpGrp?.value;
        if (grp) {
          const group = findBundleById(mainConfigByGrp.get(grp), /** @type {any} */ (line)?.cgpBid?.value);
          // Explicit opt-in for full-price curated sets. Existing discounted
          // bundles and all accessory/free lines retain their previous rules.
          if (!group?.allowMainComboDeal || group.limited?.enabled || (!group.roundBundlePerUnit && clampPercent(group.discountPercent) !== 0) || !groupAllowsVariant(group, /** @type {any} */ (line)?.merchandise?.id)) continue;
          if (!group.roundBundlePerUnit && (group.accessories || []).some(a => accPercent(group, a.productId) !== 0)) continue;
          const view = kitView(grp, group);
          if (!allPresentUnder(group, view.present)) continue;
          candidateQty = Math.min(candidateQty, kitCount(group, view.mainQty, view.qmap));
        }
        if (dealQty.has(line.id)) continue; // already took a (better) deal
        const tail = gidTail(/** @type {any} */ (line?.merchandise)?.product?.id);
        if (!ids || !ids.has(tail)) continue;
        if (vmap && vmap.size > 0) {
          const allowed = vmap.get(tail);
          if (allowed && allowed.size > 0) {
            const vid = /** @type {any} */ (line?.merchandise)?.id;
            if (!vid || !allowed.has(gidTail(vid))) continue; // off-list variant
          }
        }
        cands.push({
          id: line.id,
          qty: candidateQty,
          cost: Number(/** @type {any} */ (line)?.cost?.amountPerQuantity?.amount) || 0,
        });
      }
      cands.sort((a, b) => b.cost - a.cost);
      for (const c of cands) {
        if (left <= 0) break;
        const take = Math.min(left, c.qty);
        if (take <= 0) continue;
        dealQty.set(c.id, { qty: take, pct });
        left -= take;
      }
    }
  }

  // 3. Apply.
  /** @type {FunctionRunResult["discounts"]} */
  const discounts = [];
  const bundleGiftRemaining = new Map();

  for (const line of lines) {
    const product = /** @type {any} */ (line?.merchandise)?.product;
    const pid = product?.id;
    if (typeof pid !== "string") continue;

    const lineQty = Number(line?.quantity) || 0;
    if (lineQty <= 0) continue;

    const grp = /** @type {any} */ (line)?.cgpGrp?.value;
    const lo = /** @type {any} */ (line)?.cgpLo?.value;
    const addonFor = /** @type {any} */ (line)?.cgpFor?.value;
    const free = /** @type {any} */ (line)?.cgpFree?.value;
    const bid = /** @type {any} */ (line)?.cgpBid?.value;

    // ADD-ON DEAL reward line: units + % pre-computed in 2d.
    const deal = dealQty.get(line.id);
    if (deal && deal.qty > 0) {
      // Short plain ASCII (checkout upper-cases discount labels). Reward already
      // on sale (compare-at above its price) → the deal comes on top: "extra".
      const unit = Number(line?.cost?.amountPerQuantity?.amount) || 0;
      const was = Number(/** @type {any} */ (line)?.cost?.compareAtAmountPerQuantity?.amount) || 0;
      const group = grp && bid ? findBundleById(mainConfigByGrp.get(grp), bid) : null;
      if (group?.roundBundlePerUnit) {
        // Keep the existing one-lens/one-main allowance. The extra lens offer
        // applies to the already discounted main; controllers keep kit pricing.
        const view = kitView(grp, group), complete = Math.min(lineQty, kitCount(group, view.mainQty, view.qmap));
        const cents = Math.round(unit * 100), net = Math.round(cents * (1 - clampPercent(group.discountPercent) / 100));
        const extra = net - Math.round(net * (1 - deal.pct / 100));
        const amount = (cents - net) * complete + extra * Math.min(deal.qty, complete);
        if (amount > 0) discounts.push({message: `Bundle + lens deal: extra ${deal.pct}% on main`, targets: [{cartLine: {id: line.id}}], value: {fixedAmount: {amount: (amount / 100).toFixed(2), appliesToEachItem: false}}});
        continue;
      }
      discounts.push({
        message: was > unit ? `Combo deal: extra ${deal.pct}%` : `Combo deal ${deal.pct}%`,
        targets: [{ cartLine: { id: line.id, quantity: deal.qty } }],
        value: { percentage: { value: deal.pct.toFixed(1) } },
      });
      continue;
    }

    // CAMPAIGN GIFT line: free quantity was pre-computed round-robin above.
    const giftCamp = /** @type {any} */ (line)?.cgpGift?.value;
    if (giftCamp) {
      const fq = giftFreeQty.get(line.id) ?? 0;
      if (fq > 0) {
        // Short and plain ASCII: checkout upper-cases discount labels, so
        // anything longer wraps onto two lines, and emoji can print as garbage.
        // Which main a gift came with is on the line itself as the visible
        // "Free gift" property ("with <product> – <variant>").
        discounts.push({
          message: includedCamps.has(giftCamp) ? "Included" : "Free gift",
          targets: [{ cartLine: { id: line.id, quantity: fq } }],
          value: { percentage: { value: "100.0" } },
        });
      }
      continue; // gift lines are handled here only
    }

    // A MAIN line is normally never discounted. A main is any line NOT tagged as
    // an accessory (`_addon_for`) or a free gift (`_cgp_free`) — the shared
    // add-on main, a bundle's own main, or a plain product. We key off the tags
    // (not the metafield) so a product that is itself a configured main can
    // still be discounted when it appears as someone else's accessory.
    if (!addonFor && !free) {
      // EXCEPTION: a bundle's OWN main. A bundle is one discount on the whole
      // kit, so the main gets the same `discountPercent` as the accessories,
      // gated on the full kit being present (all-or-nothing).
      if (grp && bid) {
        const config = mainConfigByGrp.get(grp);
        const group = findBundleById(config, bid);
        const kv = group ? kitView(grp, group) : null;
        if (group && kv && groupAllowsVariant(group, /** @type {any} */ (line?.merchandise)?.id) && allPresentUnder(group, kv.present)) {
          // "end"-mode limited bundle: full price outside the window (the deep
          // price is the time-gated limited node's job); the main node gives 0.
          const endMode =
            group.limited && group.limited.enabled && group.limited.mode === "end";
          const pct = endMode ? 0 : clampPercent(group.discountPercent);
          // Only complete kits get the bundle price — extra mains stay full price.
          const cap = kitCount(group, kv.mainQty, kv.qmap);
          const qty = Math.min(lineQty, cap);
          if (pct > 0 && qty > 0) {
            discounts.push({
              message: `Bundle & Save ${pct}%`,
              targets: [{ cartLine: { id: line.id, quantity: qty } }],
              value: roundedBundleValue(group, pct, line, qty),
            });
          }
        }
      }
      continue;
    }

    // A bundle gift is free only for a complete, correctly configured PAID kit.
    // Gift lines never complete that kit, and duplicate gift lines share one cap.
    if (grp && bid && free) {
      const group = findBundleById(mainConfigByGrp.get(grp), bid);
      const gift = group && !offGroup(group) && (group.gifts || []).find(g =>
        g.productId === pid && (!g.variantIds?.length || g.variantIds.map(gidTail).includes(gidTail(line?.merchandise?.id))));
      if (!gift) continue;
      const kv = kitView(grp, group);
      const cap = allPresentUnder(group, kv.present) ? kitCount(group, kv.mainQty, kv.qmap) : 0;
      const key = grp + "|" + bid + "|" + pid;
      const left = bundleGiftRemaining.has(key) ? bundleGiftRemaining.get(key) : cap;
      const qty = Math.min(lineQty, left);
      bundleGiftRemaining.set(key, left - qty);
      if (qty > 0) discounts.push({message:"Free gift",targets:[{cartLine:{id:line.id,quantity:qty}}],value:{percentage:{value:"100.0"}}});
      continue;
    }

    if (grp) {
      // BUNDLE accessory (normal bundle, or a limited bundle's NORMAL/revert
      // price). Needs its bundle main present (same tag) and the whole bundle
      // group present under that tag.
      const config = mainConfigByGrp.get(grp);
      if (!config) continue; // bundle main removed -> back to full price
      const present = presentByGrp.get(grp);

      let best = 0;
      let bestGroup = null;
      const chosenGroup = bid ? findBundleById(config, bid) : null;
      if (chosenGroup?.roundBundlePerUnit) {
        // An opted-in exact-price kit uses its chosen group, never a cheaper
        // overlapping sibling that happens to share the same controller.
        const view = kitView(grp, chosenGroup);
        if (!offGroup(chosenGroup) && groupHasProduct(chosenGroup, pid) && accVariantOk(chosenGroup, pid, /** @type {any} */ (line?.merchandise)?.id) && view.mainQty > 0 && allPresentUnder(chosenGroup, view.present)) {
          best = clampPercent(chosenGroup.discountPercent);bestGroup = chosenGroup;
        }
      } else if (lo) {
        // Limited bundle line: the main node only ever applies the NORMAL price
        // (per-accessory override, else group), and nothing at all when the
        // offer ends ("end" mode). The deep price is the limited node's job.
        const group = findBundleByOffer(config, lo);
        if (
          group &&
          groupHasProduct(group, pid) &&
          accVariantOk(group, pid, /** @type {any} */ (line?.merchandise)?.id) &&
          kitView(grp, group).mainQty > 0 &&
          allPresentUnder(group, kitView(grp, group).present)
        ) {
          const endMode = group.limited && group.limited.mode === "end";
          // A bundle is ONE discount on the whole kit: the group %, not any
          // per-accessory override (those are an add-on-only concept).
          best = endMode ? 0 : clampPercent(group.discountPercent);
          bestGroup = group;
        }
      } else {
        // Plain bundle line: best matching bundle group by membership, using the
        // single group discount (one price for the whole kit).
        for (const group of config?.groups ?? []) {
          if (group?.type !== "bundle" || offGroup(group)) continue;
          if (!groupHasProduct(group, pid)) continue;
          if (!accVariantOk(group, pid, /** @type {any} */ (line?.merchandise)?.id)) continue;
          const kv = kitView(grp, group);
          if (!kv.mainQty || !allPresentUnder(group, kv.present)) continue;
          const percent = clampPercent(group.discountPercent);
          if (percent > best) {
            best = percent;
            bestGroup = group;
          }
        }
      }

      if (best <= 0) continue;
      // Cap to complete kits so extra mains don't inflate the discounted count.
      const bkv = kitView(grp, bestGroup);
      const cap = kitCount(bestGroup, bkv.mainQty, bkv.qmap);
      const qty = Math.min(lineQty, cap);
      if (qty <= 0) continue;
      discounts.push({
        message: `Bundle & Save ${best}%`,
        targets: [{ cartLine: { id: line.id, quantity: qty } }],
        value: roundedBundleValue(bestGroup, best, line, qty),
      });
    } else if (/** @type {any} */ (line)?.cgpFree?.value) {
      // FREE gift: 100% off, ONE unit max per gift product, only if it's a
      // configured free accessory of a main that's in the cart.
      const rem = freeRemaining.get(pid) ?? 0;
      if (rem <= 0) continue; // not eligible, or the free unit is used up
      const fv = freeVariants.get(pid);
      if (fv && !fv.has(gidTail(/** @type {any} */ (line?.merchandise)?.id))) continue; // variant not offered
      freeRemaining.set(pid, rem - 1);
      discounts.push({
        message: "Free gift",
        targets: [{ cartLine: { id: line.id, quantity: 1 } }],
        value: { percentage: { value: "100.0" } },
      });
    } else {
      // ADD-ON accessory: only lines added via the add-on flow (`_addon_for`).
      // A plain line — e.g. a bundle item that reverted after its kit broke —
      // stays full price even if its product is also configured as an add-on.
      if (!(/** @type {any} */ (line)?.cgpFor?.value)) continue;
      const e = addonEligible.get(pid);
      if (!e) continue;
      const av = addonVariants.get(pid);
      if (av && !av.has(gidTail(/** @type {any} */ (line?.merchandise)?.id))) continue; // variant not offered
      const rem = remaining.get(pid) ?? 0;
      if (rem <= 0) continue;
      const qty = Math.min(lineQty, rem);
      if (qty <= 0) continue;
      remaining.set(pid, rem - qty);
      const capped = clampPercent(e.percent);
      discounts.push({
        message: `Add-on & Save ${capped}%`,
        targets: [{ cartLine: { id: line.id, quantity: qty } }],
        value: { percentage: { value: capped.toFixed(1) } },
      });
    }
  }

  if (discounts.length === 0) return EMPTY;

  return {
    discountApplicationStrategy: /** @type {any} */ ("ALL"),
    discounts,
  };
}
