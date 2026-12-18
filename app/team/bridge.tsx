import {
  createContext,
  useContext,
  useState,
  useMemo,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { useLocation } from "@remix-run/react";
type PickOptions = {
  type: string;
  multiple?: boolean | number;
  selectionIds?: { id: string; variants?: { id: string }[] }[];
  [key: string]: unknown;
};
type Bridge = {
  toast: { show: (message: string, options?: { isError?: boolean }) => void };
  resourcePicker: (options: PickOptions) => Promise<any[] | undefined>;
};
const Context = createContext<Bridge | null>(null);
const embeddedBridge: Bridge = {
  toast: {
    show: (message, options) => window.shopify?.toast.show(message, options),
  },
  resourcePicker: (options) =>
    window.shopify.resourcePicker(options as any) as any,
};
export function useAppBridge(): Bridge {
  return useContext(Context) || embeddedBridge;
}
export function WorkspaceBridge({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState("");
  const [options, setOptions] = useState<PickOptions | null>(null);
  const [items, setItems] = useState<any[]>([]),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const dialog = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const resolve = useRef<(value: any[] | undefined) => void>();
  const cache = useRef(new Map<string, any>());
  const location = useLocation();
  const bridge = useMemo<Bridge>(
    () => ({
      toast: { show: (message) => setToast(message) },
      resourcePicker: async (opts) => {
        previousFocus.current = document.activeElement as HTMLElement;
        resolve.current?.(undefined);
        setQuery("");
        setError("");
        cache.current.clear();
        setSelected(
          Object.fromEntries(
            (opts.selectionIds || []).map((p) => [
              p.id,
              (p.variants || []).map((v) => v.id),
            ]),
          ),
        );
        setOptions(opts);
        return new Promise((r) => {
          resolve.current = r;
        });
      },
    }),
    [],
  );
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  const selectedKeys = JSON.stringify(Object.keys(selected).sort());
  useEffect(() => {
    if (!options) return;
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      const page = location.pathname.includes("/gifts")
        ? "gifts"
        : location.pathname.includes("/packing")
          ? "packing"
          : "offers";
      fetch(
        `/app/resources?type=${options.type}&page=${page}&q=${encodeURIComponent(query)}${(JSON.parse(selectedKeys) as string[]).map((id) => "&id=" + encodeURIComponent(id)).join("")}`,
        { signal: controller.signal },
      )
        .then(async (r) => {
          if (!r.ok) throw Error("Search failed. Please retry.");
          return r.json();
        })
        .then((data) => {
          data.items.forEach((p: any) => cache.current.set(p.id, p));
          setItems(data.items);
          setError("");
        })
        .catch((e) => {
          if (e.name !== "AbortError") setError(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [options, query, location.pathname, selectedKeys]);
  function close(accept = false) {
    const result = Object.entries(selected)
      .map(([id, variants]) => {
        const p = cache.current.get(id);
        return p
          ? {
              ...p,
              images: p.images?.nodes || [],
              variants: (p.variants?.nodes || []).filter(
                (v: any) => !variants.length || variants.includes(v.id),
              ),
            }
          : null;
      })
      .filter(Boolean);
    resolve.current?.(accept ? result : undefined);
    resolve.current = undefined;
    setOptions(null);
    previousFocus.current?.focus();
  }
  return (
    <Context.Provider value={bridge}>
      {children}
      {toast && (
        <div className="kb-team-toast" role="status">
          {toast}
        </div>
      )}
      {options && (
        <div className="kb-team-backdrop">
          <section
            ref={dialog}
            className="kb-team-picker"
            role="dialog"
            aria-modal="true"
            aria-label="Select products"
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "Tab") {
                const controls = Array.from(
                  dialog.current?.querySelectorAll<HTMLElement>(
                    "input:not([disabled]),button:not([disabled]),select,textarea",
                  ) || [],
                );
                const first = controls[0],
                  last = controls.at(-1);
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <h2>
              Select{" "}
              {options.type === "collection" ? "collections" : "products"}
            </h2>
            <input
              autoFocus
              className="kb-input"
              placeholder="Search title, SKU or handle"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {error && <p role="alert">{error}</p>}
            {loading && <p>Searching…</p>}
            <div className="kb-team-picker-list">
              {items.map((p) => (
                <div key={p.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.id in selected}
                      onChange={(e) =>
                        setSelected((prev) => {
                          const next = options.multiple ? { ...prev } : {};
                          if (e.target.checked) next[p.id] = [];
                          else delete next[p.id];
                          return next;
                        })
                      }
                    />
                    {p.title}
                  </label>
                  {p.id in selected && p.variants?.nodes?.length > 1 && (
                    <div style={{ paddingLeft: 24 }}>
                      <small>
                        All variants unless specific ones are ticked.
                      </small>
                      {p.variants.nodes.map((v: any) => (
                        <label key={v.id} style={{ display: "block" }}>
                          <input
                            type="checkbox"
                            checked={selected[p.id].includes(v.id)}
                            onChange={(e) =>
                              setSelected((prev) => ({
                                ...prev,
                                [p.id]: e.target.checked
                                  ? [...prev[p.id], v.id]
                                  : prev[p.id].filter((id) => id !== v.id),
                              }))
                            }
                          />
                          {v.title}
                        </label>
                      ))}
                      {p.variants.pageInfo?.hasNextPage && (
                        <p role="alert">
                          This product has more than 100 variants. Its full
                          variant list is required before selection.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <footer>
              <button type="button" className="kb-btn" onClick={() => close()}>
                Cancel
              </button>{" "}
              <button
                type="button"
                className="kb-btn is-primary"
                disabled={
                  loading ||
                  !!error ||
                  Object.keys(selected).some(
                    (id) =>
                      !cache.current.has(id) ||
                      (options.type === "product" &&
                        (!cache.current.get(id)?.variants ||
                          cache.current.get(id)?.variants.pageInfo
                            ?.hasNextPage)),
                  )
                }
                onClick={() => close(true)}
              >
                Select {Object.keys(selected).length}
              </button>
            </footer>
          </section>
        </div>
      )}
    </Context.Provider>
  );
}
