/* Canonical shared-bundle purchase planning. No DOM, network, or client discount authority. */
(function (root) {
  "use strict";
  const tail = (id) =>
    String(id || "")
      .split("/")
      .pop();
  const count = (value) => Math.max(1, Math.floor(Number(value)) || 1);
  const allowed = (product, ids) =>
    (product?.variants || []).filter(
      (v) => !ids?.length || ids.map(tail).includes(String(v.id)),
    );
  function choose(product, ids, selected) {
    const variants = allowed(product, ids);
    if (selected && !variants.some((v) => String(v.id) === String(selected)))
      throw Error(
        "A selected variant is no longer offered. Please choose again.",
      );
    return (
      variants.find((v) => String(v.id) === String(selected)) ||
      variants.find((v) => v.available) ||
      variants[0]
    );
  }
  function activeCampaigns(source, variantId, now = Date.now()) {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(now));
    const rows = (source.gifts || []).filter(
      (c) =>
        c.kind !== "deal" &&
        (!c.triggerVariants?.length ||
          c.triggerVariants.map(tail).includes(tail(variantId))) &&
        (!c.startsAt || Date.parse(c.startsAt) <= now) &&
        (!c.endsAt || Date.parse(c.endsAt) > now) &&
        (!c.startDate || c.startDate <= today) &&
        (!c.endDate || c.endDate >= today),
    );
    rows.sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));
    return rows[0]?.exclusive ? [rows[0]] : rows.filter((c) => !c.exclusive);
  }
  function sharedGroup(source, groupId, targetId) {
    const group = source.config?.groups?.find((g) => g.id === groupId);
    if (
      !group ||
      group.type !== "bundle" ||
      group.hidden ||
      group.archived ||
      !group.display?.enabled ||
      !group.display.products?.some((p) => tail(p.id) === tail(targetId))
    )
      throw Error("This bundle is no longer offered on this product page.");
    return group;
  }
  function quote(
    source,
    products,
    groupId,
    targetId,
    state = {},
    now = Date.now(),
  ) {
    const group = sharedGroup(source, groupId, targetId),
      main = products[source.handle],
      selections = state.variants || {},
      units = count(state.quantity);
    const v = choose(main, group.mainVariantIds, selections.main);
    if (!v) throw Error("The main product is unavailable.");
    const parts = (group.accessories || []).map((ref) => {
      const p = products[ref.handle],
        v = choose(p, ref.variantIds, selections["paid:" + ref.productId]);
      if (!v) throw Error("A paid component is unavailable.");
      return {
        key: "paid:" + ref.productId,
        p,
        v,
        ref,
        offered: allowed(p, ref.variantIds),
      };
    });
    const giftGroups = [];
    for (const c of activeCampaigns(source, v.id, now)) {
      const refs = (c.gifts || c.giftHandles || []).map((handle, i) => {
        const productId = String(c.giftIds?.[i] || ""),
          quantity = count(
            c.giftQty?.[productId] ||
              c.qtyPerGift ||
              (c.rewardMode === "all" ? 1 : c.perQualifying) ||
              1,
          );
        return {
          handle,
          productId,
          quantity,
          included: !!c.included,
          variantIds: c.giftVariants?.[productId] || [],
          campaign: c,
          key: "campaign:" + c.id + ":" + productId,
        };
      });
      giftGroups.push({
        id: "campaign:" + c.id,
        mode: c.included ? "all" : c.rewardMode || "fixed",
        chooseCount: count(c.chooseCount),
        included: !!c.included,
        hideWhenSoldOut: !!c.hideWhenSoldOut,
        refs,
      });
    }
    if (group.gifts?.length)
      giftGroups.push({
        id: "bundle:" + group.id,
        mode: "all",
        chooseCount: 1,
        refs: group.gifts.map((ref) => ({
          ...ref,
          quantity: 1,
          key: "bundle:" + group.id + ":" + ref.productId,
        })),
      });
    // Legacy auto-free groups use their original _cgp_free attribution.
    for (const g of source.config?.groups || [])
      if (
        g.type === "free" &&
        !g.hidden &&
        !g.archived &&
        (!g.mainVariantIds?.length ||
          g.mainVariantIds.map(tail).includes(String(v.id)))
      )
        giftGroups.push({
          id: "legacy:" + g.id,
          mode: "all",
          chooseCount: 1,
          refs: g.accessories.map((ref) => ({
            ...ref,
            quantity: 1,
            legacy: true,
            key: "legacy:" + g.id + ":" + ref.productId,
          })),
        });
    const choices = state.choices || {},
      gifts = [];
    let complete = true;
    for (const gg of giftGroups) {
      gg.rows = gg.refs
        .map((ref) => {
          const p = products[ref.handle],
            v = choose(p, ref.variantIds, selections[ref.key]);
          return {
            key: ref.key,
            p,
            v,
            ref,
            offered: allowed(p, ref.variantIds),
          };
        })
        .filter(
          (row) =>
            !(
              gg.hideWhenSoldOut &&
              !row.ref.included &&
              !row.offered.some((v) => v.available)
            ),
        );
      const permitted = new Set(gg.rows.map((r) => r.key));
      const picked =
        gg.mode === "all"
          ? gg.rows.map((r) => r.key)
          : (
              choices[gg.id] ||
              gg.rows
                .slice(0, gg.mode === "choice" ? gg.chooseCount : 1)
                .map((r) => r.key)
            ).filter((key) => permitted.has(key));
      gg.selected = [...new Set(picked)];
      if (
        !state.decline &&
        gg.mode !== "all" &&
        gg.selected.length !==
          Math.min(gg.mode === "choice" ? gg.chooseCount : 1, gg.rows.length)
      )
        complete = false;
      for (const row of gg.rows)
        if (
          (row.ref.included || gg.selected.includes(row.key)) &&
          (!state.decline || row.ref.included)
        )
          gifts.push(row);
    }
    const limited = group.limited,
      live =
        limited?.enabled &&
        (!limited.startsAt || Date.parse(limited.startsAt) <= now) &&
        (!limited.endsAt || Date.parse(limited.endsAt) > now);
    if (
      limited?.enabled &&
      limited.mode === "end" &&
      limited.endsAt &&
      Date.parse(limited.endsAt) <= now
    )
      throw Error("This bundle offer has ended.");
    let percent = Math.max(
      0,
      Math.min(
        100,
        Number(live ? limited.discountPercent : group.discountPercent) || 0,
      ),
    );
    if (!group.roundBundlePerUnit) percent = Number(percent.toFixed(1));
    const paid = [{ p: main, v }, ...parts];
    const price = paid.reduce(
      (sum, line) =>
        sum +
        (group.roundBundlePerUnit
          ? Math.round(line.v.price * (1 - percent / 100)) * units
          : Math.round(line.v.price * units * (1 - percent / 100))),
      0,
    );
    return {
      source,
      group,
      main,
      v,
      parts,
      giftGroups,
      gifts,
      units,
      decline: !!state.decline,
      price,
      percent,
      complete,
      available:
        complete &&
        !!v.available &&
        parts.every((p) => p.v.available) &&
        gifts.every((g) => g.v?.available),
      mainVariants: allowed(main, group.mainVariantIds),
    };
  }
  function plan(q, instance) {
    if (!q.available)
      throw Error(
        "A selected component or gift is unavailable. Nothing has been added.",
      );
    const { group, source, v, units, parts, gifts } = q,
      tag =
        instance ||
        "b" + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const props = {
      _cgp_grp: tag,
      _cgp_bid: group.id,
      _cgp_kit: group.title + " · " + group.code,
    };
    if (group.limited?.enabled && group.offerId) props._cgp_lo = group.offerId;
    const mainProps = { ...props };
    if (
      q.decline &&
      q.giftGroups.some((g) => g.rows.some((r) => !r.ref.included))
    )
      mainProps["_KitBundle gift selection"] =
        "Customer selected No thanks for optional free gifts.";
    const items = [
      { id: v.id, quantity: units, properties: mainProps },
      ...parts.map((p) => ({
        id: p.v.id,
        quantity: units,
        properties: { ...props, _addon_for: source.handle },
      })),
    ];
    const requires = [v.id, ...parts.map((p) => p.v.id)].join(",");
    for (const row of [...gifts].sort(
      (a, b) => Number(!!b.ref.included) - Number(!!a.ref.included),
    )) {
      const { ref } = row;
      let properties;
      if (ref.campaign)
        properties = {
          _cgp_gift: ref.campaign.id,
          _cgp_main: String(v.id),
          _cgp_per: String(ref.quantity),
        };
      else if (ref.legacy)
        properties = { _cgp_free: "1", _addon_for: source.handle };
      else
        properties = {
          ...props,
          _addon_for: source.handle,
          _cgp_free: "1",
          _cgp_bundle_gift: "1",
          _cgp_main: String(v.id),
          _cgp_requires: requires,
        };
      if (ref.included) {
        properties._cgp_inc = "1";
        properties._cgp_per = String(ref.quantity);
        properties["Included with"] = group.title;
      } else properties["Free gift"] = "with " + group.title;
      if (ref.campaign?.endsLabel)
        properties["Free until"] = ref.campaign.endsLabel;
      items.push({
        id: row.v.id,
        quantity: count(ref.quantity) * units,
        properties,
      });
    }
    return items;
  }
  function selection(q, targetId) {
    return {
      selectionVersion: 2,
      source: "kitbundle-shared",
      ownerProductId: String(q.source.id),
      productId: tail(targetId),
      mainVariantId: String(q.v.id),
      quantity: q.units,
      plainMainQuantity: 0,
      paid: [
        {
          variantId: String(q.v.id),
          handle: q.source.handle,
          title:
            q.main.title +
            (q.v.title && q.v.title !== "Default Title"
              ? " — " + q.v.title
              : ""),
          image: q.v.featured_image?.src || q.main.featured_image,
          quantity: q.units,
        },
        ...q.parts.map((p) => ({
          variantId: String(p.v.id),
          handle: p.p.handle,
          title:
            p.p.title +
            (p.v.title && p.v.title !== "Default Title"
              ? " — " + p.v.title
              : ""),
          image: p.v.featured_image?.src || p.p.featured_image,
          quantity: q.units,
        })),
      ],
      gifts: q.gifts
        .filter((g) => g.v)
        .map((g) => ({
          variantId: String(g.v.id),
          handle: g.p.handle,
          title:
            g.p.title +
            (g.v.title && g.v.title !== "Default Title"
              ? " — " + g.v.title
              : ""),
          image: g.v.featured_image?.src || g.p.featured_image,
          quantity: count(g.ref.quantity) * q.units,
          included: !!g.ref.included,
        })),
      bundleIds: [q.group.id],
      bundleGroups: [
        { id: q.group.id, quantity: q.units, mainVariantId: String(q.v.id) },
      ],
    };
  }
  const api = { sharedGroup, activeCampaigns, quote, plan, selection };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KitBundleSharedCore = api;
})(typeof window === "object" ? window : globalThis);
