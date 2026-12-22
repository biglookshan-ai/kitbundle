export const WORKSPACE_PAGES = [
  "offers",
  "gifts",
  "packing",
  "migration",
  "history",
  "notifications",
  "management",
] as const;
export type WorkspacePage = (typeof WORKSPACE_PAGES)[number];
export type WorkspaceRole =
  | "pending"
  | "viewer"
  | "editor"
  | "admin"
  | "disabled";
export type WorkspaceActor = {
  id: string;
  name: string;
  avatar: string;
  role: WorkspaceRole;
  pages: WorkspacePage[];
};
export function pageForPath(path: string): WorkspacePage | "guide" {
  if (/^\/app\/migration(\/|$)/.test(path)) return "migration";
  if (path === "/app/guide" || path === "/app/guide.md") return "guide";
  if (/^\/app\/(settings|management|discount|plan)(\/|$)/.test(path))
    return "management";
  if (/^\/app\/history(\/|$)/.test(path)) return "history";
  if (/^\/app\/notifications(\/|$)/.test(path)) return "notifications";
  if (/^\/app\/packing(\/|$)/.test(path)) return "packing";
  if (/^\/app\/gifts(\/|$)/.test(path)) return "gifts";
  return "offers";
}
export function canAccess(
  actor: WorkspaceActor,
  page: WorkspacePage | "guide",
  write = false,
): boolean {
  if (actor.role === "pending" || actor.role === "disabled") return false;
  if (page === "guide")
    return !write && ["viewer", "editor", "admin"].includes(actor.role);
  if (actor.role === "admin") return true;
  if (page === "management" || !actor.pages.includes(page)) return false;
  // Reading / acknowledging your own notifications is available to viewers.
  return !write || actor.role === "editor" || page === "notifications";
}
export function parsePages(raw: string): WorkspacePage[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value)
      ? WORKSPACE_PAGES.filter((p) => p !== "management" && value.includes(p))
      : [];
  } catch {
    return [];
  }
}
export const safeReturnPath = (raw: string | null) =>
  raw && /^\/app(?:\/|\?|$)/.test(raw) && !/[\\\r\n\t]/.test(raw)
    ? raw.slice(0, 1000)
    : "/app";
