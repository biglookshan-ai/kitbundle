import {
  emptyPacking,
  type PackingDocument,
} from "../models/bundle-presentation";
export function PackingEditor({
  value,
  onChange,
  images = [],
}: {
  value?: PackingDocument;
  onChange: (document: PackingDocument) => void;
  images?: { url: string; alt: string }[];
}) {
  const doc = value || emptyPacking(),
    patch = (data: Partial<PackingDocument>) => onChange({ ...doc, ...data });
  return (
    <div className="kb-packing-editor">
      <label>
        <input
          type="checkbox"
          checked={doc.enabled}
          onChange={(e) => patch({ enabled: e.target.checked })}
        />{" "}
        Use this packing list in the What’s included tab
      </label>
      {doc.enabled && (
        <>
          <label>
            Heading{" "}
            <input
              value={doc.title}
              maxLength={160}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <p>
            Describe the manufacturer’s box contents here. Free gifts and
            Included items are added from the actual purchase selection.
          </p>
          {doc.items.map((item, i) => (
            <div className="kb-packing-line" key={item.id}>
              <input
                aria-label="Item description"
                value={item.title}
                placeholder="Packing item"
                onChange={(e) =>
                  patch({
                    items: doc.items.map((v, j) =>
                      j === i ? { ...v, title: e.target.value } : v,
                    ),
                  })
                }
              />
              <input
                aria-label="Quantity"
                type="number"
                min={1}
                max={999}
                value={item.quantity}
                onChange={(e) =>
                  patch({
                    items: doc.items.map((v, j) =>
                      j === i ? { ...v, quantity: Number(e.target.value) } : v,
                    ),
                  })
                }
              />
              <input
                aria-label="Item image URL"
                value={item.image}
                placeholder="Image URL (optional)"
                onChange={(e) =>
                  patch({
                    items: doc.items.map((v, j) =>
                      j === i ? { ...v, image: e.target.value } : v,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="kb-btn"
                onClick={() =>
                  patch({ items: doc.items.filter((_, j) => j !== i) })
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="kb-btn"
            onClick={() =>
              patch({
                items: [
                  ...doc.items,
                  {
                    id: crypto.randomUUID(),
                    title: "",
                    quantity: 1,
                    image: "",
                  },
                ],
              })
            }
          >
            + Packing item
          </button>
          <strong>List images</strong>
          {doc.images.map((im, i) => (
            <div key={i}>
              <input
                aria-label="Packing image URL"
                value={im.url}
                placeholder="https://…"
                onChange={(e) =>
                  patch({
                    images: doc.images.map((v, j) =>
                      j === i ? { ...v, url: e.target.value } : v,
                    ),
                  })
                }
              />
              <input
                aria-label="Image caption"
                value={im.caption}
                placeholder="Caption"
                onChange={(e) =>
                  patch({
                    images: doc.images.map((v, j) =>
                      j === i
                        ? { ...v, caption: e.target.value, alt: e.target.value }
                        : v,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="kb-btn"
                onClick={() =>
                  patch({ images: doc.images.filter((_, j) => j !== i) })
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="kb-btn"
            onClick={() =>
              patch({
                images: [...doc.images, { url: "", alt: "", caption: "" }],
              })
            }
          >
            + Image URL
          </button>
          {images.length > 0 && (
            <div className="kb-packing-images">
              {images.map((im) => (
                <button
                  type="button"
                  key={im.url}
                  title="Add this product image"
                  className="kb-btn"
                  onClick={() =>
                    patch({ images: [...doc.images, { ...im, caption: "" }] })
                  }
                >
                  <img src={im.url} alt={im.alt} />
                </button>
              ))}
            </div>
          )}
          <textarea
            aria-label="Packing notes"
            value={doc.notes}
            placeholder="Optional notes"
            rows={3}
            onChange={(e) => patch({ notes: e.target.value })}
          />
          <small>
            Images must use HTTPS. Disabling this list restores the existing
            product tab.
          </small>
        </>
      )}
    </div>
  );
}
