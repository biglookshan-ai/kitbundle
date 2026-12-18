export const NOTICE_KINDS = [
  "offers.saved",
  "gifts.saved",
  "packing.saved",
  "sync.failed",
  "access.changed",
  "system.failed",
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export type NoticeRule = {
  enabled: boolean;
  level: "info" | "warning" | "urgent";
  audience: "all" | "admins";
};
export const defaultRules = (): Record<NoticeKind, NoticeRule> =>
  Object.fromEntries(
    NOTICE_KINDS.map((kind) => [
      kind,
      {
        enabled: true,
        level: kind.endsWith("failed") ? "urgent" : "info",
        audience: kind === "access.changed" ? "admins" : "all",
      },
    ]),
  ) as Record<NoticeKind, NoticeRule>;
export function normalizeRules(raw: unknown) {
  const rules = defaultRules();
  const value =
    raw && typeof raw === "object"
      ? (raw as Record<string, Partial<NoticeRule>>)
      : {};
  for (const kind of NOTICE_KINDS) {
    const v = value[kind];
    if (!v) continue;
    rules[kind] = {
      enabled: v.enabled !== false,
      level: ["info", "warning", "urgent"].includes(String(v.level))
        ? (v.level as NoticeRule["level"])
        : rules[kind].level,
      audience: v.audience === "admins" ? "admins" : "all",
    };
  }
  // Failures remain visible to administrators even when routine notices are muted.
  rules["system.failed"].enabled = true;
  rules["sync.failed"].enabled = true;
  return rules;
}
