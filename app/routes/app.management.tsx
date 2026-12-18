import { json } from "@remix-run/node";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, Link, useLoaderData, useActionData } from "@remix-run/react";
import prisma from "../db.server";
import { requireWorkspaceActor, privateHeaders } from "../team/auth.server";
import {
  withWorkspaceAction,
  notificationRules,
} from "../team/activity.server";
import { normalizeRules, NOTICE_KINDS } from "../team/notice-policy";
import { WORKSPACE_PAGES, parsePages } from "../team/policy";
const shop = "cinegearpro.myshopify.com";
export async function loader({ request }: LoaderFunctionArgs) {
  const actor = await requireWorkspaceActor(request, "management", false);
  return json(
    {
      actor,
      members: await prisma.workspaceMember.findMany({
        where: { shop },
        orderBy: { name: "asc" },
      }),
      rules: await notificationRules(shop),
    },
    { headers: privateHeaders() },
  );
}
export const action = ({ request }: ActionFunctionArgs) =>
  withWorkspaceAction(request, async () => {
    const actor = await requireWorkspaceActor(request, "management", true),
      form = await request.formData();
    if (form.get("intent") === "member") {
      const id = String(form.get("id")),
        role = String(form.get("role")),
        member = await prisma.workspaceMember.findFirst({
          where: { id, shop },
        });
      if (
        !member ||
        !["pending", "viewer", "editor", "admin", "disabled"].includes(role)
      )
        return { ok: false, error: "Choose a valid member and role." };
      if (member.larkId === actor.id)
        return {
          ok: false,
          error: "Ask another administrator to change your own access.",
        };
      const pages = WORKSPACE_PAGES.filter(
        (p) => p !== "management" && form.getAll("page").includes(p),
      );
      await prisma.workspaceMember.update({
        where: { id },
        data: { role, pagesJson: JSON.stringify(pages) },
      });
    } else if (form.get("intent") === "rules") {
      const raw = Object.fromEntries(
        NOTICE_KINDS.map((kind) => [
          kind,
          {
            enabled: form.has(`${kind}.enabled`),
            level: form.get(`${kind}.level`),
            audience: form.get(`${kind}.audience`),
          },
        ]),
      );
      const rulesJson = JSON.stringify(normalizeRules(raw));
      await prisma.workspaceSettings.upsert({
        where: { shop },
        create: { shop, rulesJson },
        update: { rulesJson },
      });
    } else return { ok: false, error: "Unknown operation." };
    return { ok: true, error: "" };
  });
export default function Management() {
  const { actor, members, rules } = useLoaderData<typeof loader>(),
    result = useActionData<typeof action>();
  return (
    <main className="kb-team-page">
      <h1>Management settings</h1>
      <p>
        Active company members sign in with Lark. New members wait for access
        here. Company administrators can manage KitBundle access.
      </p>
      {result && <p role="status">{result.ok ? "Saved" : result.error}</p>}
      <h2>Members & permissions</h2>
      {members.map((m) => (
        <Form method="post" className="kb-team-card" key={m.id}>
          <input type="hidden" name="intent" value="member" />
          <input type="hidden" name="id" value={m.id} />
          <strong>{m.name}</strong> <small>{m.larkId}</small>
          <p>
            <select
              name="role"
              defaultValue={m.role}
              disabled={m.larkId === actor.id}
            >
              {["pending", "viewer", "editor", "admin", "disabled"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </p>
          {WORKSPACE_PAGES.filter((p) => p !== "management").map((p) => (
            <label key={p}>
              <input
                type="checkbox"
                name="page"
                value={p}
                defaultChecked={parsePages(m.pagesJson).includes(p)}
                disabled={m.larkId === actor.id}
              />
              {p}
            </label>
          ))}
          <p>
            <button disabled={m.larkId === actor.id}>Save access</button>
          </p>
        </Form>
      ))}
      <h2>Notification rules</h2>
      <Form method="post">
        <input type="hidden" name="intent" value="rules" />
        {NOTICE_KINDS.map((kind) => (
          <section key={kind}>
            <strong>{ {
              "offers.saved": "Bundle and add-on changes",
              "gifts.saved": "Gift campaign changes",
              "packing.saved": "Packing list changes",
              "sync.failed": "Gift synchronization failures",
              "access.changed": "Member access and settings changes",
              "system.failed": "System failures",
            }[kind] }</strong>
            <p>
              <label>
                <input
                  type="checkbox"
                  name={`${kind}.enabled`}
                  defaultChecked={rules[kind].enabled}
                />
                Enabled
              </label>
              <select name={`${kind}.level`} defaultValue={rules[kind].level}>
                {["info", "warning", "urgent"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>{" "}
              <select
                name={`${kind}.audience`}
                defaultValue={rules[kind].audience}
              >
                <option value="all">
                  All members with notification access
                </option>
                <option value="admins">Administrators</option>
              </select>
            </p>
            {kind.endsWith("failed") && (
              <small>Failure notifications remain enabled.</small>
            )}
          </section>
        ))}
        <button>Save notification rules</button>
      </Form>
      <p>
        <Link to="/app/settings">Shopify integration settings →</Link>
      </p>
    </main>
  );
}
