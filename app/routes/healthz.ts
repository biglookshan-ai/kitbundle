import { json } from "@remix-run/node";
export const loader = () =>
  json(
    {
      ok: true,
      build: process.env.APP_BUILD || "",
      team: process.env.KITBUNDLE_TEAM_MODE === "on",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
