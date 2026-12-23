import { describe, it, expect } from "vitest";
import { rows, products } from "./catalog.server";
import { summarize } from "./records.server";
const byCode = (value: string) =>
  rows.find((r) => products[r.id].code === value)!;
const row = byCode("PK3130"),
  second = byCode("PK3131"),
  single = byCode("PK2036");
function fixture(r = row) {
  const main = products[r.id];
  const before = {
    at: "t0",
    products: { [r.id]: { ...main, old: [...r.paid, ...r.free] } },
  };
  const ready = { at: "t1", products: { [r.id]: { ...main, old: r.paid } } };
  return {
    stage: "done",
    before,
    ready,
    draft: {},
    receipts: [
      { phase: "yes", n: 1, total: 200 },
      { phase: "no", n: 1, total: 200 },
    ],
  };
}
function event(
  action: string,
  detail: object,
  r = row,
  outcome = "succeeded",
  module = "migration",
) {
  return {
    action,
    module,
    outcome,
    createdAt: new Date(),
    target: "/app/migration?variant=" + r.id,
    actorName: "staff",
    title: action,
    detailJson: JSON.stringify(detail),
  };
}
describe("conversion evidence", () => {
  it("counts a variant once, preserves old failures and clears resolved flags", () => {
    const job = fixture();
    const [r] = summarize([
      event(
        "finish",
        { job: { ...job, stage: "active" }, message: "限流" },
        row,
        "failed",
      ),
      event("finish", { job }),
      event("result", { job }),
    ]);
    expect(r.panel).toBe("basic");
    expect(r.cart).toContain("通过");
    expect(r.reasons).toEqual([]);
    expect(r.timeline[2].lines).toContain("限流");
    expect(r.observed).toContain("534593 × 1");
    expect(r.gifts).toBe("534593 × 1");
  });
  it("keeps a completed conversion with a description warning in review", () => {
    const [r] = summarize([
      event("finish", {
        job: {
          ...fixture(),
          contentsResult: { state: "review", message: "人工核对" },
          skippedCart: true,
        },
      }),
    ]);
    expect(r.done).toBe(true);
    expect(r.cart).toBe("缺货未测");
    expect(r.reasons).toEqual(["人工核对"]);
  });
  it("does not infer a barcode write from a target, unverified or mismatched identity", () => {
    const job = fixture(single);
    const [target] = summarize([
      event(
        "prepare",
        { job: { ...job, stage: "prepared", ready: undefined } },
        single,
      ),
    ]);
    expect(target.flags).not.toContain("条码变更");
    job.ready.products[single.id].code = "533640";
    const [changed] = summarize([event("finish", { job }, single)]);
    expect(changed.changes.join()).toContain("PK2036 → 533640");
    expect(changed.panel).toBe("product");
    job.ready.products[single.id].product = "other";
    const [unknown] = summarize([event("finish", { job }, single)]);
    expect(unknown.flags).not.toContain("条码变更");
    expect(unknown.reasons.length).toBe(1);
  });
  it("keeps verified barcode observations even when subsequent validation fails", () => {
    const [r] = summarize([
      event(
        "barcode",
        { observed: { old: "PK2036", next: "533640" } },
        single,
        "succeeded",
        "migration-audit",
      ),
      event(
        "result",
        { job: { stage: "prepared" }, message: "待核对" },
        single,
        "failed",
      ),
    ]);
    expect(r.flags).toContain("条码变更");
    expect(r.done).toBe(false);
    expect(r.reasons).toContain("待核对");
  });
  it("counts historical updates even after a later no-op check", () => {
    const [r] = summarize([
      event("contents", {
        job: {
          ...fixture(),
          contentsResult: { state: "updated", message: "已补全" },
        },
      }),
      event("contents", {
        job: {
          ...fixture(),
          contentsResult: { state: "checked", message: "已核实" },
        },
      }),
    ]);
    expect(r.flags).toContain("商品清单");
    expect(r.panel).toBe("product");
  });
  it("attributes a confirmed shared list to its actual sibling scope only", () => {
    const list = summarize([
      event("finish", { job: fixture() }),
      event("finish", { job: fixture(second) }, second),
      event(
        "contents",
        {
          change: {
            kind: "contents",
            affected: [row.id, second.id, single.id],
            codes: ["534593"],
            lines: ["旧 → 新"],
          },
        },
        row,
        "succeeded",
        "migration-audit",
      ),
    ]);
    expect(list).toHaveLength(2);
    expect(list.every((r) => r.flags.includes("商品清单"))).toBe(true);
  });
  it("does not count a rolled back or unconfirmed publication as live", () => {
    const change = {
      kind: "gift",
      codes: ["538797"],
      lines: [],
      partialProtection: true,
    };
    const [r] = summarize([
      event(
        "gift",
        { change, message: "已退回草稿" },
        byCode("PK2211"),
        "partial",
        "migration-audit",
      ),
    ]);
    expect(r.flags).toContain("单卖保护");
    expect(r.flags).not.toContain("前台上架");
    expect(r.reasons.join()).toContain("已退回草稿");
  });
  it("keeps the first publication separate from a later use of the same part", () => {
    const change = {
      kind: "gift",
      codes: ["538797"],
      lines: [],
      verified: true,
    };
    const a = byCode("PK2211"),
      b = byCode("PK2213");
    const list = summarize([
      event("gift", { change }, a, "succeeded", "migration-audit"),
      event("finish", { job: fixture(a) }, a),
      event("finish", { job: fixture(b) }, b),
    ]);
    expect(
      list.filter((r) => r.flags.includes("前台上架")).map((r) => r.code),
    ).toEqual(["PK2211"]);
  });
});
