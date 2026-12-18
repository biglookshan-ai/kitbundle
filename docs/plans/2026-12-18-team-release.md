> **已于 2026-12-18 按用户授权发布**。以下为发布前设计记录；当前状态、验证与回退以 [正式发布记录](../releases/2026-12-18-team-workspace/README.md) 为准。保留最新 Draft 功能及权限。

# KitBundle 团队后台与同页共用 Bundle · 本地交付

当前状态：本地实现和模拟验证，未发布／未迁移正式数据／未启用团队模式。旧的 Includes 卡片开关已是此前任务的独立功能，本次不重复发布它。

## 用户已确定的行为

- 公司 Lark 账号进入整个管理后台，身份校验沿用 Promo 登录代理；KitBundle 的会话、角色和页面权限独立。
- 每套 Bundle 单独手动开启共用，再指定额外的付费组成产品页；默认关闭。原产品的既有购买入口保留，免费赠品和不单卖 Included 不作为新的购买入口。
- 指定页直接选择、选款式、选数量并加入完整 Bundle，**不跳转到原产品页**。提交原规范主品和完整组件，使用原 Bundle ID，Function 继续决定实际折扣。
- 新清单支持产品默认／变体／Bundle 图文、数量和说明。赠品及 Included 从实际选择自动生成；No thanks 不移除 Included。未启用的新清单继续显示当前 What’s included 内容，不写 Description。
- 历史记录人员、时间、提交内容、可读取的修改前后数据及成功／失败／部分完成结果；通知为站内通知，不外发飞书消息。

## 本次文件与上线组件

1. **Promo 登录代理**：`src/kitbundle-auth.js`，在现有 `src/server.js` 中注册独立通道。共用既有 Lark OAuth 回调，不新增／复制 Lark 凭证。依赖当前启用的公司成员与租户校验。
2. **KitBundle 后台与数据库**：`app/team/`、新增管理／通知／历史／清单／登录路由、原管理路由统一认证入口；增量迁移 `prisma/migrations/20261218000000_team_workspace/` 只建新表与索引。
3. **Shopify 扩展**：新增 `shared-bundle-core.js`、`shared-bundle-ui.js`、`bundle-presentation.js/css`；app block 与 cart guard embed 载入共用入口／清单。折扣和结账 Function **本次未修改**。仓库中已有此前未提交的 Function 改动，不能随手整个 app deploy。
4. **主题候选**：`theme/templates/product.kitbundle-data.liquid`、`theme/snippets/kitbundle-packing-tab.liquid`、`theme/sections/gpt-product-tab-1.liquid`。Tab 候选基于 12/14 最后清单发布文件增量改动；正式推送前必须与实际在线文件比对，并联查 Search Panel 等主题副本，不能拿候选覆盖后来的线上变化。

## 配置项（这里只记名字，没有改任何环境或凭证）

- Promo：`KITBUNDLE_AUTH_ORIGIN` = 经发布时核实的 KitBundle 正式 HTTPS origin，无子路径。
- KitBundle：`KITBUNDLE_SITE_ORIGIN` = 相同 origin；`KITBUNDLE_TEAM_MODE=on` 是最后启用步骤，默认不启用。
- 旧 `SHOPIFY_APP_URL`、安装回调、Shopify 离线会话保留。嵌入式商家首页提供打开独立工作区的入口；所有实际管理路由在团队模式启用后均要求 Lark 会话。
- 中央管理员首次登录成为 KitBundle 管理员；其余已启用的公司成员首次登录为待开通。后续 KitBundle 角色由本应用管理员管理；公司成员停用立即失去访问权限。

## 本地验证与已知边界

- KitBundle 管理／展示模型 27 项测试；同页购买核心 7 项（含实际折扣 Function 接受完整组合、拒绝缺组件组合）；既有完整 Bundle 赠品 Function 16 项；cart guard 7 组既有和 4 组新规划器联动模拟。
- Promo 独立授权通道端到端模拟覆盖浏览器绑定、PKCE、一次性兑换、身份边界、成员撤销和过期。
- 实际前台脚本在本地浏览器验证：仅指定产品出现；同页选择；两套数量；No thanks 与 Included；模拟加购 payload；防止重复点击；切回单品恢复原购买入口；原清单回退。
- 应用构建、应用范围类型检查；新业务源文件 lint；Prisma schema 验证及离线迁移差异；新 GraphQL／Liquid 文档与校验。全仓旧调查脚本有既有失效相对路径，不能把全仓 tsc 描述为全绿。
- Shopify 技能的版本索引不再提供项目原先的 2025-01，本次新增查询仅使用已有基础字段及 2024-07 已有的 compareDigest，另用其提供的 2026-01 schema 校验；没有顺手升级项目 API 版本。
- **尚未验证真实 Lark 登录、正式数据库迁移及正式购物车**。预览的账号、商品和购物车均为演示数据。
- 现有三个 PDMOVIE 专用选择器保留。它们已经提供的同一 Bundle 不再重复生成第二份新卡片；未把旧的硬编码入口批量迁移为新设置，也没有自动改变现有 Bundle 的显示范围。
- 直接只读抓取当前产品 HTML 返回 HTTP 403；未据此改动生产状态。正式发布需从可用的店铺／浏览器／部署来源重新核实当前文件。

## 发布前的具体顺序

在得到本次上线授权后，先核对线上后台镜像和实际域名、备份配置与相关主题文件；隔离本次改动与原有未提交工作。部署兼容新表但团队模式关闭的后台，再迁移新增表、部署 Promo 专用登录通道，核验真实账号开通／拒绝／撤销及服务器权限；然后启用团队模式。Shopify 扩展和主题只发布经逐文件比对的本次增量，保留现有 Function、价格、活动、库存与订单。先选择一个实际需要的产品验证同页完整加购，再开放给同事自行设置。

回退先关闭团队模式恢复既有 Shopify 管理入口；共享设置可逐套关闭，新清单可逐份禁用回到原 Tab。恢复扩展／主题时只回退本次文件。新表及历史记录保留，不回滚订单或库存。

## 预览

- 本地后台交互稿：`../review/kitbundle-team-workspace/workspace.html`。
- 当前页购买演示：同目录 `product.html`，使用实际新增前台脚本，模拟传输层。
- CGP Review 只发布顾客端产品页草稿；后台稿按该平台项目规则保留本地，不发布到平台、不送审、不通知同事。

- 新规划器与实际 cart guard 的联动测试还覆盖：Included 活动已随加购提交时不重复补配件；全部拒绝可选赠品后，付费组件仍随主品数量和整体删除。为此仅扩展原 cart guard 的整组数量处理条件，不依赖购物车中还留有赠品行。
- 前台草稿：[CGP Review · 共用套装同页选购](https://cgp-review.pages.dev/p/kitbundle-shared-bundle?opt=A)。仅草稿，未送审／未通知同事。
