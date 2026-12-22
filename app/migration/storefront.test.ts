import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, it, expect } from "vitest";
import { campId } from "./model";
const asset = readFileSync(
  new URL("../../extensions/addon-block/assets/addon-save.js", import.meta.url),
  "utf8",
);
const helper = asset.slice(
  asset.indexOf("function migratedGiftVariant("),
  asset.indexOf("function firstAvailable(data)"),
);
const select = asset.slice(
  asset.indexOf("var gcampInc = ", asset.indexOf("if (!it._giftCampId)")),
  asset.indexOf("it.id = v && v.id;"),
);
const code = helper + "\n" + select + "\nv.id";
const set = { id: 40075616780367, available: true };
const gift = { id: 40075607015503, available: true };
function add(
  variants: (typeof gift)[],
  ids = [String(gift.id)],
  id = campId("39783354269775"),
  choice?: number,
) {
  return runInNewContext(code, {
    data: { id: 123, variants },
    it: { handle: "skirt", _giftCampId: id },
    giftCampaigns: [
      {
        id,
        giftHandles: ["skirt"],
        giftIds: ["123"],
        giftVariants: { "123": ids },
      },
    ],
    giftVariantChoice: { [id + "|skirt"]: choice },
    firstAvailable: () => set,
  });
}
describe("storefront Free Gift add", () => {
  it("ignores an uninitialized or stale picker and never adds the retail set", () => {
    expect(add([set, gift])).toBe(gift.id);
    expect(add([set, gift], undefined, undefined, set.id)).toBe(gift.id);
    expect(() => add([set])).toThrow(/Nothing has been added/);
    expect(() => add([set, { ...gift, available: false }])).toThrow(
      /Nothing has been added/,
    );
    expect(() => add([set, gift], [])).toThrow(/Nothing has been added/);
    expect(() => add([set, gift], [String(set.id), String(gift.id)])).toThrow(
      /Nothing has been added/,
    );
  });
  it("keeps other campaigns' original selection behavior", () => {
    expect(add([set, gift], [], "other")).toBe(set.id);
    expect(add([set, gift], [], "other", gift.id)).toBe(gift.id);
  });
});
