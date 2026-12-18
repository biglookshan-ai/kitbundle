import { json } from "@remix-run/node";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";
import prisma from "../db.server";
import { requireWorkspaceActor, privateHeaders } from "../team/auth.server";
import {
  withWorkspaceAction,
  notificationRules,
  type NoticeKind,
} from "../team/activity.server";
const shop = "cinegearpro.myshopify.com";
export async function loader({ request }: LoaderFunctionArgs) {
  const actor = await requireWorkspaceActor(request, "notifications", false),
    rules = await notificationRules(shop);
  const kinds = Object.entries(rules)
    .filter(([, rule]) => rule.audience === "all" || actor.role === "admin")
    .map(([kind]) => kind);
  const [recent, urgent, receipts] = await Promise.all([
    prisma.workspaceNotice.findMany({
      where: { shop, kind: { in: kinds } },
      orderBy: [{ resolved: "asc" }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.workspaceNotice.findMany({
      where: { shop, kind: { in: kinds }, level: "urgent", resolved: false },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.workspaceReceipt.findMany({
      where: { shop, larkId: actor.id },
      select: { noticeId: true },
    }),
  ]);
  const rows = [
    ...new Map([...urgent, ...recent].map((n) => [n.id, n])).values(),
  ];
  return json(
    {
      rows,
      read: receipts.map((r) => r.noticeId),
      admin: actor.role === "admin",
    },
    { headers: privateHeaders() },
  );
}
export const action = ({ request }: ActionFunctionArgs) =>
  withWorkspaceAction(request, async () => {
    const actor = await requireWorkspaceActor(request, "notifications", true),
      form = await request.formData(),
      id = String(form.get("id") || ""),
      intent = form.get("intent");
    const notice = await prisma.workspaceNotice.findFirst({
        where: { shop, id },
      }),
      rules = await notificationRules(shop);
    if (
      !notice ||
      (rules[notice.kind as NoticeKind]?.audience !== "all" &&
        actor.role !== "admin")
    )
      throw new Response("Notification not found", { status: 404 });
    if (intent === "resolve") {
      if (actor.role !== "admin")
        throw new Response("Administrator access required", { status: 403 });
      await prisma.workspaceNotice.update({
        where: { id },
        data: { resolved: true },
      });
    } else
      await prisma.workspaceReceipt.upsert({
        where: { noticeId_larkId: { noticeId: id, larkId: actor.id } },
        create: { noticeId: id, larkId: actor.id, shop },
        update: { readAt: new Date() },
      });
    return { ok: true };
  });
export default function Notices() {
  const { rows, read, admin } = useLoaderData<typeof loader>();
  const ordered = [...rows].sort(
    (a, b) =>
      Number(b.level === "urgent" && !b.resolved) -
      Number(a.level === "urgent" && !a.resolved),
  );
  return (
    <main className="kb-team-page">
      <h1>Notification center</h1>
      <p>
        {rows.filter((n) => !read.includes(n.id)).length} unread · Urgent issues
        stay at the top until resolved.
      </p>
      {ordered.map((n) => (
        <section
          key={n.id}
          style={{
            borderLeft: `5px solid ${n.level === "urgent" ? "#b42318" : n.level === "warning" ? "#d99a00" : "#2b44ff"}`,
          }}
        >
          <small>
            {n.level.toUpperCase()} ·{" "}
            {n.resolved ? "Resolved" : read.includes(n.id) ? "Read" : "Unread"}{" "}
            · {new Date(n.createdAt).toLocaleString()}
          </small>
          <h2>{n.title}</h2>
          <p>{n.body}</p>
          <a href={n.path}>Open item</a>
          <Form method="post" style={{ display: "inline", marginLeft: 16 }}>
            <input type="hidden" name="id" value={n.id} />
            {!read.includes(n.id) && (
              <button name="intent" value="read">
                Mark read
              </button>
            )}
            {admin && !n.resolved && (
              <button name="intent" value="resolve">
                Resolve
              </button>
            )}
          </Form>
        </section>
      ))}
      {!rows.length && <p>No notifications yet.</p>}
    </main>
  );
}
