import { useEffect, useState } from "react";
import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import {
  Form,
  useActionData,
  useLoaderData,
  useNavigate,
} from "@remix-run/react";
import { workspaceAuthenticate as authenticate } from "../team/auth.server";
import { withWorkspaceAction } from "../team/activity.server";
import { readJsonField, writeJsonField } from "../team/catalog.server";
import { readConfig, fetchProductPrices } from "../models/addon-config.server";
import { emptyPacking, normalizePacking } from "../models/bundle-presentation";
import { PackingEditor } from "../components/PackingEditor";
import { useAppBridge } from "../team/bridge";
import prisma from "../db.server";
const productGid = (raw: string) =>
  /^\d+$/.test(raw) ? `gid://shopify/Product/${raw}` : "";
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request),
    id = productGid(new URL(request.url).searchParams.get("product") || "");
  if (!id)
    return json({
      product: null,
      variants: [] as { id: string; title: string }[],
      value: null as any,
      digest: null as string | null,
    });
  const [{ product }, { variants }, field] = await Promise.all([
    readConfig(admin, id),
    fetchProductPrices(admin, [id]),
    readJsonField(admin, id, "kb_packing"),
  ]);
  return json({
    product,
    variants: variants[id] || [],
    value: field.value,
    digest: field.digest,
  });
}
export const action = ({ request }: ActionFunctionArgs) =>
  withWorkspaceAction(request, async () => {
    const { admin, session } = await authenticate.admin(request),
      form = await request.formData(),
      id = productGid(String(form.get("product") || "")),
      variantId = String(form.get("variant") || "");
    if (!id) return { ok: false, error: "Select a product." };
    const { variants } = await fetchProductPrices(admin, [id]);
    if (
      variantId &&
      !(variants[id] || []).some((v) => v.id.split("/").pop() === variantId)
    )
      return {
        ok: false,
        error: "The variant does not belong to this product.",
      };
    let document;
    try {
      document = normalizePacking(
        JSON.parse(String(form.get("packing") || "")),
      );
    } catch {
      return { ok: false, error: "The packing list is invalid." };
    }
    let published = false;
    try {
      const { value, digest } = await readJsonField(admin, id, "kb_packing"),
        next = {
          version: 1,
          default: value?.default || emptyPacking(),
          variants: value?.variants || {},
        };
      if (String(form.get("digest") || "") !== (digest || ""))
        return {
          ok: false,
          error: "Another person changed this list. Reload before saving.",
        };
      if (variantId)
        next.variants = { ...next.variants, [variantId]: document };
      else next.default = document;
      await writeJsonField(admin, id, "kb_packing", next, digest);
      published = true;
      await prisma.productPacking.upsert({
        where: {
          shop_productId_variantId: {
            shop: session.shop,
            productId: id,
            variantId,
          },
        },
        create: {
          shop: session.shop,
          productId: id,
          variantId,
          valueJson: JSON.stringify(document),
        },
        update: { valueJson: JSON.stringify(document) },
      });
      return { ok: true, error: "" };
    } catch (error) {
      return {
        ok: false,
        partial: published,
        error: published
          ? "The packing list was saved, but its index could not be updated. Reload before retrying."
          : error instanceof Error
            ? error.message
            : "The list could not be saved.",
      };
    }
  });
export default function Packing() {
  const data = useLoaderData<typeof loader>(),
    result = useActionData<typeof action>(),
    navigate = useNavigate(),
    bridge = useAppBridge();
  async function choose() {
    const picked = await bridge.resourcePicker({
      type: "product",
      multiple: false,
      action: "select",
    });
    if (picked?.[0]) {
      navigate(`/app/packing?product=${picked[0].id.split("/").pop()}`);
    }
  }
  const source = data.product?.id || "";
  return (
    <main className="kb-team-page">
      <h1>Packing lists</h1>
      <p>
        Set the default or variant box contents. Bundle-specific contents are
        edited with the bundle. Existing product tabs remain in use until a list
        is enabled here.
      </p>
      <button type="button" onClick={choose}>
        Choose product
      </button>
      {data.product && <PackingForm key={source} data={data} result={result} />}
    </main>
  );
}
function PackingForm({ data, result }: { data: any; result: any }) {
  const [variant, setVariant] = useState(""),
    [document, setDocument] = useState(() =>
      normalizePacking(data.value?.default),
    ),
    [editingDigest, setEditingDigest] = useState(data.digest);
  useEffect(() => {
    if (result?.ok) setEditingDigest(data.digest);
  }, [result, data.digest]);
  return (
    <Form method="post">
      <h2>{data.product.title}</h2>
      <input type="hidden" name="intent" value="packing.save" />
      <input type="hidden" name="digest" value={editingDigest || ""} />
      <input
        type="hidden"
        name="product"
        value={data.product.id.split("/").pop()}
      />
      <input type="hidden" name="variant" value={variant} />
      <input type="hidden" name="packing" value={JSON.stringify(document)} />
      <p>
        <label>
          Applies to{" "}
          <select
            value={variant}
            onChange={(e) => {
              setVariant(e.target.value);
              setDocument(
                normalizePacking(
                  e.target.value
                    ? data.value?.variants?.[e.target.value]
                    : data.value?.default,
                ),
              );
            }}
          >
            <option value="">Product default</option>
            {data.variants.map((v: any) => (
              <option key={v.id} value={v.id.split("/").pop()}>
                {v.title}
              </option>
            ))}
          </select>
        </label>
      </p>
      <PackingEditor value={document} onChange={setDocument} />
      <p>
        <button>Save packing list</button>
      </p>
      {result && (
        <p role="status">{result.ok ? "Packing list saved." : result.error}</p>
      )}
    </Form>
  );
}
