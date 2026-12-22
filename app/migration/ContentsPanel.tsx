import { useState } from "react";
import type { Job, Product } from "./model";
import { contentsText, type ContentsPreview } from "./contents";

function line(text: string) {
  const parts = text.split(/(\(free\))/gi);
  return <>{parts.map((v, i) => (i % 2 ? <strong key={i}>{v}</strong> : v))}</>;
}
export function ContentsPanel({
  preview: p,
  changed,
  job,
  products,
  update,
  disabled,
  backend,
}: {
  preview?: ContentsPreview | null;
  changed: boolean;
  job: Job;
  products: Record<string, Product>;
  update: () => void;
  disabled: boolean;
  backend: string;
}) {
  const [copy, setCopy] = useState("");
  const link = (
    <a href={backend} target="_blank" rel="noopener noreferrer">
      商品描述 ↗
    </a>
  );
  if (changed || !p)
    return (
      <div className="mg-pack mg-row">
        <b>装箱清单</b>
        <span>
          {changed
            ? "保存赠品方案后重新核对清单。"
            : "未能读取商品描述，请刷新核对。不会自动写入。"}
        </span>
        {link}
      </div>
    );
  const shared = p.affected.length > 1;
  const done = job.stage === "done" && !job.queue;
  const checked = p.kind === "ok";
  const review = p.kind === "review";
  const issue = job.contentsResult?.state === "review" && done && !checked;
  const text = p.items.map((i) => i.after).join("\n");
  return (
    <section className="mg-pack" aria-label="装箱清单">
      <div className="mg-pack-top">
        <b>
          装箱清单 <span>Package Contents</span>
        </b>
        <em className={checked ? "ok" : review ? "check" : ""}>
          {checked && job.contentsResult?.state === "updated"
            ? "已补全并核实"
            : contentsText[p.kind]}
        </em>
        {link}
      </div>
      {!shared && p.section !== "Package Contents" && (
        <p>清单分区 · {p.section}</p>
      )}
      {shared && (
        <p>
          以下款式共用一份清单 ·{" "}
          {p.affected.map((id) => products[id].code).join("、")}
        </p>
      )}
      {checked ? (
        <div className="mg-pack-checked">
          {p.items.map((i) => (
            <div key={i.code}>{line(i.before)}</div>
          ))}
        </div>
      ) : (
        <>
          <div className="mg-pack-lines">
            <b>描述原文</b>
            <b>{review ? "赠品参考清单" : "补全后"}</b>
            {p.items.map((i) => (
              <div className="mg-pack-pair" key={i.code}>
                <div>
                  {i.before ? (
                    line(i.before)
                  ) : (
                    <span>
                      {review ? "未能确认对应行" : "未列出 " + i.code}
                    </span>
                  )}
                </div>
                <div>{line(i.after)}</div>
              </div>
            ))}
          </div>
          <div className="mg-pack-bottom">
            <span>
              {review
                ? p.reason + " 不自动修改。"
                : issue
                  ? job.contentsResult?.message
                  : shared && !p.ready
                    ? "全部共用款式检查通过后，自动更新一次。"
                    : done
                      ? "转换已完成，可单独补全商品描述。"
                      : "领取和拒赠检查通过后，自动更新商品描述。"}
            </span>
            {review ? (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopy("已复制");
                  } catch {
                    setCopy("请选中上方文字复制");
                  }
                }}
              >
                {copy || "复制参考清单"}
              </button>
            ) : (
              done &&
              p.ready && (
                <button type="button" disabled={disabled} onClick={update}>
                  更新清单
                </button>
              )
            )}
          </div>
        </>
      )}
    </section>
  );
}
