export const SEARCH_CATALOG = `query WorkspaceCatalog($query: String!, $collections: Boolean!, $products: Boolean!) {
  products(first: 30, query: $query) @include(if: $products) { nodes {
    id title handle images(first: 1) { nodes { originalSrc: url } }
  } }
  collections(first: 30, query: $query) @include(if: $collections) { nodes { id title handle } }
}`;
export const SELECTED_CATALOG = `query WorkspaceSelectedCatalog($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Product { id title handle images(first: 1) { nodes { originalSrc: url } } variants(first: 100) { nodes { id title price } pageInfo { hasNextPage } } }
    ... on Collection { id title handle }
  }
}`;
export const PAID_CONTENTS = `query WorkspacePaidContents($ids: [ID!]!) {
  nodes(ids: $ids) { ... on ProductVariant {
    id product { id title handle giftOnly: metafield(namespace: "custom", key: "kb_gift_only") { value } }
    kit: metafield(namespace: "custom", key: "sdx_kit") { value }
    legacy: metafield(namespace: "bundles_app", key: "content") { value }
  } }
}`;
export const READ_PRESENTATION = `query WorkspacePresentation($id: ID!, $key: String!) {
  product(id: $id) { metafield(namespace: "custom", key: $key) { value compareDigest } }
}`;
export const WRITE_PRESENTATION = `mutation WorkspacePresentation($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { field message code } }
}`;
export type CatalogAdmin = {
  graphql: (query: string, options?: any) => Promise<any>;
};
export async function readJsonField(
  admin: CatalogAdmin,
  id: string,
  key: string,
) {
  const json = await (
    await admin.graphql(READ_PRESENTATION, { variables: { id, key } })
  ).json();
  if (json.errors?.length || !json.data?.product)
    throw Error("Unable to read product presentation.");
  const field = json.data.product.metafield;
  let value: any = null;
  try {
    value = JSON.parse(field?.value || "null");
  } catch {
    throw Error("The saved presentation is invalid. Review it before saving.");
  }
  return { value, digest: field?.compareDigest ?? null };
}
export async function writeJsonField(
  admin: CatalogAdmin,
  id: string,
  key: string,
  value: unknown,
  digest: string | null,
) {
  const json = await (
    await admin.graphql(WRITE_PRESENTATION, {
      variables: {
        metafields: [
          {
            ownerId: id,
            namespace: "custom",
            key,
            type: "json",
            value: JSON.stringify(value),
            compareDigest: digest,
          },
        ],
      },
    })
  ).json();
  if (
    json.errors?.length ||
    json.data?.metafieldsSet?.userErrors?.length ||
    !json.data?.metafieldsSet
  )
    throw Error(
      json.data?.metafieldsSet?.userErrors
        ?.map((e: any) => e.message)
        .join("; ") ||
        "Presentation could not be saved. Reload before retrying.",
    );
}
