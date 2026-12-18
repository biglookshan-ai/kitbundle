/* KitBundle cart guard — site-wide (app embed).
 *
 * Gift lines added by KitBundle carry hidden properties:
 *   _cgp_gift  campaign id        _cgp_main  main variant id it came with
 *   _cgp_per   units per main     _cgp_inc   "1" for included parts
 *
 * After any cart change (from any page, quick add, another app):
 * - "Included" campaigns (2026-11-09) work like a bundle: every main product
 *   in the cart gets its parts (main units × each part's qty), added here, not
 *   on the product page. They're listed right under their main product with no
 *   price, no quantity box and no link.
 * - Free gifts never exceed (main units × per); they go when the main goes, and follow it when the customer changes
 *   the main's quantity in the cart (2026-11-11).
 * - Free gifts for a main added anywhere but its own product page (collection /
 *   search cards, recommendations, other apps; 2026-11-10): the product page's
 *   default picks are added with it. A gift the customer deletes from the cart
 *   isn't added again in this visit.
 * The checkout rule still blocks anything that slips through. */
(function () {
  "use strict";
  if (window.__kbCartGuard) return;
  window.__kbCartGuard = true;

  var CART_RE = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/;
  var OWN = "x-kb-cart-guard";
  var busy = false;
  var again = false;
  var lastCart = null;
  var origFetch = window.fetch;
  var bundleConfigs = {}; // saved complete-kit requirements for Included parts
  var stamps = {}; // product handle → gift_trigger entries ([] = none)
  var TTL = 10 * 60 * 1000;

  function json(r) {
    return r.json();
  }
  function getCart() {
    return origFetch("/cart.js", { headers: { Accept: "application/json" } }).then(json);
  }
  function props(it) {
    return it.properties || {};
  }
  function isMain(it) {
    var p = props(it);
    return !p._cgp_gift && !p._addon_for;
  }

  /* ---------- Stamps (which campaigns a product triggers) ---------- */

  // Seeded by the embed (cart items + this product) on every page load.
  try {
    var seed = document.querySelector("script[data-kb-stamps]");
    if (seed) {
      var s = JSON.parse(seed.textContent || "{}");
      Object.keys(s).forEach(function (h) {
        if (h) stamps[h] = Array.isArray(s[h]) ? s[h] : [];
      });
    }
  } catch (e) {}

  function cached(h) {
    try {
      var c = JSON.parse(sessionStorage.getItem("kbst:" + h) || "null");
      if (c && Date.now() - c.t < TTL) return c.v;
    } catch (e) {}
    return null;
  }
  // A product added from another page: read the stamp its product page carries.
  function fetchStamp(h) {
    return origFetch("/products/" + encodeURIComponent(h))
      .then(function (r) {
        return r.ok ? r.text() : "";
      })
      .then(function (html) {
        var m = /<script[^>]*data-cgp-gifts[^>]*>([\s\S]*?)<\/script>/.exec(html);
        var v = [];
        try {
          v = m ? JSON.parse(m[1]) : [];
        } catch (e) {}
        if (!Array.isArray(v)) v = [];
        try {
          sessionStorage.setItem("kbst:" + h, JSON.stringify({ t: Date.now(), v: v }));
        } catch (e) {}
        return v;
      })
      .catch(function () {
        return [];
      });
  }
  function loadBundleConfigs(cart) {
    var root=document.querySelector('[data-cgp-addon][data-product-handle]'),node=root && root.querySelector('[data-cgp-config]');
    if(node){try{bundleConfigs[root.dataset.productHandle]=JSON.parse(node.textContent);}catch(e){}}
    var handles=[];(cart.items || []).forEach(function(it){var p=props(it);if(isMain(it) && p._cgp_grp && p._cgp_bid && it.handle && !bundleConfigs[it.handle] && handles.indexOf(it.handle)<0)handles.push(it.handle);});
    return Promise.all(handles.map(function(h){return origFetch('/products/'+encodeURIComponent(h)).then(function(r){return r.ok?r.text():'';}).then(function(html){var m=/<script[^>]*data-cgp-config[^>]*>([\s\S]*?)<\/script>/.exec(html);try{bundleConfigs[h]=m?JSON.parse(m[1]):{groups:[]};}catch(e){bundleConfigs[h]={groups:[]};}}).catch(function(){bundleConfigs[h]={groups:[]};});}));
  }
  function loadStamps(cart) {
    var need = [];
    (cart.items || []).forEach(function (it) {
      if (!isMain(it) || !it.handle || stamps[it.handle]) return;
      var c = cached(it.handle);
      if (c) stamps[it.handle] = c;
      else if (need.indexOf(it.handle) < 0) need.push(it.handle);
    });
    return Promise.all(
      need.map(function (h) {
        return fetchStamp(h).then(function (v) {
          stamps[h] = v;
        });
      }),
    ).then(function(){return loadBundleConfigs(cart);});
  }

  /* ---------- Campaign rules (same as the discount / checkout rule) ---------- */

  function today() {
    var d = new Date();
    var p = function (n) {
      return (n < 10 ? "0" : "") + n;
    };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function dateOk(e, t) {
    var s = e.startDate || (e.startsAt ? String(e.startsAt).slice(0, 10) : "");
    var en = e.endDate || (e.endsAt ? String(e.endsAt).slice(0, 10) : "");
    return !(s && t < s) && !(en && t > en);
  }
  function winners(list) {
    if (list.length <= 1) return list;
    var sorted = list
      .map(function (c, i) {
        return { c: c, i: i };
      })
      .sort(function (a, b) {
        return (Number(b.c.priority) || 0) - (Number(a.c.priority) || 0) || a.i - b.i;
      })
      .map(function (x) {
        return x.c;
      });
    if (sorted[0].exclusive) return [sorted[0]];
    return sorted.filter(function (c) {
      return !c.exclusive;
    });
  }
  function qtyOf(e, t) {
    var n = e.giftQty && Number(e.giftQty[t]);
    return n >= 1 ? Math.floor(n) : 1;
  }
  function label(it) {
    var t = String(it.product_title || "").replace(/^[#\s]+/, "").replace(/\s+/g, " ").trim();
    if (t.length > 42) t = t.slice(0, 43).replace(/\s+\S*$/, "").replace(/[\s,(-]+$/, "") + "…";
    var v = it.variant_title && it.variant_title !== "Default Title" ? " (" + it.variant_title + ")" : "";
    return t + v;
  }

  // Campaigns live today for this main variant (after overlap rules).
  function liveFor(it, v) {
    var t = today();
    return winners(
      (stamps[it.handle] || []).filter(function (e) {
        return (
          e && e.id && e.kind !== "deal" && dateOk(e, t) &&
          !(e.triggerVariants && e.triggerVariants.length && e.triggerVariants.map(String).indexOf(v) < 0)
        );
      }),
    );
  }

  /* ---------- Free gifts for mains added outside their product page ---------- */

  // main variant id → units added (by the theme / other apps) that brought no gifts
  var pending = {};
  function declKey(camp, main) {
    return "kbdecl:" + camp + "|" + main;
  }
  function declined(camp, main) {
    try {
      return sessionStorage.getItem(declKey(camp, main)) === "1";
    } catch (e) {
      return false;
    }
  }
  function decline(camp, main) {
    try {
      sessionStorage.setItem(declKey(camp, main), "1");
    } catch (e) {}
  }
  // The product this page shows, when KitBundle's block is on it: that block
  // adds the customer's gift picks (or "No thanks") itself.
  function pageVids() {
    if (!document.querySelector("script[data-cgp-gifts]")) return [];
    var m = window.ShopifyAnalytics && window.ShopifyAnalytics.meta && window.ShopifyAnalytics.meta.product;
    return m && m.variants
      ? m.variants.map(function (v) {
          return String(v.id);
        })
      : [];
  }
  // Lines in an /cart/add request: JSON ({items} or one item), form data or a query string.
  function addedLines(init) {
    var b = init && init.body;
    var out = [];
    if (!b) return out;
    try {
      if (typeof b === "string") {
        var t = b.trim();
        if (t.charAt(0) === "{") {
          var j = JSON.parse(t);
          (Array.isArray(j.items) ? j.items : [j]).forEach(function (x) {
            if (x && x.id) out.push({ id: String(x.id), q: parseInt(x.quantity, 10) || 1, p: x.properties || {} });
          });
          return out;
        }
        b = new URLSearchParams(t);
      }
      if (typeof b.get === "function" && typeof b.forEach === "function") {
        var id = b.get("id");
        if (id) {
          var p = {};
          b.forEach(function (val, k) {
            var m = /^properties\[(.+)\]$/.exec(k);
            if (m) p[m[1]] = val;
          });
          out.push({ id: String(id), q: parseInt(b.get("quantity"), 10) || 1, p: p });
        }
      }
    } catch (e) {}
    return out;
  }
  function noteAdd(init) {
    var lines = addedLines(init);
    if (!lines.length) return;
    var own = pageVids();
    var brought = {};
    lines.forEach(function (l) {
      if (l.p._cgp_gift && l.p._cgp_main) brought[String(l.p._cgp_main)] = 1;
    });
    lines.forEach(function (l) {
      if (l.p._cgp_gift || l.p._addon_for || l.p._cgp_free || l.p["_KitBundle gift selection"]) return;
      if (brought[l.id] || own.indexOf(l.id) >= 0) return;
      pending[l.id] = (pending[l.id] || 0) + l.q;
    });
  }
  // The customer removing a free gift in the cart: don't bring it back this visit.
  function noteRemove(body) {
    var items = (lastCart && lastCart.items) || [];
    var it = body.line
      ? items[Number(body.line) - 1]
      : items.filter(function (x) {
          return x.key === body.id || String(x.variant_id) === String(body.id);
        })[0];
    var p = it && props(it);
    if (p && p._cgp_gift && p._cgp_main && !p._cgp_inc && (parseInt(body.quantity, 10) || 0) === 0) {
      decline(p._cgp_gift, String(p._cgp_main));
    }
  }

  // What the cart should hold. Returns { updates: {key: qty}, adds: [...], gifts: [...] }.
  function plan(cart) {
    var items = cart.items || [];
    var mains = {}; // variant id → units
    var mainLine = {}; // variant id → a line (for the label)
    items.forEach(function (it) {
      if (!isMain(it)) return;
      var v = String(it.variant_id);
      mains[v] = (mains[v] || 0) + it.quantity;
      mainLine[v] = mainLine[v] || it;
    });

    // Included parts each main variant needs: "camp|main|giftId" → need.
    var want = {};
    Object.keys(mains).forEach(function (v) {
      var it = mainLine[v];
      liveFor(it, v).forEach(function (e) {
        if (!e.included) return;
        (e.giftIds || []).forEach(function (gid, i) {
          var h = (e.gifts || [])[i];
          if (!h) return;
          var per = qtyOf(e, String(gid));
          want[e.id + "|" + v + "|" + gid] = {
            camp: e.id, main: v, gid: String(gid), handle: h, per: per,
            qty: mains[v] * per, allowed: (e.giftVariants || {})[gid] || [],
            label: label(it),
          };
        });
      });
    });

    var updates = {};
    var n = 0;
    var giftLeft = {};
    items.forEach(function (it) {
      var p = props(it);
      if (!p._cgp_gift || !p._cgp_main) return; // older lines: leave alone
      var k = p._cgp_gift + "|" + p._cgp_main + "|" + it.product_id;
      var target;
      if (want[k]) {
        target = want[k].seen ? 0 : want[k].qty; // one line per part
        want[k].seen = true;
      } else {
        // Free gifts: at most (main units × per) per gift, summed over its
        // lines (the same gift can sit on two lines with different labels).
        var per = Math.max(1, parseInt(p._cgp_per, 10) || 1);
        var left = k in giftLeft ? giftLeft[k] : (mains[String(p._cgp_main)] || 0) * per;
        target = Math.min(it.quantity, left);
        giftLeft[k] = left - target;
      }
      if (it.quantity !== target) {
        updates[it.key] = target;
        n++;
      }
    });
    // Bundle gifts have an independent complete-kit cap. Client requirements
    // only drive cleanup; the discount Function validates the saved server config.
    var bundleLeft = {};
    items.forEach(function(it){
      var p=props(it);if(!p._cgp_bundle_gift)return;
      var ids=String(p._cgp_requires || "").split(",").filter(Boolean);
      var cap=ids.length && p._cgp_grp && p._cgp_bid ? Infinity : 0;
      ids.forEach(function(id){
        var qty=items.reduce(function(n,x){var xp=props(x);return n+(String(x.variant_id)===id && xp._cgp_grp===p._cgp_grp && xp._cgp_bid===p._cgp_bid && !xp._cgp_free && !xp._cgp_gift ? x.quantity : 0);},0);
        cap=Math.min(cap,qty);
      });
      var key=p._cgp_grp+"|"+p._cgp_bid+"|"+it.product_id;
      var left=key in bundleLeft?bundleLeft[key]:cap;
      var target=Math.min(it.quantity,left);bundleLeft[key]=left-target;
      if(it.quantity!==target){updates[it.key]=target;n++;}
    });
    // Included bundle parts are not optional gifts. Refill missing parts even
    // in an older cart, and cap them to the saved, complete paid group.
    var bundleNeeds={},counted={};
    function offered(ids,id){return !ids || !ids.length || ids.map(function(x){return String(x).split('/').pop();}).indexOf(String(id))>=0;}
    items.forEach(function(main){
      var mp=props(main),config=bundleConfigs[main.handle],key=mp._cgp_grp+'|'+mp._cgp_bid;
      if(!isMain(main) || !mp._cgp_grp || !mp._cgp_bid || !config || counted[key])return;
      var group=(config.groups || []).filter(function(g){return g.id===mp._cgp_bid && g.type==='bundle' && !g.archived && !g.hidden;})[0];
      if(!group || !offered(group.mainVariantIds,main.variant_id) || !(group.accessories || []).length)return;counted[key]=true;
      function matching(x){var p=props(x);return p._cgp_grp===mp._cgp_grp && p._cgp_bid===mp._cgp_bid && !p._cgp_gift && !p._cgp_free;}
      var cap=items.reduce(function(n,x){return n+(matching(x) && isMain(x) && String(x.product_id)===String(main.product_id) && offered(group.mainVariantIds,x.variant_id)?x.quantity:0);},0);
      group.accessories.forEach(function(a){var pid=String(a.productId).split('/').pop(),q=items.reduce(function(n,x){return n+(matching(x) && props(x)._addon_for && String(x.product_id)===pid && offered(a.variantIds,x.variant_id)?x.quantity:0);},0);cap=Math.min(cap,q);});
      if(cap<=0)return;
      (group.gifts || []).filter(function(g){return g.included;}).forEach(function(g){var pid=String(g.productId).split('/').pop();bundleNeeds[key+'|'+pid]={gid:pid,handle:g.handle,allowed:(g.variantIds || []).map(function(v){return String(v).split('/').pop();}),qty:cap,mainHandle:main.handle,grp:mp._cgp_grp,bid:mp._cgp_bid,main:String(main.variant_id),label:group.title,requires:[String(main.variant_id)].concat(group.accessories.map(function(a){var pid=String(a.productId).split('/').pop();return String(items.filter(function(x){return matching(x) && String(x.product_id)===pid && offered(a.variantIds,x.variant_id);})[0].variant_id);})).join(',')};});
    });
    items.forEach(function(it){var p=props(it);if(!p._cgp_inc || !p._cgp_bundle_gift)return;var k=p._cgp_grp+'|'+p._cgp_bid+'|'+it.product_id,w=bundleNeeds[k],target=w && !w.seen && offered(w.allowed,it.variant_id)?w.qty:0;if(w && target)w.seen=true;if(it.quantity!==target){updates[it.key]=target;n++;}});
    var bundleParts=Object.keys(bundleNeeds).map(function(k){return bundleNeeds[k];}).filter(function(w){return !w.seen;});
    var adds = Object.keys(want)
      .map(function (k) {
        return want[k];
      })
      .filter(function (w) {
        return !w.seen && w.qty > 0;
      });

    // Free gifts for mains just added without them (see noteAdd).
    var gifts = [];
    Object.keys(pending).forEach(function (v) {
      var it = mainLine[v];
      if (!it) return; // not in the cart (yet): try on the next check
      var added = Math.min(pending[v], mains[v]);
      delete pending[v];
      liveFor(it, v).forEach(function (e) {
        if (e.included || declined(e.id, v)) return;
        var have = items.filter(function (x) {
          var p = props(x);
          return p._cgp_gift === e.id && String(p._cgp_main) === v && !p._cgp_inc;
        });
        if (have.length) {
          // The customer already has this campaign's gifts for this main: one
          // more set of the same gifts per unit added, up to the allowance.
          var byGift = {};
          have.forEach(function (x) {
            var g = (byGift[x.product_id] = byGift[x.product_id] || { line: x, qty: 0 });
            g.qty += x.quantity;
          });
          Object.keys(byGift).forEach(function (pid) {
            var g = byGift[pid];
            var per = qtyOf(e, String(pid));
            var to = Math.min(g.qty + per * added, per * mains[v]);
            if (to > g.qty && !(g.line.key in updates)) {
              updates[g.line.key] = g.line.quantity + (to - g.qty);
              n++;
            }
          });
          return;
        }
        // None yet: the product page's default picks.
        var list = (e.giftIds || [])
          .map(function (gid, i) {
            var h = (e.gifts || [])[i];
            return h ? { gid: String(gid), handle: h, per: qtyOf(e, String(gid)), allowed: (e.giftVariants || {})[gid] || [] } : null;
          })
          .filter(Boolean);
        if (!list.length) return;
        var k = e.rewardMode === "all" ? list.length : Math.max(1, Math.min(Number(e.chooseCount) || 1, list.length));
        gifts.push({ camp: e.id, main: v, list: list, k: k, units: added, label: label(it), until: e.endsLabel || "" });
      });
    });
    return { updates: n ? updates : null, adds: adds, gifts: gifts, bundleParts: bundleParts };
  }

  /* ---------- Applying + re-rendering the theme's cart ---------- */

  function drawer() {
    var d = document.querySelector("cart-drawer") || document.querySelector("cart-notification");
    return d && typeof d.getSectionsToRender === "function" ? d : null;
  }
  function post(url, body) {
    var d = drawer();
    if (d) {
      body.sections = d.getSectionsToRender().map(function (s) {
        return s.id;
      });
      body.sections_url = window.location.pathname;
    }
    var headers = { "Content-Type": "application/json", Accept: "application/json" };
    headers[OWN] = "1";
    return origFetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) }).then(json);
  }
  // Swap the drawer's sections in place (without opening it).
  function render(state) {
    var d = drawer();
    if (!d || !state || !state.sections) return;
    d.getSectionsToRender().forEach(function (s) {
      var html = state.sections[s.id];
      var el = s.selector ? document.querySelector(s.selector) : document.getElementById(s.id);
      if (!html || !el) return;
      var doc = new DOMParser().parseFromString(html, "text/html");
      var src = doc.querySelector(s.selector || ".shopify-section");
      if (src) el.innerHTML = src.innerHTML;
    });
    if (typeof state.item_count === "number") d.classList.toggle("is-empty", state.item_count === 0);
  }

  function variantFor(w) {
    return origFetch("/products/" + encodeURIComponent(w.handle) + ".js", { headers: { Accept: "application/json" } })
      .then(json)
      .then(function (p) {
        var vs = (p && p.variants) || [];
        var ok = w.allowed.length
          ? vs.filter(function (v) {
              return w.allowed.map(String).indexOf(String(v.id)) >= 0;
            })
          : vs;
        var v = ok.filter(function (x) {
          return x.available;
        })[0] || ok[0];
        return v ? v.id : null;
      })
      .catch(function () {
        return null;
      });
  }

  // An in-stock variant of a gift (one it's offered in), or null.
  function giftVariant(w) {
    return origFetch("/products/" + encodeURIComponent(w.handle) + ".js", { headers: { Accept: "application/json" } })
      .then(json)
      .then(function (p) {
        var v = ((p && p.variants) || []).filter(function (x) {
          return x.available && (!w.allowed.length || w.allowed.map(String).indexOf(String(x.id)) >= 0);
        })[0];
        return v ? v.id : null;
      })
      .catch(function () {
        return null;
      });
  }
  // The add-to-cart lines for the default gifts (the first k in stock, in the campaign's order).
  function giftItems(pl) {
    return Promise.all(
      pl.gifts.map(function (g) {
        return Promise.all(g.list.map(giftVariant)).then(function (ids) {
          var out = [];
          g.list.forEach(function (w, i) {
            if (!ids[i] || out.length >= g.k) return;
            var pr = {
              _cgp_gift: g.camp,
              _cgp_main: g.main,
              _cgp_per: String(w.per),
              "Free gift": "with " + g.label,
            };
            if (g.until) pr["Free until"] = g.until;
            out.push({ id: ids[i], quantity: w.per * g.units, properties: pr });
          });
          return out;
        });
      }),
    ).then(function (lists) {
      return [].concat.apply([], lists);
    });
  }

  function apply(pl) {
    var steps = Promise.resolve(null);
    var changed = false;
    if (pl.updates) {
      changed = true;
      steps = steps.then(function () {
        return post("/cart/update.js", { updates: pl.updates });
      });
    }
    if (pl.adds.length || pl.gifts.length || pl.bundleParts.length) {
      steps = steps
        .then(function (st) {
          return Promise.all([Promise.all(pl.adds.map(variantFor)), giftItems(pl), Promise.all(pl.bundleParts.map(variantFor))]).then(function (res) {
            var ids = res[0];
            var items = res[1].slice();
            pl.adds.forEach(function (w, i) {
              if (!ids[i]) return;
              items.push({
                id: ids[i],
                quantity: w.qty,
                properties: {
                  _cgp_gift: w.camp,
                  _cgp_main: w.main,
                  _cgp_per: String(w.per),
                  _cgp_inc: "1",
                  "Included with": w.label,
                },
              });
            });
            pl.bundleParts.forEach(function(w,i){if(!res[2][i])return;items.push({id:res[2][i],quantity:w.qty,properties:{_cgp_grp:w.grp,_cgp_bid:w.bid,_addon_for:w.mainHandle,_cgp_free:'1',_cgp_bundle_gift:'1',_cgp_inc:'1',_cgp_per:'1',_cgp_main:w.main,_cgp_requires:w.requires,'Included with':w.label}});});
            if (!items.length) return st;
            changed = true;
            return post("/cart/add.js", { items: items });
          });
        });
    }
    return steps.then(function (st) {
      if (!changed) return false;
      if (/^\/cart\/?$/.test(window.location.pathname)) {
        window.location.reload();
        return true;
      }
      if (st && st.sections) {
        if (st.items && typeof st.item_count === "number") {
          lastCart = st;
          fresh = true;
        }
        render(st);
      }
      else if (st) {
        // /cart/add.js returns the added items only: fetch fresh sections.
        var d = drawer();
        if (d) {
          var ids = d.getSectionsToRender().map(function (s) {
            return s.id;
          });
          return origFetch(window.location.pathname + "?sections=" + ids.join(","))
            .then(json)
            .then(function (sections) {
              render({ sections: sections });
              return true;
            })
            .catch(function () {
              return true;
            });
        }
      }
      return true;
    });
  }

  /* ---------- How included parts look in the cart ---------- */

  var css =
    ".kb-inc-row .cart-item__totals>*:not(.kb-inc-tag),.kb-inc-row .cart-item__price-wrapper," +
    ".kb-inc-row .cart-item__details>div.product-option,.kb-inc-row .discounts," +
    ".kb-inc-row quantity-input,.kb-inc-row cart-remove-button,.kb-inc-row .cart-item__error{display:none!important}" +
    ".kb-inc-row td{padding-top:0!important}" +
    ".kb-inc-row .cart-item__media{padding-left:2.4rem}" +
    ".kb-inc-row .cart-item__image{max-width:64%;height:auto}" +
    ".kb-inc-row .cart-item__name{font-size:.92em}" +
    ".kb-inc-tag,.kb-inc-qty{font-size:.85em;opacity:.75;white-space:nowrap}";
  function styles() {
    if (document.getElementById("kb-cart-guard-css")) return;
    var st = document.createElement("style");
    st.id = "kb-cart-guard-css";
    st.textContent = css;
    document.head.appendChild(st);
  }

  // Included-part rows, recognised straight from the DOM (their "Included
  // with:" line), so they never show as an ordinary product, not even for the
  // moment between the theme re-rendering and our next cart read.
  function isIncRow(row) {
    return Array.prototype.some.call(row.querySelectorAll("dt"), function (dt) {
      return /^\s*Included with/i.test(dt.textContent);
    });
  }
  function styleRow(row) {
    row.classList.add("kb-inc-row");
    var tot = row.querySelector(".cart-item__totals");
    if (tot && !tot.querySelector(".kb-inc-tag")) {
      var tag = document.createElement("span");
      tag.className = "kb-inc-tag";
      tag.textContent = "Included";
      tot.appendChild(tag);
    }
    var input = row.querySelector("input.quantity__input, input[name='updates[]']");
    var n = input ? parseInt(input.value, 10) || 1 : 1;
    var q = row.querySelector(".cart-item__quantity-wrapper, .cart-item__quantity");
    var qs = row.querySelector(".kb-inc-qty");
    if (q && n > 1 && !qs) {
      qs = document.createElement("span");
      qs.className = "kb-inc-qty";
      q.appendChild(qs);
    }
    if (qs && qs.textContent !== (n > 1 ? "× " + n : "")) qs.textContent = n > 1 ? "× " + n : "";
    // The store identifies every non-standalone Included item with a leading #.
    var nm = row.querySelector(".cart-item__name");
    if (nm && nm.childNodes.length === 1 && !/^\s*#/.test(nm.textContent)) {
      nm.textContent = "#" + nm.textContent.trim();
    }
    Array.prototype.forEach.call(row.querySelectorAll('a[href*="/products/"]'), function (a) {
      var m = /variant=(\d+)/.exec(a.getAttribute("href") || "");
      if (m) row.setAttribute("data-kb-vid", m[1]);
      a.removeAttribute("href");
      a.setAttribute("aria-disabled", "true");
      a.setAttribute("tabindex", "-1");
      a.style.pointerEvents = "none";
      a.style.textDecoration = "none";
    });
  }
  function rowVid(row) {
    if (row.getAttribute("data-kb-vid")) return row.getAttribute("data-kb-vid");
    var a = row.querySelector('a[href*="variant="]');
    var m = a && /variant=(\d+)/.exec(a.getAttribute("href"));
    return m ? m[1] : "";
  }
  function decorate() {
    var rows = document.querySelectorAll('[id^="CartDrawer-Item-"], [id^="CartItem-"]');
    var any = false;
    Array.prototype.forEach.call(rows, function (row) {
      if (!isIncRow(row)) return;
      any = true;
      styleRow(row);
    });
    if (any) styles();
    // Sit right under the main product (needs the cart: which main it's for).
    var items = (lastCart && lastCart.items) || [];
    if (!any || !items.length) return;
    items.forEach(function (it, i) {
      var p = props(it);
      if (!(p._cgp_inc || p["Included with"]) || !p._cgp_main) return;
      var mi = -1;
      items.forEach(function (m, j) {
        if (mi < 0 && isMain(m) && String(m.variant_id) === String(p._cgp_main) && (!p._cgp_bundle_gift || (props(m)._cgp_grp===p._cgp_grp && props(m)._cgp_bid===p._cgp_bid))) mi = j;
      });
      if (mi < 0) return;
      ["CartDrawer-Item-", "CartItem-"].forEach(function (prefix) {
        var row = document.getElementById(prefix + (i + 1));
        var main = document.getElementById(prefix + (mi + 1));
        // Row numbers only match the cart we read if the variants agree.
        if (!row || !main || rowVid(row) !== String(it.variant_id) || rowVid(main) !== String(p._cgp_main)) return;
        if (main.parentNode !== row.parentNode) return;
        var at = main;
        while (at.nextElementSibling && at.nextElementSibling !== row && at.nextElementSibling.classList.contains("kb-inc-row")) {
          at = at.nextElementSibling;
        }
        if (at.nextElementSibling !== row) at.after(row);
      });
    });
  }

  /* ---------- Quantity changes: main + its parts in ONE request ---------- */

  // The theme changes one line (`line` = row number, or `id`). If that's a
  // main product with parts, change the parts in the same request, so the
  // cart never shows them out of step; a part on its own can't be changed.
  function campaignQuantityUpdates(items, main, quantity) {
    var updates = {}, pools = new Map(), id = String(main.variant_id);
    var units = 0, accepted = 0;
    items.forEach(function (line) {
      var p = props(line);
      if (isMain(line) && String(line.variant_id) === id) {
        var count = line.key === main.key ? quantity : line.quantity;
        units += count;
        if (!p["_KitBundle gift selection"]) accepted += count;
      }
      if (!p._cgp_gift || String(p._cgp_main) !== id || p._cgp_bundle_gift) return;
      var key = JSON.stringify([p._cgp_gift, id, line.product_id, !!p._cgp_inc]);
      if (!pools.has(key)) pools.set(key, []);
      pools.get(key).push(line);
    });
    var offers = liveFor(main, id);
    pools.forEach(function (lines) {
      var first = lines[0], p = props(first), per = Math.max(1, parseInt(p._cgp_per, 10) || 1);
      var total = lines.reduce(function (sum, line) { return sum + line.quantity; }, 0);
      var delta = props(main)["_KitBundle gift selection"] ? 0 : quantity - main.quantity;
      // Grow an existing gift selection by the change, within the accepted-unit allowance.
      // A refused purchase cannot acquire gifts from another main of the same variant.
      var target = p._cgp_inc ? units * per : Math.min(accepted * per, Math.max(0, total + delta * per));
      // All-gifts campaigns have a known exact entitlement, including in an older short cart.
      var offer = offers.find(function (offer) { return offer.id === p._cgp_gift; });
      if (!p._cgp_inc && offer && offer.rewardMode === "all") target = accepted * per;
      var remaining = target;
      lines.forEach(function (line, index) {
        var count = index === lines.length - 1 ? remaining : Math.min(line.quantity, remaining);
        if (count !== line.quantity) updates[line.key] = count;
        remaining -= count;
      });
    });
    return updates;
  }
  window.CGPKitBundleCart = Object.assign(window.CGPKitBundleCart || {}, { campaignQuantityUpdates: campaignQuantityUpdates });
  function bundleUpdates(cart, body) {
    var items = cart.items || [];
    var it = body.line
      ? items[Number(body.line) - 1]
      : items.filter(function (x) {
          return x.key === body.id || String(x.variant_id) === String(body.id);
        })[0];
    if (!it) return null;
    var q = Math.max(0, parseInt(body.quantity, 10) || 0);
    var p = props(it);
    var units = function (vid, self, selfQty) {
      return items.reduce(function (n, x) {
        if (!isMain(x) || String(x.variant_id) !== String(vid)) return n;
        return n + (x === self ? selfQty : x.quantity);
      }, 0);
    };
    var up = {};
    if (p._cgp_inc && p._cgp_bundle_gift) {
      var cap=Infinity,ids=String(p._cgp_requires || '').split(',').filter(Boolean);if(!ids.length)cap=0;
      ids.forEach(function(id){cap=Math.min(cap,items.reduce(function(n,x){var xp=props(x);return n+(String(x.variant_id)===id && xp._cgp_grp===p._cgp_grp && xp._cgp_bid===p._cgp_bid && !xp._cgp_free && !xp._cgp_gift?x.quantity:0);},0));});up[it.key]=cap;return up;
    }
    if (p._cgp_inc && p._cgp_main) {
      up[it.key] = units(p._cgp_main) * Math.max(1, parseInt(p._cgp_per, 10) || 1);
      return up;
    }
    if (!isMain(it)) return null;
    var n = 0;
    // A complete bundle's main quantity control changes its paid components and
    // optional gift together. Direct accessory removal still breaks the kit.
    if(p._cgp_grp && p._cgp_bid && items.some(function(x){return props(x)._cgp_bundle_gift && props(x)._cgp_grp===p._cgp_grp;})) {
      items.forEach(function(x){var xp=props(x);if(xp._cgp_grp===p._cgp_grp && xp._cgp_bid===p._cgp_bid){up[x.key]=q;n++;}});
    }
    var gifts = campaignQuantityUpdates(items, it, q);
    Object.keys(gifts).forEach(function (key) { up[key] = gifts[key]; n++; });
    if (!n) return null;
    up[it.key] = q;
    return up;
  }

  function remember(r) {
    // Keep our copy of the cart in step with what the theme is about to render.
    r.clone()
      .json()
      .then(function (st) {
        if (st && st.items && typeof st.item_count === "number") {
          delete st.sections;
          lastCart = st;
          fresh = true;
        }
      })
      .catch(function () {});
    return r;
  }

  function changeAsBundle(input, init, body) {
    version++;
    var cartP = fresh && lastCart ? Promise.resolve(lastCart) : getCart();
    return cartP
      .then(function (cart) {
        lastCart = cart;
        var up = bundleUpdates(cart, body);
        if (!up) return origFetch(input, init);
        var nb = { updates: up };
        if (body.sections) nb.sections = body.sections;
        if (body.sections_url) nb.sections_url = body.sections_url;
        var headers = { "Content-Type": "application/json", Accept: "application/json" };
        headers[OWN] = "1";
        return origFetch("/cart/update.js", { method: "POST", headers: headers, body: JSON.stringify(nb) });
      })
      .then(function (r) {
        return r.ok ? remember(r) : r;
      });
  }

  /* ---------- Run after every cart change ---------- */

  var fresh = false; // lastCart matches the rendered cart
  var version = 0; // bumps on every cart request from the theme / other apps

  function check() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    var v = version;
    getCart()
      .then(function (cart) {
        lastCart = cart;
        fresh = true;
        return loadStamps(cart).then(function () {
          // The cart changed meanwhile: plan again on the new one.
          if (v !== version) {
            again = true;
            return false;
          }
          return apply(plan(cart));
        });
      })
      .then(function (changed) {
        if (changed) return getCart().then(function (c) {
          lastCart = c;
        });
      })
      .catch(function () {})
      .then(function () {
        busy = false;
        decorate();
        if (again) {
          again = false;
          setTimeout(check, 50);
        }
      });
  }

  var CHANGE_RE = /\/cart\/change(\.js)?(\?|$)/;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var own = init && init.headers && (init.headers[OWN] || (init.headers.get && init.headers.get(OWN)));
    if (own || !CART_RE.test(url)) return origFetch.apply(this, arguments);
    version++;
    var p;
    var body = null;
    if (CHANGE_RE.test(url) && init && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch (e) {}
    }
    if (/\/cart\/add/.test(url)) noteAdd(init);
    if (body && (body.line || body.id) && body.quantity !== undefined) {
      noteRemove(body);
      p = changeAsBundle(input, init, body);
    } else {
      if (!/\/cart\/change/.test(url)) fresh = false; // add / update / clear: re-read
      p = origFetch.apply(this, arguments);
    }
    p.then(function () {
      setTimeout(check, 150);
    }, function () {});
    return p;
  };

  // Style included rows the moment the theme renders them (before paint).
  var styling = false;
  var mo = new MutationObserver(function () {
    if (styling) return;
    styling = true;
    try {
      decorate();
    } catch (e) {}
    mo.takeRecords();
    styling = false;
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check);
  else check();
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) check();
  });
})();
