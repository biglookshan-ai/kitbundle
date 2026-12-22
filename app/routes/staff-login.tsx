import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useState } from "react";
import { privateHeaders, workspaceEnabled } from "../team/auth.server";
import { safeReturnPath } from "../team/policy";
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
        <div className="staff-art">
          <div className="staff-wordmark">
            <svg
              viewBox="0 0 32 32"
              aria-hidden="true"
              width="29"
              height="29"
              fill="currentColor"
            >
              {[0, 60, 120, 180, 240, 300].map((angle) => (
                <path
                  key={angle}
                  transform={`rotate(${angle} 16 16)`}
                  d="M4.7 6.2A15 15 0 0 1 18.2 1.15L23.4 10.2H12.6L14.9 6.2Z"
                />
              ))}
            </svg>
            <span>
              CINEGEAR<b>PRO</b>
            </span>
          </div>
        </div>
        <div className="staff-content">
          <button
            className="staff-lang"
            type="button"
            onClick={() => setZh(!zh)}
            lang={zh ? "en" : "zh-CN"}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <path d="M3 12h18" />
            </svg>
            {zh ? "English" : "简体中文"}
          </button>
          <div className="staff-body">
            <div className="staff-symbol">
              <svg
                aria-hidden="true"
                viewBox="0 0 32 32"
                width="32"
                height="32"
              >
                <path
                  d="M16 2.5 29 9.6 16 16.8 3 9.6Z"
                  fill="currentColor"
                  fillOpacity=".12"
                />
                <path d="m3 16 13 7.1L29 16M3 22.4l13 7.1 13-7.1" />
              </svg>
            </div>
            <h1 id="staff-title">KitBundle</h1>
            <p>
              {zh
                ? "使用公司飞书账号登录，管理套装、赠品和装箱清单。"
                : "Sign in with your company Lark account to manage bundles, gifts and packing lists."}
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
        </div>
      </section>
    </main>
  );
}
