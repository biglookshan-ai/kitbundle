import type { LoaderFunctionArgs } from "@remix-run/node";
import content from "../content/user-guide.json";
import type { Guide } from "../content/user-guide.types";
import {
  privateHeaders,
  requireWorkspaceActor,
  workspaceAuthenticate,
  workspaceEnabled,
} from "../team/auth.server";

// A resource route returns the file directly, without rendering the app document.
export async function loader({ request }: LoaderFunctionArgs) {
  if (workspaceEnabled()) await requireWorkspaceActor(request);
  else await workspaceAuthenticate.admin(request);
  const guide = content as Guide;
  const lines = ["# " + guide.title, "", guide.edition, "", guide.intro, ""];
  for (const section of guide.sections) {
    lines.push("## " + section.title, "");
    for (const block of section.blocks) {
      if (block.type === "paragraph") lines.push(block.text || "", "");
      if (block.type === "note")
        lines.push("> **" + block.title + "**", "> " + block.text, "");
      if (["list", "steps"].includes(block.type))
        lines.push(
          ...(block.items || []).map(
            (item, index) =>
              (block.type === "steps" ? `${index + 1}. ` : "- ") + item,
          ),
          "",
        );
      if (block.type === "table")
        lines.push(
          "| " + block.headers?.join(" | ") + " |",
          "| " + block.headers?.map(() => "---").join(" | ") + " |",
          ...(block.rows || []).map((row) => "| " + row.join(" | ") + " |"),
          "",
        );
    }
  }
  return new Response(lines.join("\n"), {
    headers: {
      ...privateHeaders(),
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="KitBundle-Guide-20261218.md"',
    },
  });
}
