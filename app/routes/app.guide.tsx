import { useMemo, useState } from "react";
import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import content from "../content/user-guide.json";
import guideStyles from "../ui/guide.css?url";
import {
  privateHeaders,
  requireWorkspaceActor,
  workspaceAuthenticate,
  workspaceEnabled,
} from "../team/auth.server";

import type { Block, Guide } from "../content/user-guide.types";
export const links = () => [{ rel: "stylesheet", href: guideStyles }];
export const meta = () => [{ title: "KitBundle 使用手册" }];

export async function loader({ request }: LoaderFunctionArgs) {
  if (workspaceEnabled()) await requireWorkspaceActor(request);
  else await workspaceAuthenticate.admin(request);
  const guide = content as Guide;
  return json({ guide }, { headers: privateHeaders() });
}

function GuideBlock({ block }: { block: Block }) {
  if (block.type === "note")
    return (
      <aside className="kb-guide-note">
        <strong>{block.title}</strong>
        <p>{block.text}</p>
      </aside>
    );
  if (block.type === "table")
    return (
      <div className="kb-guide-table">
        <table>
          <thead>
            <tr>
              {block.headers?.map((head) => (
                <th scope="col" key={head}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows?.map((row, index) => (
              <tr key={index}>
                {row.map((cell, column) => (
                  <td key={column}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (block.type === "list")
    return (
      <ul>
        {block.items?.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  if (block.type === "steps")
    return (
      <ol>
        {block.items?.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    );
  return <p>{block.text}</p>;
}

export default function UserGuide() {
  const { guide } = useLoaderData<{ guide: Guide }>();
  const [query, setQuery] = useState("");
  const sections = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return guide.sections.filter(
      (section) =>
        !q || JSON.stringify(section).toLocaleLowerCase().includes(q),
    );
  }, [guide.sections, query]);
  return (
    <main className="kb-guide" lang="zh-CN">
      <header className="kb-guide-heading">
        <p className="kb-guide-edition">CINEGEARPRO · {guide.edition}</p>
        <h1>{guide.title}</h1>
        <p>{guide.intro}</p>
        <div className="kb-guide-tools">
          <button
            className="kb-btn"
            type="button"
            onClick={() => window.print()}
          >
            打印 / 保存 PDF
          </button>
          <a className="kb-btn" href="/app/guide.md">
            下载 Markdown 手册
          </a>
          <span>按实际工作任务阅读，保存配置前先核对对应章节。</span>
        </div>
        <p className="kb-guide-print-note">
          打印前清空搜索可显示完整手册；在系统打印窗口中可选择保存为 PDF。
        </p>
      </header>
      <div className="kb-guide-layout">
        <aside className="kb-guide-nav" aria-label="手册目录">
          <label htmlFor="guide-search">查找功能或问题</label>
          <input
            id="guide-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="例如：共用、Included、清单"
          />
          <p role="status">
            显示 {sections.length} / {guide.sections.length} 章
          </p>
          <nav>
            {sections.map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                {section.title}
              </a>
            ))}
          </nav>
          {query && (
            <button
              className="kb-btn"
              type="button"
              onClick={() => setQuery("")}
            >
              显示全部章节
            </button>
          )}
        </aside>
        <article>
          {!sections.length && (
            <p role="status">
              未找到相关章节。试试简短词语，或清空搜索查看完整目录。
            </p>
          )}
          {sections.map((section) => (
            <section
              className="kb-guide-section"
              id={section.id}
              key={section.id}
            >
              <h2>{section.title}</h2>
              {section.blocks.map((block, index) => (
                <GuideBlock key={index} block={block} />
              ))}
              <a className="kb-guide-top" href="#guide-search">
                返回目录 ↑
              </a>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
