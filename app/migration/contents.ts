import { shape, type Product, type Row } from "./model";
import { targetCode } from "./grouping";

type Catalog = Record<string, Product>;
export type Description = {
  id: string;
  descriptionHtml: string;
  variantsCount: { count: number };
};
export type ContentsKind = "ok" | "label" | "missing" | "review";
export const contentsText = {
  ok: "已标 Free",
  label: "缺 Free 标记",
  missing: "缺赠品行",
  review: "需核对",
};
export type ListItem = {
  code: string;
  before: string;
  after: string;
  kind: ContentsKind;
};
export type ContentsPreview = {
  items: ListItem[];
  kind: ContentsKind;
  reason: string;
  affected: string[];
  section: string;
  revision: string;
  ready: boolean;
};
type Line = { text: string; end: number; start: number; safe: boolean };
const qty = /^(\d+)\s*[x×]\s*/i;
const marked = /(?:^|[\s(（\]])free\s*[)）]?\s*$/i;
const heading =
  /^(?:package contents?|packing list|in the box|what['’]s in the box)\s*[:：]?$/i;
const escape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const clean = (s: string) =>
  s
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&times;/gi, "×")
    .replace(/\s+/g, " ")
    .trim();
// Locate visible lines without serialising or replacing the merchant's original markup.
// A link spanning a break or a table cell is unsuitable for automatic insertion.
function lines(html: string) {
  const out: Line[] = [];
  let start = 0,
    text = "",
    link = false,
    table = false,
    unsafe = false;
  const flush = (end: number, next: number) => {
    // Avoid injecting new text into an empty formatting tag immediately before a break.
    const trailing =
      html
        .slice(start, end)
        .match(/(?:<(?:strong|b|span|em|i|meta)\b[^>]*>\s*)+$/i)?.[0].length ||
      0;
    if (clean(text))
      out.push({
        text: clean(text),
        start,
        end: end - trailing,
        safe: !link && !table && !unsafe,
      });
    text = "";
    start = next;
    unsafe = false;
  };
  const tags =
    /<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/?[a-z][\w:-]*(?:[^"'>]|"[^"]*"|'[^']*')*>/gi;
  let pos = 0;
  for (const m of html.matchAll(tags)) {
    const at = m.index!,
      tag = m[0],
      name = tag.match(/^<\/?([\w:-]+)/)?.[1].toLowerCase();
    text += html.slice(pos, at);
    pos = at + tag.length;
    if (name === "a") link = !tag.startsWith("</");
    if (name === "table") table = !tag.startsWith("</");
    if (/hidden\b|display\s*:\s*none/i.test(tag)) unsafe = true;
    if (
      name &&
      /^(br|p|div|li|ul|ol|h[1-6]|section|table|tr|td|hr|img|iframe|figure)$/.test(
        name,
      )
    )
      flush(at, pos);
  }
  text += html.slice(pos);
  flush(html.length, html.length);
  return out;
}
const shortNames: Record<string, string> = {
  "538797": "DZOFILM EF Lens Mount Adapter",
  "533864": "DZOFILM EF Lens Mount Kit",
  "533558": "CGPro Lens Backfocus Test Chart",
  "534504": "Nitze N04B 15mm LWS Lens Support",
};
const aliases: Record<string, RegExp> = {
  "538797": /\bEF (?:Lens )?(?:Mount(?: Adapter)?|Adapter)\b/i,
  "533864": /\bEF (?:Lens )?(?:Mount(?: Adapter| Kit)?|Adapter)\b/i,
  "533558": /\bTest Chart\b/i,
  "534504": /\bN04B\b|\bLens Support\b/i,
  "534593": /\bHard Case\b/i,
  "534624": /\bHard Case\b/i,
  "534794": /Honeycomb Grid/i,
  "534795": /Black Skirt/i,
  "534851": /Honeycomb Grid/i,
  "534966": /Diffusion Fabric/i,
  "534852": /Honeycomb Grid/i,
  "534967": /Diffusion Fabric/i,
};
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const codeIn = (s: string, code: string) =>
  !!code &&
  s
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .includes(code.toUpperCase());
const label = " (Free)";
export function planContents(
  doc: Description,
  row: Row,
  siblings: Row[],
  products: Catalog,
) {
  const html = doc.descriptionHtml,
    main = products[row.id];
  const all = lines(html),
    headers = all.flatMap((l, i) => (heading.test(l.text) ? [i] : []));
  let section = "",
    reason = "",
    affected = [row.id];
  const stop = (msg: string) => {
    reason ||= msg;
  };
  if (
    doc.id !== "gid://shopify/Product/" + main.product ||
    headers.length !== 1
  )
    stop(
      headers.length
        ? "清单分区不唯一，请核对原文。"
        : "未找到文字版 Package Contents，请核对图片或手动补入。",
    );
  const body = all.slice((headers[0] ?? all.length) + 1);
  const parts: { name: string; rows: Line[] }[] = [];
  // A non-quantity line may be another item (for example "Hard Case ×1").
  // Avoid treating that as a universal option heading.
  if (
    body.length &&
    !qty.test(body[0].text) &&
    !/\b(?:PK\d+|\d{6})\b/i.test(body[0].text)
  )
    stop("无法唯一对应款式，请核对清单中的 PK 或条码。");
  let name = "",
    current: Line[] = [];
  for (const l of body) {
    if (qty.test(l.text)) {
      current.push(l);
      continue;
    }
    if (current.length) {
      parts.push({ name, rows: current });
      current = [];
    }
    name = l.text;
  }
  if (current.length) parts.push({ name, rows: current });
  const match = (r: Row) =>
    parts.filter((p) =>
      [products[r.id].code, targetCode(r, products)].some(
        (c) => c && codeIn(p.name, c),
      ),
    );
  let found = match(row);
  if (
    found.length === 0 &&
    parts.length === 1 &&
    !/\bPK\d+\b|\b\d{6}\b/i.test(parts[0].name) &&
    (!parts[0].name || siblings.length === 1)
  ) {
    found = parts;
    affected = siblings.map((x) => x.id);
    if (
      doc.variantsCount?.count !== siblings.length ||
      siblings.some((x) => shape(x.free) !== shape(row.free))
    )
      stop("清单由多个款式共用，赠品或款式范围不一致。");
  } else if (
    found.length === 1 &&
    siblings.some((x) => x.id !== row.id && match(x).includes(found[0]))
  ) {
    stop("多个款式匹配同一段，请核对款式编号。");
  }
  if (found.length !== 1) stop("无法唯一对应款式，请核对清单中的 PK 或条码。");
  const block = found.length === 1 ? found[0] : undefined;
  const entries = block?.rows || [];
  section = block?.name || "Package Contents";
  if (!entries.length) stop("清单格式复杂，请核对原文和链接。");
  const patches = new Map<number, string>(),
    used = new Set<Line>();
  const add = (at: number, value: string) =>
    patches.set(
      at,
      value === label
        ? value + (patches.get(at) || "")
        : (patches.get(at) || "") + value,
    );
  // Do not append to a partial block when the gift appears elsewhere, e.g.
  // "EF mount × 1" or a non-quantity line between two lists.
  const elsewhere = body.filter(
    (l) => !entries.includes(l) && !qty.test(l.text),
  );
  const items: ListItem[] = row.free.map((g) => {
    const p = products[g.id],
      code = p.code;
    const title =
      shortNames[code] || p.title.replace(/^#/, "").replace(/\s+/g, " ").trim();
    const generated = g.q + "x " + title + " (" + code + ")" + label;
    const review = (before = ""): ListItem => ({
      code,
      before,
      after: generated,
      kind: "review",
    });
    if (
      !/^\d+$/.test(code) ||
      !Number.isSafeInteger(g.q) ||
      g.q < 1 ||
      !entries.length
    )
      return review();
    const hits = entries.filter(
      (l) =>
        codeIn(l.text, code) ||
        aliases[code]?.test(l.text) ||
        key(l.text).includes(key(title)) ||
        html.slice(l.start, l.end).includes("variant=" + g.id),
    );
    if (hits.length > 1) {
      stop("同一赠品匹配多行，需核对是否重复。");
      return review(hits.map((l) => l.text).join(" / "));
    }
    const line = hits[0];
    if (!line) {
      if (
        !aliases[code] ||
        !entries.some((l) => !/\b(?:gift|free)\b/i.test(l.text)) ||
        elsewhere.some(
          (l) =>
            codeIn(l.text, code) ||
            aliases[code].test(l.text) ||
            /\bfree\b/i.test(l.text),
        ) ||
        /<img\b/i.test(
          html.slice(all[headers[0]]?.end || 0, entries[0].start),
        ) ||
        !p.handle ||
        entries.some(
          (l) => /\b(?:free|gift)\b/i.test(l.text) && !marked.test(l.text),
        ) ||
        entries.some((l) =>
          (code === "538797"
            ? /\bEF\b|adapt[eo]r/i
            : code === "533558"
              ? /chart|backfocus/i
              : code === "534504"
                ? /Nitze|support/i
                : code === "533864"
                  ? /\bEF\b|adapt[eo]r/i
                  : code === "534593" || code === "534624"
                    ? /case/i
                    : /skirt|grid|fabric|honeycomb|diffuser/i
          ).test(l.text),
        )
      ) {
        stop("可能已有其他写法，请核对赠品名称。");
        return review();
      }
      const href =
        "/products/" +
        encodeURIComponent(p.handle) +
        "?variant=" +
        encodeURIComponent(p.id);
      add(
        entries[entries.length - 1].end,
        "<br>" +
          g.q +
          "x " +
          escape(title) +
          (p.price === 0
            ? " (" + code + ")"
            : ' <a href="' + href + '">(' + code + ")</a>") +
          label,
      );
      return { code, before: "", after: generated, kind: "missing" };
    }
    const otherCode = (line.text.match(/\b(?:PK\d+|\d{6})\b/gi) || []).some(
      (v) => v !== code,
    );
    const otherLink = [
      ...html.slice(line.start, line.end).matchAll(/[?&]variant=(\d+)/g),
    ].some((m) => m[1] !== p.id);
    if (
      otherLink ||
      [
        ...html
          .slice(line.start, line.end)
          .matchAll(/href=["'][^"']*?\/products\/([a-zA-Z0-9_-]+)/gi),
      ].some((m) => m[1] !== p.handle)
    ) {
      stop(code + " 的链接指向其他款式，请核对赠品链接。");
      return review(line.text);
    }
    if (
      used.has(line) ||
      otherCode ||
      Number(line.text.match(qty)?.[1]) !== g.q
    ) {
      stop(code + " 的条码或数量与赠品方案不一致。");
      return review(line.text);
    }
    used.add(line);
    if (
      marked.test(line.text) &&
      !codeIn(line.text, code) &&
      !key(line.text).includes(key(title))
    ) {
      stop("已标 Free，缺少可核实的条码。");
      return review(line.text);
    }
    if (marked.test(line.text))
      return { code, before: line.text, after: line.text, kind: "ok" };
    if (!codeIn(line.text, code) && !key(line.text).includes(key(title))) {
      stop("仅通过名称找到疑似赠品，请核对条码。");
      return review(line.text);
    }
    if (/\bfree\b/i.test(line.text)) {
      stop("已有其他 Free 写法，请核对。");
      return review(line.text);
    }
    add(line.end, label);
    return { code, before: line.text, after: line.text + label, kind: "label" };
  });
  if (
    patches.size &&
    (entries.some((l) => !l.safe) ||
      /<(?:script|template|style)\b|display\s*:\s*none|\bhidden\b/i.test(
        html.slice(entries[0].start, entries[entries.length - 1].end),
      ))
  )
    stop("清单格式复杂，请核对原文和链接。");
  if (entries.some((l) => marked.test(l.text) && !used.has(l)))
    stop("清单还标有其他赠品，请核对。");
  if (items.some((i) => i.kind === "review")) stop("请核对清单。");
  const kind: ContentsKind = reason
    ? "review"
    : items.some((i) => i.kind === "missing")
      ? "missing"
      : items.some((i) => i.kind === "label")
        ? "label"
        : "ok";
  let next = html;
  if (!reason)
    for (const [at, str] of [...patches].sort(([a], [b]) => b - a))
      next = next.slice(0, at) + str + next.slice(at);
  return { next, preview: { items, kind, reason, section, affected } };
}
