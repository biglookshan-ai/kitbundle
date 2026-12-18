import { createHash, randomBytes } from "node:crypto";
import { redirect } from "@remix-run/node";
import prisma from "../db.server";
import {
  canAccess,
  pageForPath,
  parsePages,
  safeReturnPath,
  type WorkspaceActor,
  type WorkspacePage,
} from "./policy";

const broker = "https://promotion-cgp-dzvz8efs.sealosgzg.site/auth/kitbundle";
const shop = "cinegearpro.myshopify.com";
const sid = "__Host-kb_team",
  nonce = "__Host-kb_login",
  back = "__Host-kb_back";
const valid = (s: unknown): s is string =>
  typeof s === "string" && /^[\w-]{43}$/.test(s);
export const workspaceEnabled = () => process.env.KITBUNDLE_TEAM_MODE === "on";
export const privateHeaders = () => ({
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
});
function read(req: Request, name: string) {
  return (
    req.headers
      .get("cookie")
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(name + "="))
      ?.slice(name.length + 1) || ""
  );
}
function cookie(name: string, value: string, seconds: number) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}
function go(path: string, values: string[] = []) {
  const headers = new Headers(privateHeaders());
  values.forEach((value) => headers.append("Set-Cookie", value));
  return redirect(path, { status: 303, headers });
}
export function checkWorkspaceOrigin(request: Request) {
  const configured =
    process.env.KITBUNDLE_SITE_ORIGIN || process.env.SHOPIFY_APP_URL;
  let expected = "";
  try {
    expected = new URL(configured || "").origin;
  } catch {
    /* no fallback to an untrusted Host */
  }
  if (!expected || request.headers.get("origin") !== expected)
    throw new Response("Invalid request origin", {
      status: 403,
      headers: privateHeaders(),
    });
}
async function brokerCall(
  op: "exchange" | "member" | "logout",
  token = "",
  body: Record<string, string> = {},
) {
  try {
    const response = await fetch(`${broker}/${op}`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw Error();
    return response.status === 204 ? {} : await response.json();
  } catch {
    throw new Response(
      "Lark identity service is temporarily unavailable. Please retry.",
      { status: 503, headers: privateHeaders() },
    );
  }
}
export function startWorkspaceLogin(request: Request) {
  if (!workspaceEnabled())
    throw new Response("Team workspace is not enabled", { status: 503 });
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const next = safeReturnPath(new URL(request.url).searchParams.get("next"));
  return go(`${broker}/start?challenge=${challenge}`, [
    cookie(nonce, verifier, 600),
    cookie(back, encodeURIComponent(next), 600),
  ]);
}
export async function finishWorkspaceLogin(request: Request) {
  if (!workspaceEnabled())
    throw new Response("Team workspace is not enabled", { status: 503 });
  const code = new URL(request.url).searchParams.get("code"),
    verifier = read(request, nonce);
  const data =
    valid(code) && valid(verifier)
      ? await brokerCall("exchange", "", { code, verifier })
      : null;
  const clear = [cookie(nonce, "", 0), cookie(back, "", 0)];
  if (!valid(data?.token)) return go("/staff-login?error=expired", clear);
  let next = "/app";
  try {
    next = safeReturnPath(decodeURIComponent(read(request, back)));
  } catch {
    /* default */
  }
  return go(next, [...clear, cookie(sid, data.token, 43200)]);
}
export async function signOutWorkspace(request: Request) {
  checkWorkspaceOrigin(request);
  const token = read(request, sid);
  if (valid(token)) await brokerCall("logout", token).catch(() => null);
  return go("/staff-login", [
    cookie(sid, "", 0),
    cookie(nonce, "", 0),
    cookie(back, "", 0),
  ]);
}
const actors = new WeakMap<Request, Promise<WorkspaceActor>>();
async function identify(request: Request): Promise<WorkspaceActor> {
  const token = read(request, sid);
  if (!valid(token))
    throw go(
      `/staff-login?next=${encodeURIComponent(safeReturnPath(new URL(request.url).pathname + new URL(request.url).search))}`,
    );
  const person = await brokerCall("member", token);
  if (
    !person ||
    typeof person.id !== "string" ||
    !person.id ||
    typeof person.name !== "string" ||
    typeof person.admin !== "boolean"
  )
    throw go("/staff-login?error=expired", [cookie(sid, "", 0)]);
  const member = await prisma.workspaceMember.upsert({
    where: { shop_larkId: { shop, larkId: person.id } },
    create: {
      shop,
      larkId: person.id,
      name: person.name,
      avatar: person.avatar || "",
      role: person.admin ? "admin" : "pending",
    },
    update: { name: person.name, avatar: person.avatar || "" },
  });
  const role = member.role; // Lark controls membership; KitBundle administrators control the local role.
  return {
    id: person.id,
    name: person.name,
    avatar: member.avatar,
    role: role as WorkspaceActor["role"],
    pages: parsePages(member.pagesJson),
  };
}
function requestPage(request: Request) {
  const url = new URL(request.url);
  if (url.pathname === "/app/resources")
    return url.searchParams.get("page") === "packing"
      ? "packing"
      : url.searchParams.get("page") === "gifts"
        ? "gifts"
        : "offers";
  return pageForPath(url.pathname);
}
export async function requireWorkspaceActor(
  request: Request,
  page = requestPage(request),
  write = !["GET", "HEAD"].includes(request.method),
) {
  if (!workspaceEnabled())
    throw new Response("Team workspace is not enabled", {
      status: 503,
      headers: privateHeaders(),
    });
  if (write) checkWorkspaceOrigin(request);
  let promise = actors.get(request);
  if (!promise) {
    promise = identify(request);
    actors.set(request, promise);
  }
  const actor = await promise;
  if (
    !write &&
    new URL(request.url).pathname === "/app" &&
    !canAccess(actor, "offers")
  ) {
    const target = actor.pages.find((p) => canAccess(actor, p));
    if (target)
      throw go(`/app/${target === "management" ? "management" : target}`);
  }
  if (!canAccess(actor, page as WorkspacePage | "guide", write))
    throw new Response(
      actor.role === "pending"
        ? "Your Lark account is signed in. Ask an administrator to enable KitBundle access."
        : "You do not have permission for this operation.",
      { status: 403, headers: privateHeaders() },
    );
  return actor;
}
/** All legacy admin pages use this too, so Shopify authentication cannot bypass Lark. */
export const workspaceAuthenticate = {
  admin: async (request: Request) => {
    const { authenticate, unauthenticated } = await import("../shopify.server");
    if (!workspaceEnabled()) return authenticate.admin(request);
    const actor = await requireWorkspaceActor(request);
    const context = await unauthenticated.admin(shop);
    const admin = {
      ...context.admin,
      graphql: async (query: string, options?: any) => {
        if (
          /\bmutation\b/.test(query) &&
          ["GET", "HEAD"].includes(request.method)
        )
          throw new Response("Changes require an explicit save action.", {
            status: 405,
          });
        return context.admin.graphql(query, options);
      },
    };
    return {
      ...context,
      admin,
      session: { shop },
      actor,
      billing: { check: async () => ({ hasActivePayment: false }) },
    } as unknown as Awaited<ReturnType<typeof authenticate.admin>>;
  },
};
