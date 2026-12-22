import type { HeadersFunction, LoaderFunctionArgs } from "@remix-run/node";
import { useEffect, type ReactNode } from "react";
import {
  Link,
  Outlet,
  useLoaderData,
  useNavigate,
  useRouteError,
  isRouteErrorResponse,
} from "@remix-run/react";
import { boundary } from "@shopify/shopify-app-remix/server";
import { WorkspaceBridge } from "../team/bridge";
import { canAccess } from "../team/policy";
import { NavMenu } from "@shopify/app-bridge-react";
import kbStyles from "../ui/kb.css?url";

import { BILLING_ENABLED } from "../shopify.server";
import {
  workspaceAuthenticate as authenticate,
  workspaceEnabled,
  requireWorkspaceActor,
  privateHeaders,
} from "../team/auth.server";

// Every admin page uses the kb kit (app/ui) — no Polaris CSS/JS is loaded.
export const links = () => [{ rel: "stylesheet", href: kbStyles }];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const team = workspaceEnabled();
  const actor = team ? await requireWorkspaceActor(request) : null;
  if (!team) await authenticate.admin(request);

  return {
    team,
    actor,
    apiKey: process.env.SHOPIFY_API_KEY || "",
    billingEnabled: BILLING_ENABLED,
  };
};

/**
 * What @shopify/shopify-app-remix's AppProvider does, minus the Polaris
 * provider it wraps (which would pull Polaris into every page): load App Bridge
 * and route its `shopify:navigate` events (NavMenu clicks) through Remix.
 */
function AppBridgeProvider({
  apiKey,
  children,
}: {
  apiKey: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  useEffect(() => {
    const onNavigate = (event: Event) => {
      const href = (event.target as HTMLElement | null)?.getAttribute("href");
      if (href) navigate(href);
    };
    addEventListener("shopify:navigate", onNavigate);
    return () => removeEventListener("shopify:navigate", onNavigate);
  }, [navigate]);
  return (
    <>
      <script
        src="https://cdn.shopify.com/shopifycloud/app-bridge.js"
        data-api-key={apiKey}
      />
      {children}
    </>
  );
}

export default function App() {
  const { apiKey, billingEnabled, team, actor } =
    useLoaderData<typeof loader>();

  if (team && actor)
    return (
      <WorkspaceBridge>
        <header className="kb-team-header">
          <strong>KitBundle</strong>
          <nav>
            {(
              [
                ["/app", "Products", "offers"],
                ["/app/bundles", "Bundles", "offers"],
                ["/app/gifts", "Free gifts", "gifts"],
                ["/app/migration", "赠品转换", "migration"],
                ["/app/packing", "Packing lists", "packing"],
                ["/app/history", "History", "history"],
                ["/app/notifications", "Notifications", "notifications"],
                ["/app/management", "Management", "management"],
              ] as const
            )
              .filter(([, , page]) => canAccess(actor, page))
              .map(([path, label]) => (
                <Link key={path} to={path}>
                  {label}
                </Link>
              ))}
            <Link to="/app/guide">使用手册</Link>
          </nav>
          <span>{actor.name}</span>
          <form method="post" action="/staff-logout">
            <button className="kb-btn">Sign out</button>
          </form>
        </header>
        <Outlet />
      </WorkspaceBridge>
    );
  return (
    <AppBridgeProvider apiKey={apiKey}>
      <NavMenu>
        <Link to="/app" rel="home">
          Dashboard
        </Link>
        <Link to="/app/products">Products</Link>
        <Link to="/app/bundles">Bundles</Link>
        <Link to="/app/addons">Add-ons</Link>
        <Link to="/app/gifts">Free gifts</Link>
        <Link to="/app/settings">Settings</Link>
        <Link to="/app/guide">使用手册</Link>
        {billingEnabled ? <Link to="/app/plan">Plan</Link> : null}
      </NavMenu>
      <Outlet />
    </AppBridgeProvider>
  );
}

// Shopify needs Remix to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  const error = useRouteError();
  if (
    isRouteErrorResponse(error) &&
    [403, 503].includes(error.status) &&
    typeof error.data === "string" &&
    /Lark|permission|administrator|workspace|history|operation/i.test(
      error.data,
    )
  )
    return (
      <main
        style={{
          maxWidth: 640,
          margin: "12vh auto",
          padding: 32,
          fontFamily: "system-ui",
        }}
      >
        <h1>
          {error.status === 403
            ? "KitBundle access"
            : "Please review this operation"}
        </h1>
        <p>{error.data}</p>
        <p>
          <a href="/app">Return to the workspace</a>
        </p>
        <form method="post" action="/staff-logout">
          <button>Sign out</button>
        </form>
      </main>
    );
  return boundary.error(error);
}

export const headers: HeadersFunction = (headersArgs) => {
  const headers = new Headers(boundary.headers(headersArgs));
  if (workspaceEnabled()) {
    Object.entries(privateHeaders()).forEach(([key, value]) =>
      headers.set(key, value),
    );
    headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  }
  return headers;
};
