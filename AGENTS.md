# AGENTS.md — KitBundle

> 本文件是给 **任何 AI 开发工具**(Claude Code / Cursor / 外部 agent)进入本项目时**先读**的规范。遵守它,开发成果才能被开发中枢正确收录、进度才看得到。

## 项目身份
- 显示名:**KitBundle**
- slug:`kitbundle`
- 分类:Shopify App
- 本地路径:`~/Vibe Coding Dev/Shopify App/kitbundle`
- GitHub:https://github.com/biglookshan-ai/kitbundle.git
- 开发中枢(Apps Hub):`~/Vibe Coding Dev/Lark App/cinegearpro-apps-hub`;全项目总清单:`~/Vibe Coding Dev/PROJECTS.md`

## 开发规范(必须遵守)
1. **提交信息用 Conventional Commits**:`feat: …` / `fix: …` / `docs: …` / `refactor:` / `perf:` / `chore:` / `test:`;破坏性改动加 `!`(如 `feat!: …`)。**中枢靠提交前缀自动定版本号 + 生成 changelog —— 不守规版本和日志就乱。**
2. **绝不提交密钥**:`.env`、token、`*.key` 一律 gitignore,不入库、不外发。
3. 改了架构/技术栈 → 顺手更新本项目 `DOC.md`(若有)或 README。

## 开发完怎么反馈进度(重要)
做完一段,**更新本 repo 根目录的 `PROGRESS.md`**(它就是进度真源):
- `- **状态**:` / `- **进度**:<百分比>` / `- **一句话**:`
- `## 🔨 进行中` / `## ⏭ 下一步` / `## 🏁 最近完成`
然后按规范 commit + push。**中枢会自动从本 repo 读 `PROGRESS.md` 聚合,你无需碰中枢目录。**

## 怎么查看整体进度
- 中枢本地面板:hub 里 `node scripts/serve.js` → http://localhost:4787
- 飞书:知识库「App Doc」+ 多维表 Tasks / Versions
- 全项目一览:`~/Vibe Coding Dev/PROJECTS.md`

## 多 AI 协作
- 多个 AI 工具可能同时在不同项目/文件工作,**看到多出来的文件是正常的**。
- 「谁在做什么」登记在飞书任务板,避免撞车;跨项目大改动先在中枢开个任务。

## 本项目专属:关键与禁忌(所有 AI 工具都要读)

**定位**:Bundle & Add-on 的 **Function 版**,做成可上架 Shopify App Store 的独立公开 app(公开分发用 Function 不要求商家 Plus)。**已装到正式店铺 cinegearpro 真实测试中**,App Store 待提审。

### 关键

- 用户说「bundle app」就是指这个;自用版 `bundle-addon-app` 已停用
- Function 折扣逻辑在 `extensions/addon-discount/`,`run.js` 可以直接 `node` 本地跑验证
- 限时折扣的折扣节点会**静默缺失**(前台倒计时是客户端算的,后台没节点就不打折)—— 改完重存一次修复
- 产品可以同时是主品和别人的配件,判主品靠**购物车标记**,不要靠 metafield
- **赠品选择与订单记录（用户 2026-12-07 再确认）**：可选赠品在产品页通过 No thanks 接受／拒绝；正常购物车中赠品不能独立改数量或删除，随所属主商品／完整 Bundle 的数量和整体删除处理。不要把守卫兼容旧车、异常请求的删除处理，当作前台允许单删赠品。明确拒绝的私有记录附在对应付费主商品上，随最终购买项进入订单；员工以已付款订单为准。不能因订单缺赠品就倒推拒绝，也不要仅因记录写于加购阶段，就推断正常流程还需付款后重算。修改前先联查 KitBundle 提交／守卫和 Stock & Dispatch 的实际购物车行模板。

### ⛔ 注意

- `shopify app deploy` 会影响**正式店已装的 app**,未经确认不要跑
- Railway 上 `SHOPIFY_BILLING_TEST` 提审前要设 false
