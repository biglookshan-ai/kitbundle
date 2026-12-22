import { json } from "@remix-run/node";
import type { LoaderFunctionArgs } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";
import prisma from "../db.server";
import { requireWorkspaceActor, privateHeaders } from "../team/auth.server";
export async function loader({ request }: LoaderFunctionArgs) {
  await requireWorkspaceActor(request, "history", false);
  const url = new URL(request.url),
    actor = url.searchParams.get("actor") || "",
    module = url.searchParams.get("module") || "",
    before = url.searchParams.get("before");
  const rows = await prisma.workspaceEvent.findMany({
    where: {
      shop: "cinegearpro.myshopify.com",
      ...(actor ? { actorId: actor } : {}),
      ...(module ? { module } : {}),
      ...(before && Number.isFinite(Date.parse(before))
        ? { createdAt: { lt: new Date(before) } }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });
  return json({ rows, actor, module }, { headers: privateHeaders() });
}
export default function History() {
  const { rows, actor, module } = useLoaderData<typeof loader>();
  return (
    <main className="kb-team-page">
      <h1>Operation history</h1>
      <p>
        Who changed a setting, when it was saved, and whether it completed. A
        pending entry needs review before retrying.
      </p>
      <Form>
        <label>
          Member ID <input name="actor" defaultValue={actor} />
        </label>
        <label>
          Module{" "}
          <select name="module" defaultValue={module}>
            <option value="">All</option>
            {["offers", "gifts", "migration", "packing", "management"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <button>Filter</button>
      </Form>
      <table>
        <thead>
          <tr>
            <th>When / who</th>
            <th>Operation</th>
            <th>Result</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                {new Date(row.createdAt).toLocaleString()}
                <br />
                {row.actorName}
              </td>
              <td>
                {row.module} · {row.action}
                <br />
                {row.target}
              </td>
              <td>{row.outcome}</td>
              <td>
                <details>
                  <summary>Saved changes</summary>
                  <pre>
                    {JSON.stringify(JSON.parse(row.detailJson), null, 2)}
                  </pre>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching operations.</p>}
      {rows.length === 100 && (
        <a
          href={`?actor=${encodeURIComponent(actor)}&module=${encodeURIComponent(module)}&before=${encodeURIComponent(rows.at(-1)!.createdAt)}`}
        >
          Older operations →
        </a>
      )}
    </main>
  );
}
