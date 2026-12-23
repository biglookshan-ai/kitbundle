import { auditFor } from "../migration/audit.server";
import { checkPartAccess } from "../migration/gift-only.server";
import { checkContents, scanContents } from "../migration/contents.server";
import { useEffect } from "react";
import { drainQueue } from "../migration/queue.server";
import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import {
  useLoaderData,
  useRevalidator,
  useFetcher,
  useNavigate,
  useNavigation,
} from "@remix-run/react";
import {
  requireWorkspaceActor,
  privateHeaders,
  workspaceAuthenticate,
} from "../team/auth.server";
import { canAccess } from "../team/policy";
import { canCreateCampaign } from "../models/plan.server";
import {
  rows,
  products,
  inspect,
  scanCatalog,
} from "../migration/catalog.server";
import {
  progress,
  team,
  operate,
  messageFor,
} from "../migration/workflow.server";
import {
  withGifts,
  pendingCart,
  blank,
  shop,
  type Person,
  type Facts,
} from "../migration/model";
import { batchRows, batches, sameBatch } from "../migration/grouping";
import { Board } from "../migration/Board";
import styles from "../migration/board.css?url";
export const links = () => [{ rel: "stylesheet", href: styles }];
export async function loader({ request }: LoaderFunctionArgs) {
  const actor = await requireWorkspaceActor(request, "migration", false);
  const { admin, session } = await workspaceAuthenticate.admin(request);
  if (session.shop !== shop)
    throw new Response("Invalid workspace", { status: 403 });
  const id =
    new URL(request.url).searchParams.get("variant") ||
    batchRows(rows, batches[0].id)[0].id;
  const row = rows.find((x) => x.id === id);
  if (!row) throw new Response("Unknown variant", { status: 404 });
  const [latest, people, current] = await Promise.all([
    progress(),
    actor.role === "admin" ? team() : ([] as Person[]),
    progress(id),
  ]);
  let scan:
    | (Awaited<ReturnType<typeof scanCatalog>> & {
        contents: Awaited<ReturnType<typeof scanContents>>;
      })
    | null = null;
  let scanError = "";
  if (new URL(request.url).searchParams.get("scan") === "yes") {
    try {
      scan = {
        ...(await scanCatalog(admin)),
        contents: await scanContents(admin, latest),
      };
    } catch (e) {
      scanError = messageFor(e);
    }
  }
  const records = Object.fromEntries(
    rows.map((x) => {
      const v = latest[x.id] || blank();
      return [
        x.id,
        {
          version: v.version,
          stage: v.job.stage,
          owner: v.job.owner,
          skippedCart: v.job.skippedCart,
          queued: !!v.job.queue,
          cartPending: pendingCart(v.job),
          repair: v.job.repair && !pendingCart(v.job),
          result: v.job.result,
          campaign: v.job.campaign,
          selectedGifts: v.job.selectedGifts,
        },
      ];
    }),
  );
  const contents = await checkContents(admin, row, latest).catch(() => null);
  let facts: Facts | null = null,
    error = "";
  try {
    facts = await inspect(
      admin,
      withGifts(row, current[id]?.job.selectedGifts),
    );
  } catch (e) {
    error = messageFor(e);
  }
  return json(
    {
      actor: {
        id: actor.id,
        name: actor.name,
        admin: actor.role === "admin",
        edit: canAccess(actor, "migration", true),
        publish: canAccess(actor, "gifts", true),
        gifts: canAccess(actor, "gifts"),
      },
      scan,
      scanError,
      contents,
      people,
      rows,
      products,
      records,
      current: current[id] || blank(),
      id,
      facts,
      partError: facts ? await checkPartAccess(admin, facts, row) : "",
      error,
    },
    { headers: privateHeaders() },
  );
}
export async function action({ request }: ActionFunctionArgs) {
  const actor = await requireWorkspaceActor(request, "migration", true);
  const { admin, billing, session } =
    await workspaceAuthenticate.admin(request);
  if (session.shop !== shop || request.method !== "POST")
    throw new Response("Invalid workspace", { status: 403 });
  const form = await request.formData();
  const ids = form.getAll("id").map(String),
    versions = form.getAll("version").map(String);
  if (
    !ids.length ||
    ids.length !== versions.length ||
    new Set(ids).size !== ids.length ||
    ids.length > 20 ||
    ids.some((id) => !rows.find((r) => r.id === id)) ||
    (ids.length > 1 &&
      !["assign", "prepare"].includes(String(form.get("intent"))))
  )
    throw new Response("Invalid selection", { status: 400 });
  const selected = rows.filter((r) => ids.includes(r.id));
  if (!sameBatch(selected))
    return json(
      {
        results: ids.map((id) => ({
          id,
          ok: false,
          error: "不可跨批操作，请按主品类型分批处理",
        })),
        intent: String(form.get("intent")),
        token: Date.now(),
      },
      { headers: privateHeaders() },
    );
  const results = [];
  for (const [i, id] of ids.entries()) {
    try {
      const row = rows.find((r) => r.id === id)!;
      await operate({
        actor,
        admin,
        row,
        version: versions[i],
        form,
        gate: () => canCreateCampaign(billing, shop),
      });
      if (form.get("intent") === "enqueue") void drainQueue();
      results.push({ id, ok: true, error: "" });
    } catch (e) {
      const error = messageFor(e);
      await auditFor(actor, id)
        .reject(String(form.get("intent")), error)
        .catch(() =>
          console.error("[migration] failed to log blocked operation", id),
        );
      results.push({ id, ok: false, error });
    }
  }
  return json(
    { results, intent: String(form.get("intent")), token: Date.now() },
    { headers: privateHeaders() },
  );
}
export default function Migration() {
  const data = useLoaderData<typeof loader>(),
    audit = useFetcher<typeof loader>(),
    fetcher = useFetcher<typeof action>(),
    navigate = useNavigate(),
    nav = useNavigation();
  const { state, revalidate } = useRevalidator();
  const pending =
    !!data.current.job.queue ||
    Object.values(data.records).some((x) => x.queued);
  useEffect(() => {
    if (
      !pending ||
      state !== "idle" ||
      fetcher.state !== "idle" ||
      nav.state !== "idle"
    )
      return;
    const refresh = setTimeout(revalidate, 3500);
    return () => clearTimeout(refresh);
  }, [pending, state, revalidate, fetcher.state, nav.state]);
  return (
    <Board
      data={data}
      scan={audit.data?.scan ?? undefined}
      scanError={audit.data?.scanError}
      checkAll={() =>
        audit.load("/app/migration?variant=" + data.id + "&scan=yes")
      }
      scanning={audit.state !== "idle"}
      result={fetcher.data}
      busy={fetcher.state !== "idle" || nav.state !== "idle"}
      select={(id) =>
        navigate("/app/migration?variant=" + id, { preventScrollReset: true })
      }
      send={(form) => fetcher.submit(form, { method: "post" })}
    />
  );
}
