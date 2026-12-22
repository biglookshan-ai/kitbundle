import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useState } from "react";
import { privateHeaders, workspaceEnabled } from "../team/auth.server";
import { safeReturnPath } from "../team/policy";
import logo from "../ui/cinegearpro-logo.png?url";
import styles from "../ui/staff-login.css?url";

export const headers = () => privateHeaders();
export const links = () => [{ rel: "stylesheet", href: styles }];
export const meta = () => [{ title: "KitBundle · CineGearPro" }];

const messages = {
  denied: [
    "Your company account hasn’t been enabled. Contact your administrator.",
    "公司账号尚未开通，请联系管理员。",
  ],
  expired: [
    "Your sign-in link has expired. Please sign in again.",
    "登录链接已过期，请重新登录。",
  ],
  busy: [
    "The sign-in service is busy. Please try again shortly.",
    "登录服务繁忙，请稍后重试。",
  ],
  cancelled: [
    "Sign-in was cancelled. You can try again below.",
    "已取消登录，可点击下方按钮重试。",
  ],
} as const;

export function loader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams;
  const reason = params.get("error") || "";
  return json(
    {
      error: Object.hasOwn(messages, reason)
        ? messages[reason as keyof typeof messages]
        : null,
      enabled: workspaceEnabled(),
      next: safeReturnPath(params.get("next")),
    },
    { headers: privateHeaders() },
  );
}

export default function Login() {
  const { enabled, next, error } = useLoaderData<typeof loader>();
  const [zh, setZh] = useState(false);
  return (
    <main className="staff-login" lang={zh ? "zh-CN" : "en"}>
      <section className="staff-shell" aria-labelledby="staff-title">
        <div className="staff-header">
          <img
            className="staff-logo"
            src={logo}
            alt="CineGearPro"
            width="2218"
            height="481"
          />
          <div
            className="staff-lang"
            role="group"
            aria-label={zh ? "切换语言" : "Switch language"}
          >
            <button
              type="button"
              lang="en"
              aria-pressed={!zh}
              onClick={() => setZh(false)}
            >
              English
            </button>
            <button
              type="button"
              lang="zh-CN"
              aria-pressed={zh}
              onClick={() => setZh(true)}
            >
              简体中文
            </button>
          </div>
        </div>
        <div className="staff-body">
          <h1 id="staff-title">KitBundle</h1>
          <p>
            {zh ? (
              <>
                <span>使用公司飞书账号登录，</span>
                <span>管理套装、赠品和装箱清单。</span>
              </>
            ) : (
              "Sign in with your company Lark account to manage bundles, gifts and packing lists."
            )}
          </p>
          {enabled && error && (
            <div role="alert" className="staff-alert">
              {error[zh ? 1 : 0]}
            </div>
          )}
          {enabled ? (
            <a
              className="staff-continue"
              href={`/staff-start?next=${encodeURIComponent(next)}`}
            >
              {zh ? "使用飞书登录" : "Continue with Lark"}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="20"
                height="20"
              >
                <path d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            </a>
          ) : (
            <div className="staff-alert" role="status">
              {zh
                ? "管理员尚未开启团队登录。"
                : "Team sign-in has not been enabled by the administrator."}
            </div>
          )}
        </div>
        <div className="staff-note">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
            <rect x="5" y="10" width="14" height="11" rx="2.4" />
            <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3" />
          </svg>
          {zh ? "仅限已获授权的团队成员" : "For authorised team members only"}
        </div>
      </section>
    </main>
  );
}
