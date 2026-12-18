/* Shared entrances resolve the canonical bundle; packing consumes the actual purchase plan. */
(function () {
  "use strict";
  if (window.__kbPresentationLoaded) return;
  window.__kbPresentationLoaded = true;
  var base =
    (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) ||
    "/";
  var products = new Map(),
    canonicalGroups = [],
    canonicalSources = {},
    selection = null,
    sequence = 0;
  function el(tag, text, className) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (className) n.className = className;
    return n;
  }
  function safeImage(url) {
    try {
      var u = new URL(url, window.location.origin);
      return u.protocol === "https:" && !u.username && !u.password
        ? u.href
        : "";
    } catch (e) {
      return "";
    }
  }
  function product(handle, fresh) {
    if (fresh) products.delete(handle);
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(handle || ""))
      return Promise.reject(Error("Invalid product"));
    if (!products.has(handle))
      products.set(
        handle,
        fetch(base + "products/" + handle + ".js")
          .then(function (r) {
            if (!r.ok) throw Error("Unavailable product");
            return r.json();
          })
          .catch(function (error) {
            products.delete(handle);
            throw error;
          }),
      );
    return products.get(handle);
  }
  function read(node) {
    try {
      return JSON.parse(node.textContent);
    } catch (e) {
      return null;
    }
  }
  function num(id) {
    return String(id || "")
      .split("/")
      .pop();
  }
  function image(url, alt) {
    var src = safeImage(url);
    if (!src) return null;
    var n = el("img");
    n.src = src;
    n.alt = alt || "";
    n.loading = "lazy";
    return n;
  }
  function variant() {
    var form = document.querySelector('form[action*="/cart/add"] [name="id"]');
    return form ? String(form.value) : "";
  }
  function appendList(root, title, items) {
    if (!items.length) return;
    root.appendChild(el("h3", title));
    var list = el("ul");
    items.forEach(function (item) {
      var li = el("li");
      var pic = image(item.image, item.title);
      if (pic) li.appendChild(pic);
      li.appendChild(el("span", String(item.quantity) + " × " + item.title));
      list.appendChild(li);
    });
    root.appendChild(list);
  }
  async function renderPacking() {
    var dataNode = document.querySelector("[data-kb-packing-data]"),
      mount = document.querySelector("[data-kb-packing-tab]");
    if (!dataNode || !mount) return;
    var data = read(dataNode) || {},
      plan = selection || {},
      groups =
        plan.source === "kitbundle-shared"
          ? canonicalGroups.filter(function (g) {
              return String(g.__ownerProductId) === String(plan.ownerProductId);
            })
          : (data.groups || []).concat(canonicalGroups),
      docs = [],
      id = ++sequence,
      known = {};
    // Existing Fusion/LIVE AIR selectors already resolve the actual canonical kit.
    var legacy = window.CGPKitCatalog,
      root = document.querySelector("[data-cgp-addon]"),
      pid = root && root.dataset.productId;
    if (
      plan.source !== "kitbundle-shared" &&
      legacy &&
      legacy.targets &&
      legacy.targets[pid]
    )
      try {
        var cat = await legacy.catalog(pid);
        groups = groups.concat(
          cat.groups || [],
          (cat.fusion && cat.fusion.groups) || [],
        );
        Object.assign(known, cat.products, cat.fusion && cat.fusion.products);
      } catch (e) {}
    if (id !== sequence) return;
    var chosen = (plan.bundleGroups || []).filter(function (b) {
      return b.quantity > 0;
    });
    var packing =
      plan.source === "kitbundle-shared"
        ? canonicalSources[String(plan.ownerProductId)]?.packing || {}
        : data.packing || {};
    function baseDoc(variantId) {
      var doc = packing.variants?.[String(variantId)];
      return doc?.enabled
        ? doc
        : packing.default?.enabled
          ? packing.default
          : null;
    }
    chosen.forEach(function (b) {
      var g = groups.find(function (g) {
        return g.id === b.id || g.code === b.id;
      });
      var doc = g?.packing?.enabled
        ? g.packing
        : baseDoc(
            b.mainVariantId ||
              num(g?.mainVariantIds?.[0]) ||
              plan.mainVariantId ||
              variant(),
          );
      if (doc)
        docs.push({
          doc: doc,
          units: b.quantity,
          title: g?.title || doc.title,
        });
    });
    var plain =
      plan.plainMainQuantity != null
        ? plan.plainMainQuantity
        : chosen.length
          ? 0
          : plan.quantity || 1;
    if (plain > 0) {
      var doc = baseDoc(plan.mainVariantId || variant());
      if (doc) docs.push({ doc: doc, units: plain });
    }
    if (!docs.length && plan.source === "kitbundle-shared")
      docs.push({
        doc: {
          title:
            groups.find((g) => g.id === chosen[0]?.id)?.title ||
            "What's included",
          items: [],
          images: [],
        },
        units: 1,
        autoPaid: true,
      });
    var fallback = mount.querySelector("[data-kb-packing-fallback]"),
      output = mount.querySelector("[data-kb-packing-content]");
    if (!output) return;
    if (!docs.length) {
      output.hidden = true;
      if (fallback) fallback.hidden = false;
      return;
    }
    var fragment = document.createDocumentFragment();
    docs.forEach(function (entry) {
      var doc = entry.doc,
        section = el("section");
      section.appendChild(
        el("h2", entry.title || doc.title || "What's included"),
      );
      var pics = el("div", null, "kb-packing-photos");
      (doc.images || []).forEach(function (im) {
        var pic = image(im.url, im.alt);
        if (pic) {
          var figure = el("figure");
          figure.appendChild(pic);
          if (im.caption) figure.appendChild(el("figcaption", im.caption));
          pics.appendChild(figure);
        }
      });
      section.appendChild(pics);
      if (entry.autoPaid)
        appendList(section, "Bundle contents", plan.paid || []);
      appendList(
        section,
        "Box contents",
        (doc.items || []).map(function (i) {
          return Object.assign({}, i, { quantity: i.quantity * entry.units });
        }),
      );
      if (doc.notes) section.appendChild(el("p", doc.notes));
      fragment.appendChild(section);
    });
    var missing = (plan.gifts || []).some(function (line) {
      return !line.title && !line.handle;
    });
    if (missing) {
      var handles = [].concat
        .apply(
          [],
          groups.map(function (g) {
            return (g.gifts || []).map(function (r) {
              return r.handle;
            });
          }),
        )
        .concat(
          [].concat.apply(
            [],
            (data.campaigns || []).map(function (c) {
              return c.gifts || [];
            }),
          ),
        );
      await Promise.all(
        Array.from(new Set(handles))
          .slice(0, 60)
          .map(function (h) {
            return product(h)
              .then(function (p) {
                known[h] = p;
              })
              .catch(function () {});
          }),
      );
    }
    var automatic = await Promise.all(
      (plan.gifts || []).map(async function (line) {
        var title = line.title,
          src = line.image;
        if (!title && !line.handle) {
          var matched = Object.values(known).find(function (p) {
            return (p.variants || []).some(function (v) {
              return String(v.id) === String(line.variantId);
            });
          });
          if (matched) {
            var mv = matched.variants.find(function (v) {
              return String(v.id) === String(line.variantId);
            });
            title =
              matched.title +
              (mv && mv.title !== "Default Title" ? " — " + mv.title : "");
            src = matched.featured_image;
          }
        }
        if (!title && line.handle) {
          try {
            var p = await product(line.handle),
              v = p.variants.find(function (v) {
                return String(v.id) === String(line.variantId);
              });
            title =
              p.title +
              (v && v.title !== "Default Title" ? " — " + v.title : "");
            src = p.featured_image;
          } catch (e) {
            return null;
          }
        }
        return title
          ? {
              title: title,
              image: src,
              quantity: line.quantity,
              included: !!line.included,
              variantId: String(line.variantId),
            }
          : null;
      }),
    );
    if (id !== sequence) return;
    // Input is already the final selection; never re-run campaign eligibility here.
    appendList(
      fragment,
      "Included parts",
      automatic.filter(function (i) {
        return i && i.included;
      }),
    );
    appendList(
      fragment,
      "Free gifts",
      automatic.filter(function (i) {
        return i && !i.included;
      }),
    );
    output.replaceChildren(fragment);
    output.hidden = false;
    if (fallback) fallback.hidden = true;
  }
  async function renderShared(root) {
    var node = root.querySelector("[data-kb-shared-data]"),
      refs = read(node) || [],
      target = root.dataset.productId,
      seen = new Set();
    var result = await Promise.all(
      refs.map(async function (ref) {
        if (!/^[a-z0-9][a-z0-9-]*$/i.test(ref.ownerHandle || "")) return null;
        try {
          var response = await fetch(
            base + "products/" + ref.ownerHandle + "?view=kitbundle-data",
          );
          if (!response.ok) return null;
          var source = await response.json();
          if (String(source.id) !== num(ref.ownerProductId)) return null;
          var g = ((source.config && source.config.groups) || []).find(
            function (g) {
              return g.id === ref.groupId;
            },
          );
          if (
            !g ||
            g.type !== "bundle" ||
            g.hidden ||
            g.archived ||
            !g.display ||
            !g.display.enabled ||
            !g.display.products.some(function (p) {
              return num(p.id) === target;
            })
          )
            return null;
          if (
            g.limited &&
            g.limited.enabled &&
            g.limited.mode === "end" &&
            g.limited.endsAt &&
            Date.parse(g.limited.endsAt) <= Date.now()
          )
            return null;
          canonicalSources[String(source.id)] = source;
          canonicalGroups.push(
            Object.assign({}, g, { __ownerProductId: String(source.id) }),
          );
          return { owner: ref.ownerHandle, group: g, source: source, ref: ref };
        } catch (e) {
          return null;
        }
      }),
    );
    var existing = new Set();
    if (window.CGPKitCatalog?.targets?.[target])
      try {
        var legacyCat = await window.CGPKitCatalog.catalog(target);
        window.CGPKitCatalog.choices(legacyCat).groups.forEach(function (row) {
          existing.add(row.s.g.id);
        });
      } catch (e) {}
    var list = el("div", null, "kb-shared-list");
    for (var entry of result.filter(Boolean)) {
      var key = entry.owner + "|" + entry.group.id;
      if (seen.has(key) || existing.has(entry.group.id)) continue;
      seen.add(key);
      try {
        await window.KitBundleSharedUI.mount({
          host: list,
          source: entry.source,
          ref: entry.ref,
          target: target,
          product: product,
          image: image,
        });
      } catch (error) {
        var warning = el(
          "p",
          "This shared bundle is temporarily unavailable. Please refresh to retry.",
        );
        warning.setAttribute("role", "status");
        list.appendChild(warning);
      }
    }
    renderPacking();
    if (list.children.length) {
      root.appendChild(el("h2", "Available kits"));
      root.appendChild(list);
      if (root.hasAttribute("data-kb-shared-embed")) {
        var form = document.querySelector('form[action*="/cart/add"]');
        if (form) form.before(root);
      }
      root.hidden = false;
    }
  }
  function init() {
    document.querySelectorAll("[data-kb-shared-root]").forEach(function (root) {
      if (
        root.hasAttribute("data-kb-shared-embed") &&
        document.querySelector(
          "[data-kb-shared-root]:not([data-kb-shared-embed])",
        )
      )
        return;
      if (!root.dataset.ready) {
        root.dataset.ready = "1";
        renderShared(root);
      }
    });
    var saved = document.querySelector("[data-cgp-addon]");
    if (saved && saved.__cgpPurchaseSelection)
      selection = saved.__cgpPurchaseSelection;
    renderPacking();
  }
  document.addEventListener("cgp:purchase-selection", function (e) {
    selection = e.detail;
    renderPacking();
  });
  document.addEventListener("change", function (e) {
    if (
      e.target &&
      e.target.name === "id" &&
      selection?.source !== "kitbundle-shared"
    ) {
      selection = null;
      renderPacking();
    }
  });
  document.addEventListener("shopify:section:load", init);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
