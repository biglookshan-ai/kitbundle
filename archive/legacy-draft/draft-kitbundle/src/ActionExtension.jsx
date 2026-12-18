import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState, useRef, useEffect } from "preact/hooks";
import { search, selectedParts, percent, tail, canSell } from "./kits.js";
import { catalog, loadKit, readDraft, preview, save } from "./api.js";

export default async () => {
  const create =
    String(shopify.extension.target) ===
    "admin.draft-order-index.action.render";
  const id = create ? null : shopify.data.selected?.[0]?.id;
  render(<Picker create={create} id={id} />, document.body);
};

export function Picker({ create, id }) {
  const [data, setData] = useState(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [loaded, setLoaded] = useState(null);
  const [selection, setSelection] = useState({});
  const [qty, setQty] = useState("1");
  const [plan, setPlan] = useState(null);
  const [done, setDone] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  async function task(label, job) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : "") ||
          "Unable to reach Shopify. Please check the draft.",
      );
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  function start() {
    task("Loading kits…", async () => {
      if (!create && !id)
        throw Error("Save this draft first, then reopen Add KitBundle.");
      const draft = await readDraft(id);
      setData({ ...(await catalog()), draft });
    });
  }
  useEffect(start, []);
  const { draft, currency, products } = data || {};
  const results = products && !loaded ? search(products, query) : [];
  const kit = loaded?.kit;
  const parts = kit ? selectedParts(kit, loaded.products, selection) : null;
  const money = (amount, code = currency) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
    }).format(amount / 100);
  const choose = (item) =>
    task("Checking variants and gifts…", async () => {
      const loaded = await loadKit(item);
      setLoaded(loaded);
      setSelection({});
      setQty("1");
    });
  function review() {
    task("Calculating with Shopify…", async () => {
      const next = await loadKit(kit);
      if (
        JSON.stringify([...loaded.products]) !==
        JSON.stringify([...next.products])
      ) {
        setLoaded(next);
        setSelection({});
        throw Error(
          "The products or offers changed. Review the updated selection.",
        );
      }
      setPlan(await preview(draft, next, selection, Number(qty), currency));
    });
  }
  function confirm() {
    task("Saving draft…", async () => {
      try {
        const latest = await loadKit(kit);
        if (
          JSON.stringify([...loaded.products]) !==
          JSON.stringify([...latest.products])
        )
          throw Error("The offer or availability changed. Reopen KitBundle.");
        const updated = await preview(
          draft,
          latest,
          selection,
          Number(qty),
          currency,
        );
        if (
          updated.code !== plan.code ||
          JSON.stringify(updated.amounts) !== JSON.stringify(plan.amounts) ||
          JSON.stringify(
            updated.input.lineItems.map((l) => [l.variantId, l.quantity]),
          ) !==
            JSON.stringify(
              plan.input.lineItems.map((l) => [l.variantId, l.quantity]),
            )
        )
          throw Error("The quote changed. Reopen KitBundle.");
        setDone(await save(draft, updated));
      } catch (e) {
        setDone({
          warning:
            (e instanceof Error
              ? e.message
              : "Shopify did not confirm the save.") +
            " Check Drafts before trying again to avoid duplicates.",
        });
      }
    });
  }
  const back = () => {
    setError("");
    if (plan) setPlan(null);
    else setLoaded(null);
  };
  return (
    <s-admin-action
      heading={
        create
          ? "Create draft with KitBundle"
          : "Add KitBundle" + (draft ? " · " + draft.name : "")
      }
    >
      <s-stack gap="base">
        {error && <s-banner tone="critical">{error}</s-banner>}
        {busy && <s-text>{busy}</s-text>}
        {done ? (
          <s-stack gap="base">
            {done.saved && (
              <s-banner tone="success">
                Kit added to {done.saved.name}. Check all lines before
                invoicing.
              </s-banner>
            )}
            {done.warning && <s-banner tone="warning">{done.warning}</s-banner>}
            {done.saved && (
              <s-link
                href={"shopify:admin/draft_orders/" + tail(done.saved.id)}
              >
                Open {done.saved.name}
              </s-link>
            )}
          </s-stack>
        ) : !data ? (
          !busy && <s-button onClick={start}>Retry</s-button>
        ) : !kit ? (
          <>
            {!create && (
              <s-text color="subdued">
                Only saved items are visible here. Save pending edits before
                adding a kit.
              </s-text>
            )}
            <s-text-field
              label="Find a kit"
              placeholder="Bundle code, product or component name"
              value={query}
              disabled={!!busy}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setLimit(8);
              }}
            />
            <s-text color="subdued">
              {results.length
                ? results.length + " matching kits"
                : "No kits found. Try another name or code."}
            </s-text>
            {results.slice(0, limit).map((item) => (
              <s-box
                key={item.main.id + item.g.id}
                border="base"
                borderRadius="base"
                padding="base"
              >
                <s-stack gap="small">
                  <s-stack
                    direction="inline"
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <s-badge>{item.g.code || "Kit"}</s-badge>
                    <s-button disabled={!!busy} onClick={() => choose(item)}>
                      Select kit
                    </s-button>
                  </s-stack>
                  <s-text type="strong">{item.g.title}</s-text>
                  <s-text color="subdued">
                    {[
                      item.main.title,
                      ...item.g.accessories.map((a) => a.title),
                    ].join(" + ")}
                  </s-text>
                </s-stack>
              </s-box>
            ))}
            {results.length > limit && (
              <s-button onClick={() => setLimit(limit + 8)}>Show more</s-button>
            )}
          </>
        ) : (
          <>
            <s-heading>
              {kit.g.code} · {kit.g.title}
            </s-heading>
            {!plan && (
              <>
                <s-number-field
                  label="Number of kits"
                  min={1}
                  max={9999}
                  step={1}
                  value={qty}
                  disabled={!!busy}
                  onInput={(e) => setQty(e.currentTarget.value)}
                />
                {parts.optional && (
                  <s-checkbox
                    label="No thanks — skip optional free gifts"
                    checked={parts.decline}
                    disabled={!!busy}
                    onChange={(e) =>
                      setSelection({
                        ...selection,
                        decline: e.currentTarget.checked,
                      })
                    }
                  />
                )}
                {parts.choices.map((c) => (
                  <s-stack gap="small" key={c.key}>
                    <s-text type="strong">
                      Choose {c.count} · {c.role}
                    </s-text>
                    {c.offered.map((r) => (
                      <s-checkbox
                        key={r.key}
                        label={r.label}
                        checked={c.picked.includes(r.key)}
                        disabled={!!busy || !canSell(r.variant, r.per)}
                        onChange={(e) =>
                          setSelection({
                            ...selection,
                            [c.key]: e.currentTarget.checked
                              ? c.count === 1
                                ? [r.key]
                                : [...c.picked, r.key]
                              : c.picked.filter((k) => k !== r.key),
                          })
                        }
                      />
                    ))}
                  </s-stack>
                ))}
              </>
            )}
            {parts.rows.map((r, i) => {
              const n = r.role === "Bonus" ? 1 : r.per * Number(qty);
              const label = (v) =>
                [v.sku, v.title !== "Default Title" && v.title]
                  .filter(Boolean)
                  .join(" · ") || "Default";
              const paid = i <= kit.g.accessories.length;
              return (
                <s-box
                  key={r.key}
                  padding="base"
                  border="base"
                  borderRadius="base"
                >
                  <s-stack gap="small">
                    <s-stack direction="inline" justifyContent="space-between">
                      <s-badge>
                        {r.role} × {n || 0}
                      </s-badge>
                      {plan ? (
                        <s-text type="strong">
                          {money(plan.prices[i], plan.code)}
                        </s-text>
                      ) : (
                        paid &&
                        r.variant && (
                          <s-text>
                            {money(
                              Math.round(
                                Number(r.variant.price) *
                                  100 *
                                  (1 - percent(kit.g) / 100),
                              ) * n,
                            )}
                          </s-text>
                        )
                      )}
                    </s-stack>
                    <s-text type="strong">{r.label}</s-text>
                    {!plan && r.variants.length > 1 ? (
                      <s-select
                        label="Variant"
                        value={r.variant?.id}
                        disabled={!!busy}
                        onChange={(e) =>
                          setSelection({
                            ...(i === 0 ? {} : selection),
                            [r.key]: e.currentTarget.value,
                          })
                        }
                      >
                        {r.variants.map((v) => (
                          <s-option
                            key={v.id}
                            value={v.id}
                            disabled={!canSell(v, n)}
                          >
                            {label(v)}
                          </s-option>
                        ))}
                      </s-select>
                    ) : (
                      r.variant && (
                        <s-text color="subdued">{label(r.variant)}</s-text>
                      )
                    )}
                    {!canSell(r.variant, n) && (
                      <s-text tone="critical">
                        Unavailable for this quantity
                      </s-text>
                    )}
                  </s-stack>
                </s-box>
              );
            })}
            {plan ? (
              <s-stack gap="base">
                <s-heading>
                  Kit subtotal ·{" "}
                  {money(
                    plan.prices.reduce((a, b) => a + b, 0),
                    plan.code,
                  )}
                </s-heading>
                {parts.decline && <s-text>Optional gifts declined</s-text>}
                {plan.existingChanges.map((c, i) => (
                  <s-banner key={i} tone="warning">
                    {c.name} · {money(c.old, plan.code)} →{" "}
                    {money(c.next, plan.code)}
                  </s-banner>
                ))}
                <s-banner tone="info">
                  Automatic discounts apply to the whole draft. Check final
                  customer pricing, shipping and taxes in Shopify. Change
                  quantities for all parts together.
                </s-banner>
              </s-stack>
            ) : (
              <s-text color="subdued">
                Estimated item prices. Review Shopify discounts before saving.
              </s-text>
            )}
          </>
        )}
      </s-stack>
      {kit && !done && (
        <s-button
          slot="primary-action"
          disabled={!!busy}
          onClick={plan ? confirm : review}
        >
          {!plan
            ? "Review prices"
            : create
              ? "Create draft"
              : "Add to " + draft.name}
        </s-button>
      )}
      <s-button
        slot="secondary-actions"
        disabled={!!busy}
        onClick={kit && !done ? back : () => shopify.close()}
      >
        {done ? "Done" : kit ? "Back" : "Cancel"}
      </s-button>
    </s-admin-action>
  );
}
