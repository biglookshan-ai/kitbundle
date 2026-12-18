import { json as jsonResponse, type LoaderFunctionArgs } from "@remix-run/node";
import {
  requireWorkspaceActor,
  workspaceEnabled,
  privateHeaders,
} from "../team/auth.server";
import { SEARCH_CATALOG, SELECTED_CATALOG } from "../team/catalog.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url),
    page = url.searchParams.get("page");
  if (workspaceEnabled())
    await requireWorkspaceActor(
      request,
      page === "gifts" ? "gifts" : page === "packing" ? "packing" : "offers",
      false,
    );
  // The requested picker can belong to any authorized editor page.
  const { unauthenticated, authenticate } = await import("../shopify.server");
  const { admin } = workspaceEnabled()
    ? await unauthenticated.admin("cinegearpro.myshopify.com")
    : await authenticate.admin(request);
  const collections = url.searchParams.get("type") === "collection";
  const json: any = await (
    await admin.graphql(SEARCH_CATALOG, {
      variables: {
        query: (url.searchParams.get("q") || "").slice(0, 150),
        collections,
        products: !collections,
      },
    })
  ).json();
  if (json.errors?.length)
    throw new Response("Product search is unavailable", { status: 502 });
  const ids = [...new Set(url.searchParams.getAll("id"))];
  if (
    ids.length > 100 ||
    ids.some(
      (id) =>
        !new RegExp(
          `^gid://shopify/${collections ? "Collection" : "Product"}/\\d+$`,
        ).test(id),
    )
  )
    throw new Response("Invalid selection", { status: 400 });
  const items = new Map<string, any>(
    (json.data?.[collections ? "collections" : "products"]?.nodes || []).map(
      (p: any) => [p.id, p],
    ),
  );
  // Variant details are fetched only for selected products, in bounded-cost batches.
  for (let offset = 0; offset < ids.length; offset += 5) {
    const selected: any = await (
      await admin.graphql(SELECTED_CATALOG, {
        variables: { ids: ids.slice(offset, offset + 5) },
      })
    ).json();
    if (selected.errors?.length || selected.data?.nodes?.some((p: any) => !p))
      throw new Response("Selected products could not be loaded", {
        status: 502,
      });
    for (const item of selected.data?.nodes || []) items.set(item.id, item);
  }
  return jsonResponse(
    {
      items: [...items.values()],
    },
    { headers: privateHeaders() },
  );
}
