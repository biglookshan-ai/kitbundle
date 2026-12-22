import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { rows, products } from "./catalog.server";
import { GiftSummary } from "./GiftSummary";
import type { Stage } from "./model";

function summary(
  code: string,
  clean = false,
  stage: Stage = "todo",
  heading?: string,
) {
  const row = rows.find((r) => products[r.id].code === code)!;
  return renderToStaticMarkup(
    createElement(GiftSummary, {
      row,
      products,
      facts: null,
      job: { stage },
      clean,
      heading,
    }),
  );
}
describe("staff migration comparison", () => {
  it("uses the public gift heading and distinguishes free items in previews", () => {
    const view = summary("PK3130");
    expect(view).toContain(
      'class="mg-gift-heading">Free gifts with purchase</b>',
    );
    expect(view).toContain('class="mg-piece free"');
    expect(view).toContain("mg-gift-amount");
    const custom = summary("PK3130", false, "todo", "Case <free> & strap");
    expect(custom).toContain("Case &lt;free&gt; &amp; strap");
    expect(custom).not.toContain("Free gifts with purchase");
  });
  it("keeps the paid kit separate from each free barcode", () => {
    const view = summary("PK2211");
    for (const code of ["535661", "534797", "535681", "533558"])
      expect(view).toContain(code + " × 1");
    expect(view).toContain("538797 × 2");
    for (const text of [
      "购物车预览",
      "Bundles.app · 保留组合",
      "KitBundle · Free Gift",
      "前台预览",
      "预计差额",
      "No thanks",
      "£0.00",
    ])
      expect(view).toContain(text);
    expect(view).not.toContain("付费");
    expect(summary("PK2036")).toContain("移除旧 PK");
    expect(summary("534721")).toContain("无旧 PK");
    expect(view).not.toContain("只移出下列赠品");
    expect(summary("PK2211", true, "prepared")).not.toContain("只移出下列赠品");
    expect(summary("PK2211", true, "done")).not.toContain("需要修改");
  });
  it("retains the original main barcode and keeps both retail pages separate", () => {
    const view = summary("534721", true);
    expect(view).toContain("534721 · 条码不变");
    expect(view).toContain("534794 × 1");
    expect(view).toContain("534795 × 1");
    expect(view).toContain("保留零售组合");
    expect(view).toContain("variant=40075616780367");
    expect(view).toContain("variant=40075606851663");
  });
  it("only describes the candidate as the main barcode once verified", () => {
    expect(summary("PK2036")).toContain("候选 Barcode · 533640");
    expect(summary("PK2036", true, "prepared")).toContain(
      "主品 Barcode · 533640",
    );
  });
});
