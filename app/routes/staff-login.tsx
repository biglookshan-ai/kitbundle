import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { privateHeaders, workspaceEnabled } from "../team/auth.server";
import { safeReturnPath } from "../team/policy";
export function loader({ request }: LoaderFunctionArgs) {
  const reason = new URL(request.url).searchParams.get("error");
  const error =
    reason === "denied"
      ? "Your company account has not been enabled. Contact your administrator."
      : reason === "expired"
        ? "This sign-in link expired. Please sign in again."
        : reason === "busy"
          ? "The sign-in service is busy. Please retry."
          : reason === "cancelled"
            ? "Sign-in was cancelled."
            : "";
  return json(
    {
      error,
      enabled: workspaceEnabled(),
      next: safeReturnPath(new URL(request.url).searchParams.get("next")),
    },
    { headers: privateHeaders() },
  );
}
export default function Login() {
  const { enabled, next, error } = useLoaderData<typeof loader>();
  return (
    <main
      style={{
        maxWidth: 480,
        margin: "12vh auto",
        fontFamily: "system-ui",
        padding: 32,
      }}
    >
      <p>CINEGEARPRO</p>
      <h1>KitBundle</h1>
      {error && <p role="alert">{error}</p>}
      <p>
        Use your company Lark account to manage bundles, gifts and packing
        lists.
      </p>
      {enabled ? (
        <a href={`/staff-start?next=${encodeURIComponent(next)}`}>
          Continue with Lark →
        </a>
      ) : (
        <p>Team access has not been enabled by the administrator.</p>
      )}
    </main>
  );
}
