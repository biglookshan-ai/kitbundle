(function () {
  "use strict";
  if (window.KitBundleSharedUI) return;
  const core = window.KitBundleSharedCore,
    base = window.Shopify?.routes?.root || "/";
  let active = null,
    lastNative = null;
  const hidden = new Map();
  const node = (tag, text) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    return n;
  };
  const money = (value) =>
    new Intl.NumberFormat(document.documentElement.lang || "en-GB", {
      style: "currency",
      currency: window.Shopify?.currency?.active || "GBP",
    }).format(value / 100);
  function mask() {
    if (!active) return;
    for (const n of document.querySelectorAll(
      'form[action*="/cart/add"], [data-cgp-addon], [data-lak-panel], .shopify-payment-button',
    )) {
      if (n.contains(active.card) || active.card.contains(n)) continue;
      if (!hidden.has(n))
        hidden.set(n, [
          n.style.getPropertyValue("display"),
          n.style.getPropertyPriority("display"),
        ]);
      if (n.style.getPropertyValue("display") !== "none")
        n.style.setProperty("display", "none", "important");
    }
  }
  function restore() {
    for (const [n, [value, priority]] of hidden) {
      if (value) n.style.setProperty("display", value, priority);
      else n.style.removeProperty("display");
    }
    hidden.clear();
  }
  function emit(state) {
    const detail = core.selection(state.q, state.target);
    document.dispatchEvent(
      new CustomEvent("cgp:purchase-selection", { detail }),
    );
    const root = document.querySelector("[data-cgp-addon]");
    if (root) root.__cgpPurchaseSelection = detail;
  }
  function clear(state) {
    if (active !== state) return;
    active = null;
    restore();
    state.render();
    if (lastNative)
      document.dispatchEvent(
        new CustomEvent("cgp:purchase-selection", { detail: lastNative }),
      );
    else
      document.dispatchEvent(
        new CustomEvent("cgp:purchase-selection", {
          detail: {
            quantity: 1,
            mainVariantId: document.querySelector(
              'form[action*="/cart/add"] [name="id"]',
            )?.value,
            gifts: [],
            bundleGroups: [],
          },
        }),
      );
  }
  document.addEventListener(
    "cgp:purchase-selection",
    (event) => {
      if (event.detail?.source === "kitbundle-shared") return;
      lastNative = event.detail;
      if (active) {
        event.stopImmediatePropagation();
        const root = document.querySelector("[data-cgp-addon]");
        if (root)
          root.__cgpPurchaseSelection = core.selection(active.q, active.target);
      }
    },
    true,
  );
  const observer = new MutationObserver(() => mask());
  if (document.body)
    observer.observe(document.body, { childList: true, subtree: true });
  else
    document.addEventListener("DOMContentLoaded", () =>
      observer.observe(document.body, { childList: true, subtree: true }),
    );
  async function load(source, ref, target, product, fresh = false) {
    if (fresh) {
      const response = await fetch(
        base + "products/" + ref.ownerHandle + "?view=kitbundle-data",
        { cache: "no-store" },
      );
      if (!response.ok) throw Error("Bundle settings could not be refreshed.");
      source = await response.json();
    }
    if (String(source.id) !== String(ref.ownerProductId).split("/").pop())
      throw Error("Bundle settings do not match the selected kit.");
    const group = core.sharedGroup(source, ref.groupId, target);
    const handles = [
      source.handle,
      ...(group.accessories || []).map((r) => r.handle),
      ...(group.gifts || []).map((r) => r.handle),
      ...(source.gifts || [])
        .filter((c) => c.kind !== "deal")
        .flatMap((c) => c.gifts || c.giftHandles || []),
      ...(source.config?.groups || [])
        .filter((g) => g.type === "free" && !g.hidden && !g.archived)
        .flatMap((g) => g.accessories.map((r) => r.handle)),
    ];
    const products = Object.fromEntries(
      await Promise.all(
        [...new Set(handles)].map(async (handle) => [
          handle,
          await product(handle, fresh),
        ]),
      ),
    );
    return { source, products, group };
  }
  async function add(items, trigger) {
    const drawer = document.querySelector("cart-drawer"),
      sections = drawer?.getSectionsToRender?.().map((s) => s.id) || [
        "cart-drawer",
        "cart-icon-bubble",
      ];
    let response, body;
    try {
      response = await fetch(base + "cart/add.js", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          items,
          sections,
          sections_url: location.pathname,
        }),
      });
      body = await response.json();
    } catch {
      const error = Error(
        "We could not confirm the cart response. Open your cart before trying again.",
      );
      error.uncertain = true;
      throw error;
    }
    if (!response.ok) {
      const error = Error(
        body.description || body.message || "The bundle could not be added.",
      );
      error.uncertain = response.status >= 500;
      throw error;
    }
    try {
      let html = body.sections;
      if (!sections.every((id) => typeof html?.[id] === "string")) {
        const r = await fetch(
          base + "?sections=" + encodeURIComponent(sections.join(",")),
        );
        if (!r.ok) throw Error();
        html = await r.json();
      }
      if (!sections.every((id) => typeof html?.[id] === "string"))
        throw Error();
      drawer?.setActiveElement?.(trigger);
      drawer?.classList.remove("is-empty");
      drawer?.querySelector(".drawer__inner")?.classList.remove("is-empty");
      if (drawer?.renderContents)
        drawer.renderContents({
          ...body,
          id: body.items?.[0]?.id,
          sections: html,
        });
      else
        for (const [id, selector] of [
          ["cart-drawer", "#CartDrawer"],
          ["cart-icon-bubble", "#cart-icon-bubble"],
        ]) {
          const host = document.querySelector(selector),
            next = new DOMParser()
              .parseFromString(html[id], "text/html")
              .querySelector(selector);
          if (host && next) host.innerHTML = next.innerHTML;
        }
      drawer?.open?.(trigger);
    } catch {
      body.cartRefreshError = true;
    }
    if (typeof publish === "function" && typeof PUB_SUB_EVENTS !== "undefined")
      publish(PUB_SUB_EVENTS.cartUpdate, { source: "kitbundle-shared" });
    document.dispatchEvent(new CustomEvent("cart:refresh", { bubbles: true }));
    return body;
  }
  async function mount({ host, source, ref, target, product, image }) {
    const card = node("article");
    card.className = "kb-shared-card";
    card.dataset.sharedGroup = ref.groupId;
    host.appendChild(card);
    const state = {
      card,
      ref,
      target,
      product,
      busy: false,
      added: false,
      uncertain: false,
      message: "",
      values: { quantity: 1, variants: {}, choices: {} },
      ...(await load(source, ref, target, product)),
    };
    function change(fn) {
      fn();
      state.added = false;
      state.message = "";
      render();
    }
    function selectVariants(label, offered, key, chosen, container) {
      if (offered.length < 2) {
        const title = offered[0]?.title;
        if (title === "Default Title") {
          if (label !== "Variant") container.appendChild(node("p", label));
        } else
          container.appendChild(
            node("p", label + ": " + (title || "Unavailable")),
          );
        return;
      }
      const field = node("label", label + " "),
        select = node("select");
      select.dataset.field = key;
      for (const v of offered) {
        const option = node(
          "option",
          v.title + (v.available ? "" : " — Sold out"),
        );
        option.value = String(v.id);
        option.selected = String(v.id) === String(chosen?.id);
        select.appendChild(option);
      }
      select.disabled = state.busy;
      select.addEventListener("change", () =>
        change(() => {
          state.values.variants[key] = select.value;
        }),
      );
      field.appendChild(select);
      container.appendChild(field);
    }
    function render() {
      const field = document.activeElement?.dataset.field;
      let q;
      try {
        q = core.quote(
          state.source,
          state.products,
          state.ref.groupId,
          state.target,
          state.values,
        );
        state.q = q;
      } catch (error) {
        if (active === state) {
          active = null;
          restore();
          if (lastNative)
            document.dispatchEvent(
              new CustomEvent("cgp:purchase-selection", { detail: lastNative }),
            );
        }
        card.replaceChildren(node("p", error.message));
        return;
      }
      const content = node("div");
      const heading = node("h3", q.group.title),
        pic = image(q.group.coverImage, q.group.title);
      if (pic) content.appendChild(pic);
      content.appendChild(heading);
      content.appendChild(node("strong", money(q.price)));
      const selected = active === state;
      card.classList.toggle("is-selected", selected);
      if (!selected) {
        const button = node("button", "Select this bundle");
        button.type = "button";
        button.addEventListener("click", () => {
          const previous = active;
          if (!previous)
            lastNative =
              document.querySelector("[data-cgp-addon]")
                ?.__cgpPurchaseSelection || lastNative;
          active = state;
          previous?.render();
          render();
          mask();
        });
        content.appendChild(button);
      } else {
        const details = node("div");
        details.className = "kb-shared-details";
        selectVariants(q.main.title, q.mainVariants, "main", q.v, details);
        for (const part of q.parts)
          selectVariants(part.p.title, part.offered, part.key, part.v, details);
        const qtyLabel = node("label", "Quantity "),
          qty = node("input");
        qty.type = "number";
        qty.min = "1";
        qty.max = "999";
        qty.value = state.values.quantity;
        qty.dataset.field = "quantity";
        qty.disabled = state.busy;
        qty.setAttribute("aria-label", "Bundle quantity");
        qty.addEventListener("change", () =>
          change(() => {
            state.values.quantity = Math.min(
              999,
              Math.max(1, Math.floor(Number(qty.value)) || 1),
            );
          }),
        );
        qtyLabel.appendChild(qty);
        details.appendChild(qtyLabel);
        for (const gg of q.giftGroups) {
          const box = node("section");
          box.appendChild(
            node(
              "h4",
              gg.included
                ? "Included parts"
                : gg.mode === "all"
                  ? "With this bundle"
                  : "Choose " +
                    (gg.mode === "choice" ? gg.chooseCount : 1) +
                    " free gift" +
                    (gg.chooseCount > 1 ? "s" : ""),
            ),
          );
          for (const row of gg.rows) {
            const line = node("div");
            line.className = "kb-shared-gift";
            if (gg.mode !== "all" && !row.ref.included) {
              const pick = node("input");
              pick.type =
                gg.mode === "choice" && gg.chooseCount > 1
                  ? "checkbox"
                  : "radio";
              pick.name = gg.id;
              pick.setAttribute("aria-label", "Choose " + row.p.title);
              pick.checked = gg.selected.includes(row.key);
              pick.disabled =
                state.busy ||
                state.values.decline ||
                (!pick.checked &&
                  pick.type === "checkbox" &&
                  gg.selected.length >= gg.chooseCount);
              pick.addEventListener("change", () =>
                change(() => {
                  state.values.choices[gg.id] =
                    pick.type === "radio"
                      ? [row.key]
                      : pick.checked
                        ? [...gg.selected, row.key]
                        : gg.selected.filter((key) => key !== row.key);
                }),
              );
              line.appendChild(pick);
            }
            const label = node(
              "span",
              row.ref.quantity * q.units +
                " × " +
                row.p.title +
                (row.ref.included ? " · Included" : " · FREE"),
            );
            line.appendChild(label);
            selectVariants("Variant", row.offered, row.key, row.v, line);
            if (state.values.decline && !row.ref.included)
              line.classList.add("is-declined");
            box.appendChild(line);
          }
          details.appendChild(box);
        }
        if (q.giftGroups.some((g) => g.rows.some((r) => !r.ref.included))) {
          const label = node("label"),
            decline = node("input");
          decline.type = "checkbox";
          decline.checked = !!state.values.decline;
          decline.disabled = state.busy;
          decline.addEventListener("change", () =>
            change(() => {
              state.values.decline = decline.checked;
            }),
          );
          label.append(
            decline,
            node("span", "No thanks — I don’t want the optional free gifts"),
          );
          details.appendChild(label);
        }
        const addButton = node(
          "button",
          state.busy
            ? "Adding…"
            : state.added
              ? "Added to cart"
              : "Add full bundle to cart — " + money(q.price),
        );
        addButton.type = "button";
        addButton.className = "kb-shared-add";
        addButton.disabled =
          state.busy || state.added || state.uncertain || !q.available;
        addButton.addEventListener("click", () => commit(addButton));
        details.appendChild(addButton);
        if (!q.available)
          details.appendChild(
            node(
              "p",
              q.complete
                ? "A selected item is sold out. Choose an available option, or decline optional gifts."
                : "Choose the required number of gifts, or select No thanks.",
            ),
          );
        const back = node("button", "Back to product only");
        back.type = "button";
        back.disabled = state.busy;
        back.addEventListener("click", () => clear(state));
        details.appendChild(back);
        content.appendChild(details);
      }
      const message = node("p", state.message);
      message.setAttribute("role", "status");
      content.appendChild(message);
      if (state.added || state.uncertain) {
        const cart = node("a", "View cart");
        cart.href = base + "cart";
        content.appendChild(cart);
      }
      card.replaceChildren(content);
      if (field)
        card.querySelectorAll("[data-field]").forEach((n) => {
          if (n.dataset.field === field) n.focus();
        });
      if (selected) emit(state);
    }
    async function commit(trigger) {
      if (state.busy || state.added || state.uncertain) return;
      const previous = state.q;
      state.busy = true;
      state.message = "";
      render();
      try {
        Object.assign(
          state,
          await load(state.source, state.ref, state.target, product, true),
        );
        const fresh = core.quote(
          state.source,
          state.products,
          state.ref.groupId,
          state.target,
          state.values,
        );
        state.q = fresh;
        if (
          fresh.price !== previous.price ||
          JSON.stringify(core.plan(fresh, "preview")) !==
            JSON.stringify(core.plan(previous, "preview"))
        )
          throw Error(
            "Bundle settings changed. Review the updated selection and add it again.",
          );
        const result = await add(core.plan(fresh), trigger);
        state.added = true;
        state.message = result.cartRefreshError
          ? "Added to cart. Open your cart to review the bundle."
          : "Your full bundle was added to the cart.";
      } catch (error) {
        state.message = error.message;
        state.uncertain = !!error.uncertain;
      } finally {
        state.busy = false;
        render();
      }
    }
    state.render = render;
    render();
    return state;
  }
  window.KitBundleSharedUI = { mount };
})();
