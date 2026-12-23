## 2026-12-23 · 赠品转换记录

- **状态** [转换记录](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration/records) 已上线。正式工作台 kitbundle-gift-records-20261223-r1 的健康检查、登录跳转、页面资源和 71 条记录分类已核实。
- **进度** 已实现按款汇总、商品属性及仅套装分类、待复查筛选、变更前后明细、商品后台链接和提示记录。既有快照按证据整理，外部改码只记录观察到的差异。
- **最近完成** 144 项自动测试和两轮隔离浏览器流程通过。只读核对 9 款已转换，6 款已补清单，PK3133、PK3134、PK3135 未找到文字版清单。[操作和验证](docs/releases/2026-12-23-conversion-records/README.md)
- **下一步** 核对 PK3133–3135 共用商品页的装箱清单。首次线上赠品专用仍须同事在转换页确认。

## 2026-12-22 · 赠品专用渠道预检及结账规则

- **状态** 工作台 kitbundle-gift-availability-20261222-r2，Shopify kitbundle-gift-guard-20261222-r1 已上线。店铺已授予 write_validations。KitBundle gift guard 规则 215908730 已创建并回读确认启用。
- **进度** 正式店 PK2211 只读预检通过，旧组合完整。538797 仍是零价草稿，库存 22，尚未上架。未改动商品、活动、旧设置或购物车。
- **最近完成** 135 项测试通过。五个额外待发布渠道只在首次转换确认时移出。
- **下一步** 同事在 [PK2211](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=40526023524431) 核对 533558 × 1、538797 × 2 后确认转换。正式购物车和结账效果仍待验证。[发布记录](docs/releases/2026-12-22-gift-availability/README.md)

## 2026-12-22 · 缺货主品及赠品专用模式

- **状态** 工作台、Shopify App 与独立赠品模板已发布。首次回读店铺尚待批准新增权限，538797 保持草稿，未触发正式转换。
- **进度** 缺货禁止超卖的主品可完成设置并注明未实测。538797 首次确认后复用原商品、隐藏详情、限制单卖，赠品区仅标 FREE。混合赠品 533558 可继续零售。
- **最近完成** 133 项工作台、23 项组合和折扣测试，另有独立保护与浏览器模拟。[操作及验证](docs/releases/2026-12-22-gift-availability/README.md)
- **下一步** 管理员授权后核实结账保护、渠道和首次转换。保留 PK 与原 Barcode 先行，PK 转条码及双入口暂缓。

## 2026-12-22 · 商品描述赠品清单核对与自动补全

- **状态** [工作台](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=56003719332218) 已更新至 kitbundle-gift-contents-20261222-r1。正式商品描述仅只读检查，未批量改动。
- **进度** 逐款展示 Package Contents 原文及补全效果，整批可按状态筛选。新转换验收通过后自动补 (Free) 或缺失的赠品行。共用清单等全部通过，存在歧义保留人工核对。已完成款式可点「更新清单」。
- **最近完成** 只读核对 50 页 108 款，128 项测试和两轮隔离浏览器流程通过，已核实线上资源。[操作、边界和报告](docs/releases/2026-12-22-package-contents/README.md)
- **下一步** 观察首个实际转换后的清单回读情况。优先核对 APARO 534721 的 534795 单件链接。双入口暂缓。

## 2026-12-22 · 赠品标题、红色标识与同页进度

- **状态** [工作台](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=56002454978938) 已更新至 kitbundle-gift-heading-20261222-r1。既有活动保留原前台标题。
- **进度** 新赠品标题默认 Free gifts with purchase，可输入、实时预览和恢复默认。已启用的同页共用活动一次保存同步标题。赠品标识沿用前台红色，列表和款式切换区按整个商品链接显示完成进度。
- **最近完成** 109 项测试、隔离浏览器流程及线上资源核验通过。只读核实 PK3130、PK3131、PK3132 三款均已完成，共用一条活动。[操作说明与截图](docs/releases/2026-12-22-gift-heading/README.md)
- **下一步** 需要更改原活动标题时在任意已启用款式点「修改标题」，核对受影响款式后保存。双入口暂缓。

## 2026-12-22 · 赠品转换购物车限流修复

- **状态** 正式工作台 kitbundle-gift-cart-20261222-r1。PK3130、PK3131、PK3132 已共用同一活动，三款旧组合均已移出镜头箱。
- **进度** 改用 Storefront API 独立购物车。新旧检查错开请求，明确限流时等待重试，区分购物车待复查和配置待修复。
- **最近完成** 106 项测试和隔离浏览器流程通过。服务器独立实测 PK3132 领取及拒赠均 £2,049，赠品 £0，新测试车已清空。[核验记录及截图](docs/releases/2026-12-22-gift-cart/README.md)
- **下一步** 独立实测与正式验收记录分开。后续观察批量转换时的限流与验收结果，双入口继续暂缓。

## 2026-12-22 · 赠品转换队列与同页共用 Free Gift

- **状态** [正式工作台](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=56002455011706) 已更新至 kitbundle-gift-queue-20261222-r1。PK3130 由操作人完成，本次未代为启用其他款式。
- **进度** 方案、前台预览、购物车和价差集中展示。旧设置人工保存后点一次加入队列，后台完成核对、启用和领取、拒赠实测。同页相同赠品和数量共用活动，逐款通过才加入。
- **最近完成** 103 项测试及隔离浏览器流程通过，已核对工作台版本与资源。[操作说明、测试边界及截图](docs/releases/2026-12-22-gift-queue/README.md)
- **下一步** 操作人可从 PK3131 已有待办继续。检查首个正式共用结果、搭配优惠和仓库拣货。双入口暂缓。

## 2026-12-22 · 赠品转换简化与旧购物车修复

- **状态** [正式转换页](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=56002454978938) 已更新至 kitbundle-gift-steps-20261222-r1。本次未改旧组合、条码、库存或正式赠品活动。
- **进度** 完整组件与购物车预览并列。系统预选，识别有误才调整。保存后打开旧设置，返回检查通过即启用。前后台验收可标记问题，完成时自动测领取、拒赠。
- **最近完成** 修复服务器购物车会话读取报错。PK3130 正式匿名旧车实测 £2,119，已清空。98 项测试及隔离流程通过。[核验边界与截图](docs/releases/2026-12-22-gift-steps/README.md)
- **下一步** 由操作人核对首款并切换旧赠送，验收正式前台及实际拣货。双入口继续暂缓。

## 2026-12-22 · ⏭ KitBundle 双入口（已确认方向，暂缓开发）

- **状态** 仅登记需求，未开始开发。现有 Shopify 入口仍显示跳转页，独立工作台继续使用公司飞书登录。本次不改变线上行为。
- **Shopify 入口** 从 Shopify 后台打开 KitBundle 后，可直接在后台内操作产品、套装、Free gifts 和赠品转换等页面，无需跳出 Shopify。
- **独立入口** 保留现有独立网址及飞书登录，方便没有 Shopify 账号的同事按授权操作。
- **共用数据和权限** 两个入口读写同一套正式设置、转换待办和操作历史。任一入口保存后，另一入口能看到相同结果。按同一人员权限控制查看、编辑及管理，操作可追溯，切换入口不得扩大权限。
- **下一步** 待用户另行安排开发。届时先确认 Shopify 用户与团队成员的身份对应方式，再验证两个入口的权限、回跳和数据一致性。

## 2026-12-22 · 团队登录页改用官网 Logo

- **状态** [登录页](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login?next=%2Fapp%2Fmigration) 已上线，版本 kitbundle-staff-login-20261222-r3。
- **进度** 移除左右装饰图，单栏显示公司原版 Logo。English 和简体中文并列，当前语言高亮。保留原有飞书登录和回跳。
- **最近完成** 93 项测试、类型检查、登录页 lint 和构建通过。浏览器检查 320 至 1230 像素的五种宽度及语言切换。已核对线上跳转和资源，未重新授权飞书。[截图及核验记录](docs/releases/2026-12-22-staff-login-r3/README.md)
- **下一步** 继续使用原有团队账号进入赠品转换页。

## 2026-12-22 · 团队登录页更新

- **状态** [KitBundle 登录页](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login?next=%2Fapp%2Fmigration) 已上线，后台版本 kitbundle-staff-login-20261222-r1。
- **进度** 登录页视觉及适配完成。保留英文默认界面，右上角可切换简体中文。登录按钮保留安全的商品回跳地址。未调整飞书认证、员工权限、赠品活动或 Shopify 扩展。
- **最近完成** 93 项应用测试、类型检查、登录页 lint 和生产构建通过。浏览器验证 320、390、720、768、1230 像素、切换语言、四种错误提示、关闭登录和回跳地址。正式回读页面、样式、镜头线稿及脚本并逐项比对，未以员工身份重新授权。[截图及回退记录](docs/releases/2026-12-22-staff-login/README.md)
- **下一步** 沿用现有公司账号登录和赠品转换验收流程。

## 2026-12-22 · 赠品转换已上线

- **状态** [正式入口](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration) 已生效，使用公司飞书登录。未调整人员权限，未修改旧设置、条码、库存或商品活动。
- **进度** 工具发布完成，正式转换 0 款。正式只读复核 108 款，保留 PK 22/65、保留原有 Barcode 4/6、PK 转 Barcode 12/37 可生成待办。
- **一句话** 在商品详情切换同链接选项，对照改前改后，确认旧赠送已停止后按款启用 Free Gift。
- **最近完成** 后台 kitbundle-migration-20261222-r1、Shopify kitbundle-free-gift-20261222-r2。线上脚本一致，9 张业务表摘要无变化。[发布记录](docs/releases/2026-12-22-gift-migration/README.md)
- **下一步** 从清单内保留 PK 的款式开始，逐款确认旧赠送交接、领取与拒赠、实际出库。上线验收未操作正式活动。

## 2026-12-18 · 关闭旧版草稿菜单（已上线）

- **状态**：[kitbundle-hide-draft-20261218-r1](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301891088385) 已生效。
- **进度**：100%
- **一句话**：KitBundle 移除两个旧开单操作，正式店只保留 Stock 临时承载的两个 CGP 入口。

## 🏁 最近完成

- 比对 kitbundle-perf-20261218-r1，移除 draft-kitbundle-create、draft-kitbundle，其余 16 个模块配置和 12 个文件均一致。保留多套装折扣优化、赠品守卫、前台组件和全部权限。
- 已用当前账号在正式店核对草稿列表和详情菜单，分别只显示 CGP · New KitBundle draft 和 CGP · Add KitBundle。未改写草稿、Stock 或员工角色。

## 🔨 进行中

- 员工的 Stock 访问权限由店方管理。未以其他员工身份测试。

## ⏭ 下一步

- 并行开发分支下次发布前须保留本次移除和前一版折扣优化。旧代码保存在 archive/legacy-draft，后续迁移请使用独立的 cgp-kitbundle-draft 模块。
- 仅在本版本仍生效且出现回归时按授权恢复 kitbundle-perf-20261218-r1，这会重新显示旧菜单。

## 2026-12-18 · 多套装合单折扣（已上线）

- **状态**：正式店版本 kitbundle-perf-20261218-r1 已生效。
- **进度**：100%
- **一句话**：减少重复解析和套装检查，修复追加 SF075-GRIP 时整单折扣计算超限的问题。

## 🏁 最近完成

- 73 项测试和 120 种三套装组合通过，正式店 8 款逐一追加试算通过。原商品价格保持不变，未保存草稿。[核验记录](docs/releases/2026-12-18-discount-performance/README.md)

## 🔨 进行中

- 本次修复在独立分支完成，未修改并行开发目录、Stock 或主题。

## ⏭ 下一步

- 下次发布 KitBundle 前请合入此折扣修复，避免旧版计算逻辑覆盖线上版本。

## 2026-12-18 · 同事使用手册（已上线）

- **状态**：20 章手册、后台导航和受保护下载已正式发布，已用公司账号核验。
- **进度**：完成；12 项访问与下载测试、类型检查、lint 和隔离构建通过，真实阅读 / 搜索 / 目录跳转 / 完整下载通过。
- **一句话**：增加使用手册导航、目录、关键词搜索、打印 / 保存 PDF 及 Markdown 下载；仅已开通成员可读，不扩大业务权限。
- **内容**：账号角色、页面用途、Bundle 四页签、配件加购、赠品与 Included、Includes 卡片开关、手动共用、清单优先级、历史、通知、管理员设置、Smart Fusion 复用、检查步骤与常见问题；明确当前赠品自动同步关闭及 Draft 独立限制。
- **说明**：只更新手册、导航和只读访问范围；不修改活动、价格、共用范围、包装配置或 Shopify 前台扩展。
- **入口**：[在线使用手册](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/guide)；后台导航「使用手册」；支持打印 / 保存 PDF 和 Markdown 下载。后台 `kitbundle-guide-20261218-r2` 健康，九张业务配置表哈希一致。
- **手册源文件**：[详细手册](docs/manual/KitBundle-使用手册.md)；[发布记录](docs/releases/2026-12-18-user-guide/README.md)。

## 2026-12-18 · 团队后台、手动共用 Bundle 与清单（已上线）

- **状态**：用户授权检查后更新；正式后台、Lark 通道、Shopify 扩展及主题已发布，团队模式开启。
- **进度**：本次功能开发与发布完成；实际产品的共用范围和新清单由管理员逐套手动设置。
- **一句话**：同事可用 Lark 登录，经管理员开通后设置 Bundle／赠品／清单；增加历史、站内通知和管理设置。指定成员页直接选整套购买，共用同一规范规则与清单。

### 🏁 最近完成

- 正式入口 https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login ；真实公司管理员登录、选品器／款式、共用成员候选及清单编辑器通过。其他成员首次待开通，服务器校验查看／编辑／停用和页面权限。
- 实际保存默认通知规则，历史记录人员及成功结果，站内通知与个人已读验证通过；不外发 Lark 消息。
- Shopify `kitbundle-team-20261218-r1`、后台 `kitbundle-team-20261218-r3`；保留最新 Draft 两入口／权限、两个 Function WASM、线上库存接口实现与全部既有活动／配置。七个 CDN 资源和三个主题文件回读一致。
- 66 项应用、23 项共用／完整 Bundle Function 测试、25 组 cart guard 模拟及 Promo 登录契约通过。生产副本迁移／启动、构建、应用类型检查、业务源文件 lint 与 Liquid 校验通过；详细边界见发布记录。
- 原 7 份 Bundle 配置、17 活动及六张业务表哈希保持一致；Smart Fusion 选择套装 £375 和 No thanks 正常。新共用默认关闭、不批量迁移，Included 必带规则保留，赠品定时器仍 off。

### ⏭ 使用与验证边界

- 管理员在 Management 给已登录同事开通角色和页面；Bundle → Info 手动指定额外组成产品页，配置 What’s included 图文，产品默认／变体清单在 Packing lists。
- 未给真实产品保存新共用范围或清单；同页加购／清单用实际脚本浏览器样例及实际守卫模拟验证，未提交新的共用正式订单。权限异常和撤销以模拟身份覆盖，真实账号验证为管理员。
- 说明、校验清单与回退：[正式发布记录](docs/releases/2026-12-18-team-workspace/README.md)。保留此前 Draft 独立任务的验证待办。

## 2026-12-18 · Draft 套装搜索

正式发布 [kitbundle-drafts-20261218-r2](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301596569601)，发布时 Shopify 已回读 active。发布前比对发现 R1 缺少 12/14 的赠品选款与库存修复，因此未启用 R1。R2 使用 Shopify 回读的广州配置，仅添加 write_draft_orders 权限。发布确认清单里只有两个新后台操作及权限有差异。正式商品页的 addon-save.js、addon-save.css、cart-guard.js 上线前后逐字节一致，原折扣与校验程序均保留。随后另一条工作线发布了 [kitbundle-team-20261218-r1](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301605842945)，版本说明保留 Draft，已回读该版本配置仍含 write_draft_orders。不能用本次归档覆盖团队版本。 正式 Draft 菜单可见，授权更新后应用会话已确认 write_draft_orders。按 SF12-TW 命中 1 套，当前 7 个配置主品核对无漏项。应用端调用 draftOrderCalculate 被 Shopify 拒绝访问 CalculatedDraftOrder，需在[开发者后台](https://dev.shopify.com/dashboard/209995382/apps/399021932545/settings/protected_customer_data)处理 Protected customer data 一级权限。本人验证后确认 Store management 已保存，权限申请状态仍为 Draft（0/9），正式店重试两次均被拒绝。未选择姓名、电话、地址或邮箱字段，未代填数据保护问卷。试算通过前不要使用扩展开单。Draft 分支已修复配件请求返回顺序引起的误报，未重发团队版。 详见[发布记录](docs/releases/2026-12-18-draft-kitbundle/README.md)。

## 2026-12-14 · 库存显示和赠品选择（已上线）

正式版本 kitbundle-transit-20261214-r2 已启用。按允许的款式发送实际选择的赠品和数量，修正 SMART FUSION 的 RG82 被其他选项短暂替换的问题。伦敦有现货或净在途时隐藏外仓数量，仅外仓可供货时显示浅黄色 In transit。保留此前正式版折扣函数、购物车校验及赠品业务规则。36 项测试通过。详见 stock-dispatch-app/docs/releases/2026-12-14-stock-in-transit。


## 2026-12-14 · 套装与赠品正式修复及实车复核

正式版本 kitbundle-gifts-20261214-r4 已启用。通用赠品行显示数量前缀、款式图链和总价值，Included 保留 #。公开脚本与发布源码一致，折扣和结账保护函数逐字节保留。 [发布与验证记录](<../../Shopify Dev/product-updates/smart-fusion-lineup/docs/releases/2026-12-14-gift-audit-fixes/README.md>)

## 2026-12-14 · 三产品赠品与购买入口全面审计（未发布修复）

- **2026-12-14 全面审计完成，修复尚未发布**：检查19购买选择／76数量与拒赠状态、28直接切换、4宽76布局、Collection／搜索76选择及38加购请求，基础规则117与守卫21模拟通过。发现8项待处理：P1购物车整套1→2活动赠品仍旧数量（实车及线上双脚本回放确认）、P1CHF套装顶部仍基础价／划线未换算；推广赠品2x与合计值遗漏、款式图链、AIR3／4快速切图异常、AIR目录失败死按钮、Included内部#与链接、SF拒赠后偶发显示回退。当前三定制页仍非全站一个赠品渲染组件。实车完成4类并清空，后4类受429限流未完成本轮复查；未付款／建单／改库存／改配置／发布主题或App。详细证据、边界与修复顺序见smart-fusion-lineup/docs/audits/2026-12-14-full-gift-audit/检查报告.md。后续先修数量联动和外币，再收敛显示模块，不按每个产品单独补丁。

## 2026-12-04 Rod Clamp Included 已上线

- **2026-12-14 LIVE AIR 3两纯马达Controller Bundle已配置并上线**：用户同意283.60／347.35的单品现价合计，原saveConfig给6996881473615新增g_la3_20261214_la3_tw／grip，discountPercent=0、roundBundlePerUnit／storefrontHidden，参考划线303／378。17活动／其他索引／AIR4和Fusion六组保持；不新增纯AIR3赠品／Included，不恢复旧570整套。76计划／24页面／19正式选择／6卡片、3实际车和2浏览器侧车／库存模型通过并清空，旧570直加422。仅配置保存及4主题文件20261214-1，未部署App／Function、未改独立产品价／库存／订单。证据live-air-lineup/docs/releases/2026-12-14-air3-controller-kits/；此前307.80定价阻塞已解决。

- **2026-12-12 LIVE AIR最终停售范围修正（取代下条原生£307.80例外）**：用户明确所有带控制器组合必须新组件加购、旧价格；原生整套仅保留两AIR马达＋Fusion。AIR3旧57066415128954取消11渠道，连同AIR4四旧款逐一真实加购422。AIR3新组件£283.60低于要求£307.80，当前折扣只能减价，该新组合暂缓开放，不通过旧整套绕过。其他6控制器旧价保持，两AIR基础原生£189／289及赠品实车通过；KitBundle配置／17活动／Function／后台部署无改动。主题最终20261212-6、证据见live-air-lineup/docs/releases/2026-12-12-retire-remaining/。

- **2026-12-12 LIVE AIR 4 两纯马达控制器组合已设置，三页面入口上线**：用户授权LIVE AIR3／4一起更新；仅用原saveConfig给15184806510970新增g_la_20261212_la4_tw／grip，价格315／390（6.804734%／2.924704%，roundBundlePerUnit、storefrontHidden）。原四归档组、Fusion四组、17赠品活动与其他Bundle索引保持；用户明确保留AIR3纯马达Thumbwheel307.80，所以继续原生57066415128954，不写AIR3空配置、不调整独立组件价。含Fusion在两AIR页复用规范主品／既有四组，保证赠品及Rod Clamp Included一致；12实车及两浏览器侧车正确并清理，AIR4旧四款已原生下架422。无Function或App部署、库存或订单写入。主题证据 `../../Shopify Dev/product-updates/smart-fusion-lineup/docs/releases/2026-12-12-sitewide-fusion-kits/README.md`，配置证据在live-air-lineup/docs/releases/2026-12-12-live-kits/。

- **2026-12-11 Lens Gear Ring 每套两件已正式生效**：五条在用赠品活动仅改该商品 qty=2，经原 saveCampaign 同步至 Fusion／LIVE AIR 4／MINI 三主品六规则。其他 12 活动（含草稿）、六个 Bundle 索引／资格与其他赠品数量不变，无 App／主题部署、价格／库存／订单修改。已发布真实组件 32 项、Function 28 项、原生守卫数量增删 28 项通过；两个真实独立购物车确认 1 套齿圈 2 个免费／2 套 4 个免费，金额 £189／£750 正确并均清空。证据与定向回退 `docs/investigations/2026-12-11-gear-ring-quantity/README.md`。

- **2026-12-08 多 Bundle 库存选择接口已上线**：版本 `kitbundle-mixed-stock-20261208` 增加 Included 明确标记、组别与数量供 Stock & Dispatch 计算；不改加购、折扣、赠品规则。32 项原加购回归通过，正式 CDN 与候选一致；真实多组混选页面 / 购物车端到端验收因浏览器超时未完成。发布记录与回退边界见 `../stock-dispatch-app/docs/investigations/2026-12-08-mixed-selection/README.md`。

四个 SMART FUSION Controller Bundle 在原三件可取消赠品之外，自动附带 Rod Clamp Kit（57690599162234）一件／套；No thanks 不移除 Included，基础 Kit 1/2 与 Module 不附带。用户明确批准发布，并确认 KitBundle gift guard 已在 Checkout rules 启用。仅新配件改为 CONTINUE，库存 0 未改；设置 bundleOnly 不单卖标记、seo.hidden=1、专用无购买表单跳转模板。原五款、订单、四套价格和 17 条活动均保留。

发布 kitbundle-rod-included-20261204，后台增量镜像 43827342cc99b4c09d0ef73182009ae4ce5ef3924bd687e8dc42a4712a85a3cf 健康，临时滚动策略已恢复。Included 资格 35、购物车守卫 18、实际 CDN 组件联动 19 项通过；9 个独立真实购物车通过并清空，四套 £275/325/375/450、数量 2、拒绝赠品仍带 Included、基础三入口排除均正确。12 项保护检查确认原 18 主题文件与商品其余字段不变，只新增配件跳转模板。

验证边界：浏览器接口超时；匿名单加配件可进入结账页面，尚不能据此验证最终提交时的 Gift Guard 拦截。启用状态由用户确认，资格算法与已发布 Function 本地测试通过；未提交订单、未修改订单或库存数量。详细备份与回滚在 product-updates/smart-fusion-lineup/docs/releases/2026-12-04-bundle-included-part/。

# 进度 · KitBundle

- **2026-12-07 赠品完整流程再确认（仅文档更正）**：用户强调赠品不能在购物车单独调整。已联查items把主商品／Bundle关联赠品以sub:true输出、row在sub分支不渲染操作，以及主商品／整套数量与删除联动。No thanks私有记录附在最终保留的付费主商品上，随购买项进入订单，员工以已付款订单为准。聊天此前基于可单删赠品而要求付款后再重算的推断已撤回；规则写入AGENTS.md及本次发布README，无正式代码／配置／订单修改。

- **2026-12-07 赠品完整性与内部拒绝记录已上线**：用户批准修复，并要求员工可见／客户不提示的No thanks记录。active版本kitbundle-gift-integrity-20261207，仅addon-save.js改动：防加载失败静默漏赠品、额外赠品参考价和商品链接、明确拒绝时主商品私有属性_KitBundle gift selection。接受／重新接受／Module不误写、Included仍必带；订单后台随商品属性可查，购物车实际文本隐藏，结账按Shopify私有属性规则隐藏；未创建测试订单。正式CDN逐字匹配并32项再回归，8个独立实车核对两基础款／四Bundle／拒绝／数量2／收费Rod×3混单均正确并清空，原guard14＋7通过。原价格／Function／guard／后台服务／赠品配置／订单与库存未改，8商品稳定字段保留；库存主题模块独立更新未覆盖。旧订单#CGP127636缺赠品的历史原因仍不能确定，不补猜。发布包／备份／边界／回退见docs/investigations/2026-12-07-gift-integrity/README.md。

- **2026-12-04 SMART FUSION 组合库存接口已扩展上线**：用户批准恢复组合库存显示，固定只读库存范围加入实际随附 Rod Clamp Kit（57690599162234），其他配置与业务逻辑不变。广东以外现有 KitBundle 服务镜像 `sha256:63586c4697e9453386cbd5e32c072171eb1dc83bec8c946db19b7ecc9a02d242`，正式接口返回 11 个款式、包含随附品；正式网页四组合、数量和赠品选择已验证。部署时原实例退出缓慢导致接口短时 503，通过临时调整更新策略恢复后，原 Recreate 策略已还原；不改订单、库存或促销配置。主题接入及回滚证据见 Stock & Dispatch 的 `docs/investigations/purchase-stock-candidate/`。

- **2026-12-04 SMART FUSION截图定价已上线**：用户明确授权App定价更新并保留镜头活动，四完整组合现价275／325／375／450、独立划线432／507／450／599。模型支持六位百分比与可选roundBundlePerUnit／bundleCompareAtPrice，Price新增整套划线价、New price按组成便士舍入反算；Function只给显式启用组按单位金额计算，并匹配所选bid避免共享控制器串优惠。镜头活动对折后主商品额外10%，一支一套，控制器不加折；其他组旧逻辑、17活动和其他索引未改。72原回归＋41新增、11个真实匿名购物车及正式G前台60项离线联动通过。Shopify活动版本kitbundle-sf-prices-20261204，后台由原不可变镜像仅覆盖模型与产品编辑路由，最终R2镜像健康／哈希验证通过，部署策略还原Recreate；首轮超时自动恢复及Docker路径修正均有记录。未改订单／库存／凭证，无git push。证据及配置优先的有序回滚：产品项目docs/releases/2026-12-04-legacy-bundle-prices/价格上线与回滚说明.md。

- **2026-12-04 SMART FUSION G前台已通过产品主题接入**：后台四组仍storefrontHidden，只有G商品视图JSON副本开放以避免默认“No Bundle”卡回归；真实KitBundle卡片／实时价格／提交／赠品守卫保留，无app源码修改或部署。四套按第二步现价合计和三件赠品，基础Kit 1/2原1/2件不变。修复展示脚本先于KitBundle加载便退出的时序缺口；正式CDN与HTML的19项离线DOM交互检查通过，8次加购本地捕获。三主题文件发布，14其他文件及7商品配置／内容不变；浏览器接口超时，未声明实际桌面／手机视觉验收。整套库存接入交Stock & Dispatch，临时联系确认不会冒用基础马达货期。产品项目docs/releases/2026-12-04-step3-g-frontend/有证据与picker单文件回滚。

- **2026-12-04 SMART FUSION分步重启 · 后台Controller Bundle就绪，入口仍隐藏**：用户本步授权设置四套，最新要求保留基础Kit 1/2原赠品，仅完整Controller Bundle统一三件。保持四组ID、真实独立控制器绑定和零新增折扣；通过既有saveConfig仅给两条0.75Nm组补Rod Ring，与基础赠品合并后四套各为Gear Ring／82mm Rod Ring／Round Handle H1一件，无重复。17活动及原六归档组未改，四组storefrontHidden仍true，未重开用户否决的默认前台卡片。19项Function配置检查、7个实际匿名购物车和13项读回通过，车均清空；新鲜备份完整，单独回滚工具已准备。无业务源码修改／app部署／主题推送／订单或库存写入。前台G版接入属于后续一步，库存算法交Stock & Dispatch新专用对话；以产品项目 `docs/releases/2026-12-04-step2-controller-bundles/设置与回滚说明.md`为本步依据。

- **2026-12-04 最新回退状态：SMART FUSION 混合版已暂停、回退核验通过**：用户指出正式默认卡片展示不符合 G 版要求，明确要求恢复。四个新组已 `storefrontHidden`，前台停用、后台保留以维护既有购物车资格；两条扩展赠品活动已按原流程恢复并读回 before。全部 12 个主题文件逐字回读一致，正式 gift stamp 与原归档组一致，新组入口均停用、activeBundles=0；商品与内容 77 项一致。原 Kit 1–4 的真实独立购物车价格及 1／2／3／3 件零元赠品均通过，Module 单加 £65 通过；桌面及 390px 五款价格／SKU／条码／赠品显示与手机比较弹窗通过。USB updater 当前 DRAFT 的原 Included 路径缺口未改，不能宣称五款附带品全通过。原 G 预览为后续唯一界面基准，未获新指令不得继续上线。下方 12/03“本地未发布”等是更早历史，当前以本条及产品项目 `docs/releases/2026-12-03-hybrid-live/回退报告.md`、`rollback-settings-verification.json` 为准；未回填库存、撤订单或整库覆盖。

- **状态**: 公开分发(非 Plus 也能用 Function)· **已部署到正式店铺 cinegearpro,真实测试中** · **目前仅自家店使用**(2026-09-29 用户确认)· App Store 提审待定
- **进度**: 88%
- **一句话**: Bundle & Add-on 的 **Function 版**,拆成可上架 Shopify App Store 的独立公开 app(公开分发用 Function 不要求商家 Plus)—— bundle / 配件加购 / 赠品 折扣 + Billing 订阅 + freemium gating。**已装上 cinegearpro 正式店铺开始实测。**
- **分类**: Shopify App

## 🔨 进行中
- **2026-12-10 新加坡迁广州核验**：KitBundle 广州后台可打开，活动数据可见；新加坡旧地址转发已于 2026-12-10 清理，店铺正式主题检查无旧域名。共享数据库已设置每日备份并在隔离环境恢复；真实下单、购物车端到端和旧 Railway 历史仍需核验。
- **2026-12-03 SMART FUSION 混合版（本地实现，未发布）**：四个真实组件 Bundle + 完整付费组合赠品资格；前台／后台可维护组内 gifts，原有活动赠品、Included 和旧购物车保留。新增只隐藏入口的 storefrontHidden，使回滚 UI 后旧车仍保留免费资格；零附加折扣组可显式 allowMainComboDeal，保留原镜头活动在基础商品的资格，控制器不加折。产品页发布实际购买组成事件供库存模块读取。新增固定商品范围、只读 available／未收货发货单 ETA 接口 api.smart-fusion-stock（30 秒缓存／失败关闭），不调用订单或库存写接口；候选增加两项读取调拨／发货单权限，正式商店尚未授权。后台 36、规则 67、购物车 14+7、本地发布／停用和并发编辑防覆盖检查通过，构建／业务 lint 通过（12 条既有警告）。四套金额与真实提交内容、旧链接、赠品取消和数量在产品项目隔离浏览器检查通过。应用、Function、正式配置和主题均未发布／写入；下一步为确认应用发布与只读权限，再做真实发货单及购物车验收。详见产品项目 docs/releases/2026-12-03-hybrid-live/。
- **2026-11-21 Includes 卡片显示开关（kitbundle-132 已发布，待用户验收）**：Railway 后台和新增字段迁移成功，Shopify 版本列表已确认 132 为 active；本次未保存或关闭正式活动。
- **2026-11-17 统一加购按钮 ✅ 已上线(kitbundle-129 + 正式主题)**:KitBundle 按钮改成和主题一样(黄底黑字、全大写细体、无图标、hover 划黑),左数量右按钮,总价框去掉、金额进按钮(ADD TO CART - £65.00 / ADD 3 ITEMS TO CART - £289.00),加购转圈;对比页 `docs/releases/2026-11-17-unified-atc-button/index.html`;**同日按 Moment 改成 Geist 12px 常规、字距 0.12em(kitbundle-130 + 主题字体文件)已上线**
- **赠品模块独立化**(蓝图见 `GIFTS-PLAN.md`)—— 步骤 1 ✅;步骤 2 进行中:2a 同步引擎 + 新触发方式 ✅ → 2b 多选多 / 一样送多份 ✅ → 2c 冲突优先级 ✅ → 2d 编辑页覆盖预览 ✅;步骤 3「定时」✅;**2026-09-30 用户反馈优化四批 ✅ 已上线待验收**;下一步:**条款板块**(方案待用户确认),之后满额赠
- **正式店铺(cinegearpro)真实测试** —— 收集反馈、修实际环境暴露的问题

## ⏭ 下一步
- **赠品步骤 2 · 合集 + 多种赠送方式**:同步引擎(商品/集合 webhook,新进集合的产品自动覆盖);Tag / 品牌 / 类型 / 全店触发 + 排除;多选多、一样送多份;冲突处理;编辑页覆盖预览
- **赠品步骤 3 · 定时**:内置定时器到点上下架、状态流转、日历
- **独立 Bundle 页面**:单独页面显示店铺所有套装(用户 2026-07-29 定)
- (待定)App Store 提审:目前仅自家店使用,是否上架待用户决定

## 🏁 最近完成
- **2026-11-30 Sealos 恢复**：已发布 `kitbundle-sealos-20261130` 并验证后台；17 条活动从 2026-11-25 本地备份恢复；Shopify 现有 437 条赠品标记与活动内容一致，3 个套装商品索引、467 条覆盖索引、429 个标记哈希已重建。 旧操作记录、活动事件与订单包含项历史尚未取回。自动同步 KB_GIFT_SCHEDULER=off，等待单独确认恢复。#CGP127571 和 #CGP127551 均无赠品行，后一单早于 Railway 停服；两单原因未确认，未修改历史订单。 记录：`docs/releases/2026-11-30-sealos-recovery/README.md`。
- **2026-11-25 MINI Smart Fusion加入兼容镜头加购优惠（已生效）**：原SF-DZOFILM活动camp_dnfqkkvh新增MINI产品6996881473615，仅允许Motor + Smart Fusion款式57593065013626，10%及每支镜头一件额度与原Smart Fusion共用。完整备份17条配置和420款标记，原保存/同步逻辑执行后全量读回通过，其它16条活动保留，未改应用代码/部署、商品价格或Collection。MINI搭配价£170.10已实际购物车验证；另有9组使用真实标记的本地逻辑检查通过，余下实网组合因网站验证页暂未完成。记录：`/Users/chillmungc/Vibe Coding Dev/Shopify Dev/product-updates/smart-fusion-lineup/docs/releases/2026-11-25-mini-lens-deal/`。
- **2026-11-21 Included 活动可隐藏产品页卡片（kitbundle-132 已上线）**：用户希望保留自动带部件，只关闭前台 Includes 卡片
  - ⚙️ 活动编辑页 → Storefront → Included 模式下新增「Show Includes card on the product page」，默认开启；每个活动独立保存，复制为草稿时保留选择，修改历史记录开关变化。
  - 👀 关闭只影响产品页卡片；活动优先级、适用款式、购物车自动带部件 / 数量 / 删除同步、「不单卖」标记及结账校验规则保留。产品页仍不重复加部件。
  - 🗄 新增 `showIncludedCard` 字段和迁移 `20261121000000_included_card_visibility`，旧活动默认显示；产品标记只在关闭时多写 `showIncludedCard:false`，旧标记继续兼容。
  - ✅ 本地验证：后台 25 个测试、购物车 14 个模拟、浏览器前台 6 种显示组合通过；Prisma 校验和客户端生成、构建、业务源文件 lint、差异格式检查通过。测试文件原有 Jest / import-first lint 配置问题另记在发布说明。
  - 📁 设置截图、验证及发布记录：`docs/releases/2026-11-21-included-card-visibility/README.md`。用户同意后已推送 main；Railway 部署 `f2af1849-454a-4be3-9e2f-d4dcc797087e` SUCCESS，日志确认新增字段迁移成功和服务启动；Shopify `kitbundle-132` active。正式页面交互验收未完成：浏览器受用户操作打断，普通 HTTP 取页面返回 429；本次未保存正式活动或改购物车。
- **2026-11-18 产品页重新显示「随产品附带」(kitbundle-131 已上线并实测;还原 `npx shopify app release --version kitbundle-130`)**:用户发现 SMART FUSION 选「Smart Fusion」款式时产品页看不到 Upgrader
  - 👀 「随产品附带」活动重新在产品页列在「Includes」下(无价格、不用勾选),只在活动适用的款式显示,切款式跟着变;11/09 起这块被整段过滤掉了
  - 🛒 加购仍然只加主产品,配件照旧由购物车守卫加(不会加两份);只有随产品附带活动的产品不会接管主题的加购按钮
  - 📝 后台选项说明改成「Listed under “Includes” on the product page」
  - 🚀 上线后正式店实测:前台脚本已是 kitbundle-131;Smart Fusion 显示 Includes、加购只发主产品 1 件;切 + Motor 送 2 件配件照旧带上
  - ✅ 上线前正式店产品页 iframe 换脚本实测:Smart Fusion 显示 Includes、按钮「Add 2 items」;切 + Motor 消失、显示送 2 件配件;拦截加购请求只有主产品 1 件
  - 🧭 起因:同事把原活动「SMART FUSION only USB」改成 3D Air 送 KANDAO,Upgrader 掉了「不单卖」标记出现在合集;用户已复制新建同名活动
- **2026-11-11 部分数量折扣不再拆行 + 赠品跟着主产品(kitbundle-128 已上线并实测)**:用户发现主产品改成 2 个后变成两行、赠品出现数量框
  - 🧾 折扣程序:只给一行里部分数量的折扣(加购优惠 1 配 1、套装多出的配件、超量赠品)改成整行同额固定金额,Shopify 不再把一行拆成两行(购物车和结账都是一行);测试 48 个(新增 wholelines.test.js,用 Shopify 官方格式校验)
  - 🎁 购物车守卫:赠品跟着主产品数量上下变(原来只会跟着减);客人删掉的赠品不加回;模拟 13 个场景全过
  - ✅ 正式店实测 Smart Fusion + Motor 1 → 2 → 1:一行、Combo deal −£28.90 对、赠品 ×2 → ×1;还原 `npx shopify app release --version kitbundle-127`
- **2026-11-10 卡片 / 搜索加购自动带默认赠品(kitbundle-127 已上线并实测)**:用户发现从合集卡片 / 搜索卡片加购不会带 KitBundle 赠品,选「自动带上默认赠品」
  - 🎁 主产品不是在自己产品页加购时(卡片、搜索、推荐、快速加购),购物车守卫按产品页默认勾选加赠品:全部送 = 全部;选 N 个 = 前 N 个有货的;用允许的款式;每件主产品一套
  - 🙅 客人在购物车删掉的赠品,本次浏览不再自动加;产品自己的页面照旧由选择器决定(含 No thanks)
  - ✅ 本地模拟 `node tests/cart-guard-gifts.sim.mjs` 11 个场景全过;正式店实测 Smart Fusion + Motor 卡片加购自动带 2 个免费赠品;复位 `npx shopify app release --version kitbundle-126`(见 docs/releases/2026-11-10-card-gifts)
- **2026-11-10 防薅羊毛实测 + 修漏洞**(提交 f6e6c9e,**kitbundle-126 已上线并线上实测通过**,复位办法见 docs/releases/2026-11-10-abuse-fix;用户要求「怕 bundle 客人超买 / 钻空子 / 免费或低价拿产品」):
  - 🔍 正式店实测(绕过网站脚本直接改购物车,模拟懂技术的客人):赠品不买主产品 / 超量 / 换款式 / 套别的活动 / 编活动号 / 主产品冒充赠品,全部原价 ✅;旧套装(Bundles.app,Smart Fusion + Motor)配赠品、单品冒充套装拿赠品、超量都守住 ✅
  - ❌ 正式店上证实的漏洞:套装(Thunderbolt PK0003)把主产品或配件换成套装没提供的款式,仍然打 10% → 已修,上线后实测原价
  - 🔧 一起修:免费配件组不查主产品款式;隐藏中的组仍生效;限时折扣件数不分款式;免费送的东西被当成「已购买」去换赠品 / 加购优惠 / 通过结算拦截
  - ⚠️ 结算拦截(gift-guard)实测没拦:只放「#Upgrader for Live air 4 Smart Motor」(£0,不单卖)直接进结算页,显示「Your order is free」无报错 → 要管理员在 Settings → Checkout → Checkout rules 打开 KitBundle 的规则(用户账号无权限看)
  - ✅ 测试:折扣程序 44 个 + 结算拦截 9 个通过
- **2026-11-09 包含项购物车同步修复**(用户实测 kitbundle-123 发现;代码已推,**待 app deploy**):
  - ⚡ 购物车改主产品数量 / 删除时,把主产品和它的配件合成**一次**修改发出去(拦截主题的 /cart/change 改成 /cart/update),不再先改主产品、过半秒再追配件;连点「+」也不会错位
  - 🧷 配件行靠页面上的「Included with:」直接认出来,主题一渲染就隐藏价格 / 数量框 / 删除键,中间不会有「像普通产品」的空档;万一点到配件的数量,也会被改回主产品件数 × Qty
  - ✅ 本地模拟(含 250ms 网络延迟):连点 + + +、减数量、删主产品、两个款式混在一起、直接改配件数量,都一次到位
  - 🚀 kitbundle-124 已上线并线上实测:产品页加购自动带 USB、抽屉连点三下 + → 主产品和 USB 一次同时变 4、删除主产品 → 两者同一次请求删掉
  - 🎁 顺手修:同一个免费赠品分在两行时(标签不同),数量按合计封顶(以前按每行算,1 个主产品可以留 2 个赠品)—— kitbundle-125 已上线,线上实测多出的一行被自动删掉
- **2026-11-09「包含项」改成像套装一样在购物车里处理**(代码已推,**待 app deploy**;「下单后改订单」方案用户否决,已撤回):
  - 🙈 产品页不再显示「Includes」;主产品从**任何地方**加进购物车(产品页、合集 / 搜索快速加购、别的 app),购物车守卫自动把配件加上,数量 = 主产品件数 × 配件 Qty,主产品改数量 / 删掉配件跟着变,配件被删会自动加回
  - 🛒 购物车里配件排在它的主产品正下方、缩进,不显示价格(写「Included」)、没有数量框和删除键、点不进产品页,名字去掉「#」;行属性「Included with: 主产品 (款式)」说明属于哪个产品
  - 🚫 有包含项的产品页隐藏「Buy it now」(它会绕过购物车)
  - 🧩 购物车守卫 app embed 把购物车里产品的标记一起带给页面;别处加进来的新产品读一次它的产品页拿标记(本次浏览缓存 10 分钟)
  - ✅ 按线上主题(Elonix)购物车结构本地模拟测试:快速加购自动加配件、改数量、删主产品、两个款式各自一组、不符合的款式不加、配件被删补回
- **2026-11-05 包含项不能点 + 购物车守卫**(代码已推,**待 app deploy**):
  - 🚫 产品页「Includes」里的配件不再是链接(图和名字都点不进产品页)
  - 🛡 新 App embed「KitBundle cart guard」(主题编辑器 → App embeds 打开一次):主产品删掉 / 减少后,对应的赠品 / 包含项自动删掉 / 减到相符数量;购物车里包含项的产品链接去掉
  - 🏷 赠品行多三个隐藏属性 `_cgp_main`(主产品款式 id)/ `_cgp_per`(每件主产品配几件)/ `_cgp_inc`(包含项);只管本版本之后加进购物车的行,旧行照旧(结账校验仍兜底)
- **2026-11-05 赠品「包含项」+「不单独销售」**(kitbundle-120):
  - 🧾 活动可选「Included with the product」:产品页显示「Includes」(不显示价格 / FREE / No thanks),购物车行写「Included with: …」,结账折扣名 INCLUDED
  - 🔒「Not sold separately」:同步给赠品产品打标记(custom.kb_gift_only + seo.hidden),它自己的产品页去掉加购按钮;新增**结账校验程序 gift-guard**:没有足够的主产品就下不了单(规则同折扣:日期、允许的款式、多活动优先级),快速结账也拦
  - ⚠️ 需在 Shopify 设置 → 结账 → Checkout rules 里启用「KitBundle gift guard」一次
  - 对客文案去掉内部「#」前缀,行属性用括号代替破折号
- **2026-10-27 加购优惠的结账折扣名写「extra」**(版本 kitbundle-119,用户自己跑的 app deploy):
  - 🏷️ 打折的产品本身在打折(有划线原价)时,结账 / 购物车的折扣名是「Bundle offer: extra 10% off」;没在打折还是「Bundle offer 10% off」。折扣程序多读一个购物车行的划线价 `compareAtAmountPerQuantity`
  - ✅ 实测:Smart Fusion £65(原价 £99)+ 镜头 → 购物车显示「Bundle offer: extra 10% off」,£58.50;一支镜头只打一件;前台模块 addon-save.js / .css 发布后照常加载
- **2026-10-26 按选项值排除款式(Smart Fusion × 兼容镜头:无反卡口不算)**:
  - 🚫 活动的「Exclude」里新增「Variants with these option values」(比如 RF、L、X、Z、MFT、EF-M、DL):产品里选项值命中的款式不算触发,产品的其他款式照样算;全部款式都命中的产品不算
  - 🔁 同步时读触发产品的款式选项(只读),把允许的款式写进产品标记的 `triggerVariants` —— 折扣程序本来就认它(别的款式不打折),**不用重新部署 Function**;主题读同一份决定镜头页卡片显示 / 隐藏
  - 🔤 匹配不分大小写、忽略「Mount」、按整词(L 匹配 L-Mount / Leica L,不匹配 PL;EF-M 不匹配 EF)
  - 🔗 网站更新中心一键开加购优惠可带 `exopt=RF,L,…` 预填
  - 🗃 迁移 `20261026000000_gift_exclude_options`(GiftCampaign 加 excludeOptionsJson);测试:匹配规则 3 个 + 引擎全量 / 单产品同步一致 1 个
- **2026-10-23 从网站更新中心一键设加购优惠** —— 网站更新中心(联合推广)里点「在 KitBundle 设置折扣」,直接打开一个**已经填好**的新加购优惠:
  - 🔗 带过来的参数:`?deal=1&pct=&title=&trigger=<兼容产品合集>&reward=<推广产品合集>`,类型自动选 Add-on deal、触发 = 兼容产品合集、打折 = 推广产品合集、全部款式参与
  - 👀 只是预填,人检查后点保存才生效;合集 id 只认 `gid://shopify/Collection/<数字>`,查不到的合集留空
  - ✅ 网站更新中心那边读兼容产品上的 KitBundle 标记判断「已生效」,生效后按钮改成打开这条已有活动,不会重复建
- **2026-10-22 加购优惠(Add-on deal)** —— 给 Smart Fusion × 兼容镜头联合推广用(网站更新中心同步「兼容镜头」合集当触发条件):
  - 💸 赠品活动多了一种类型「Add-on deal (% off)」:买触发产品 → 奖励产品打 N 折(默认 10%),**每买 1 件触发产品只给 1 件奖励产品打折**(多件时先给最贵的)
  - 🛒 折扣程序按**产品 id** 认奖励产品,不管是从它自己的页面、合集页还是搜索加进购物车都算(赠品仍要 `_cgp_gift` 标记);捆绑 / 配件里的不重复打折;日期、款式限制照旧
  - 🧩 产品页的赠品选择器忽略加购优惠(不会把 Smart Fusion 写成 FREE);没东西可选时顺手清掉残留的「Loading…」
  - ⏱ 有按合集触发的加购优惠时,定时器每小时全量对一次(合集成员由网站更新中心每小时同步)
  - 📦 打折产品也可以选**合集**(用户:Smart Fusion 合集里的产品 = 打折产品,所有选项都参与;以后「买镜头再买转接环打折」同一套):同步时把合集成员展开进产品标记,合集变了(webhook / 每小时)自动跟上
  - 🗃 数据库加三列 `kind` / `dealPercent` / `rewardCollectionsJson`(迁移 20261022000000_gift_deal);测试:折扣程序 9 个新用例 + 编译后程序跑一单(2 镜头 + 3 Fusion → 2 套 9 折)+ 引擎 1 个;顺手修了过期的 no-discounts 测试数据
- **2026-09-30 赠品反馈优化(四批,kitbundle-115/116)**:
  - ⏰ 定时改为**到点精确触发**(按下一个开始/结束时间设定时器 + 30 分钟兜底,保存后重排);产品页活动结束时**立即隐藏赠品并交还主题原加购按钮**,无活动时不接管按钮
  - 🎁 **每个赠品单独数量**(默认 1,旧活动沿用原统一数量);Function 每个赠品封顶 = 主品数 × 该赠品数量;Reward 例子改用「main product / Gift 1」中性标识
  - 🧩 **触发条件模块重做**:All products 开关 + 产品 / 合集(按钮在各自标题旁)+ 一行 Filters 小标签(Tag / Brand / Type);**排除同样结构**,新增按合集 / 品牌 / 类型排除
  - 🃏 活动列表改**卡片**,右上角图标操作,每张可单独展开详情,赠品显示数量 / 价格 / 各仓库库存
  - 📦 Products / 赠品页显示**各仓库实时库存**(新增 read_inventory、read_locations 权限,需在后台同意更新),赠品页加价格;Products 筛选文案说清楚
  - 📅 日历支持**周 / 月 / 季度**
  - 🧺 **赠品池**:Gifts 页签改为 Gift pool,可加入备选赠品、看哪些还没送、一键新建活动或加到已有活动;活动编辑页有「From the gift pool」快捷添加
- **2026-09-30 赠品步骤 3 · 定时**:
  - ⏰ **内置定时器**(随服务启动,每 10 分钟):活动开始 / 结束时间一到自动上下架,结账端精度从「天」提到约 10 分钟;每天一次完整对账;数据库锁 + 上次检查时间,重启 / 部署不会漏掉时间点;已卸载 app 的店自动跳过
  - 🏷 **活动状态**:草稿 / 已排期 / 进行中 / 已暂停 / 已结束(原「停用」改名「已暂停」);产品标记只写**此刻进行中**的活动
  - 📋 活动列表:Paused / Draft 筛选、「Starts in / Ends in」提醒、**Duplicate** 复制为无日期草稿、「Auto schedule」状态行 + Run now
  - 📅 **Calendar** 页签:按月看所有活动的时间条,按状态着色
  - 🧪 引擎 + 定时器测试 10 个
- **2026-09-30 赠品步骤 2d · 保存前覆盖预览**:活动编辑页新增「Coverage preview」,按未保存的设置算出会覆盖哪些产品(和保存后的计算完全同一套逻辑),对比已保存版本显示 +新增 / −移除 和「将不再送赠品」清单;改了触发条件后提示重新预览;只读不写
- **2026-09-30 赠品步骤 2c · 多活动冲突处理**(kitbundle-114):
  - ⚖️ 每个活动有**优先级** + 「能否与其它活动叠加」开关(默认叠加)。同一产品多个活动时:最高优先级若独占 → 只送它;否则送所有可叠加的,独占的被挤掉
  - 🕒 在**结账和产品页当下**按当天有效的活动判断(未开始 / 已结束的独占活动不会挤掉正在进行的)
  - 🖥 编辑页新增「If a product is in several campaigns」:开关 + 优先级 + 「和哪些活动共用产品、谁赢」;Products 视图标出「Not given」的活动;活动列表显示 Exclusive / Priority
  - 🧹 Reward 卡片重做(真实产品名举例)、删掉容易误解的「First gift only」(旧活动保留为 old mode)
  - 🧪 Function 测试 11 个(新增 3 个冲突场景)+ 本地产品页实测
- **2026-09-30 赠品步骤 2b · 多选多 + 一样送多份**(kitbundle-113):
  - 🎁 统一规则:从 N 个赠品里选 k 个,每个 q 份,**买几台送几套**(Fixed=只送第一个、Choice=顾客选 k 个、All=全送)
  - 🛒 产品页:k>1 变成复选框,显示「Choose 2 · 1 selected」,选满后其它变灰;No thanks 一键全取消;q≥2 显示「FREE ×2」
  - 🔒 结账:每个赠品免单上限 = 主品数 × q;超过 k 种时**最便宜的 k 种免单**,其余原价;旧活动行为不变
  - ⚠️ 行为变化:Choice / Fixed 模式以前买 2 台只送 1 份,现在按用户定的「一对一」送 2 份
  - 🧪 Function 赠品规则测试 8 个(`extensions/addon-discount/tests/gifts.test.js`)+ 本地店铺预览实测加购数量
- **2026-09-30 修复:服务器 Node 18 → 22**:Node 18 没有全局 crypto,所有 webhook 签名验证都失败(被当成 401 拒收),自动同步 / 卸载通知都受影响
- **2026-09-30 赠品步骤 2a · 同步引擎 + 新触发方式**:
  - 🏷 活动可以按 **Tag / 品牌 / 产品类型 / 全店** 触发,并可**排除**某些 tag 或产品(排除只作用于规则,直接选的产品永远算)
  - 🔄 **自动同步**:产品改 tag / 品牌 / 类型、合集增减产品,几秒后自动更新赠品标记(products/*、collections/* webhook,防抖 + 自身写入回声过滤)
  - 🐛 **修复**:产品被移出合集后赠品标记不清除、还能继续拿赠品 → 现在按「上次标过的 + 现在该标的」对比清理
  - ⚡ 只写有变化的产品(GiftStamp 表记住每个产品上次写的内容);产品标记去掉了没人用的整份触发清单,体积大幅变小
  - 📋 活动列表显示「上次同步时间 / 更新了几个产品」;Re-sync 按钮统一为完整同步
  - 🧪 引擎端到端测试 6 个(`npx vitest run --config vitest.config.mts`)
  - 决定:多选多超出 k 种时,免单取最便宜的 k 种,其余原价(用户 2026-09-30)
- **2026-09-30 后台界面重做 · 第 3 批(完成)**:
  - 🎨 产品编辑页(套装 / 配件设置)换成新组件库,逻辑一行没动:信息 / 产品 / 价格 / 限时 四个分页、拖拽排序、变体选择、三联价格计算器、归档都保留
  - 🧹 整个后台不再加载 Polaris(约 430KB 样式 + 组件代码),只剩独立登录页还用
  - 🧪 本地预览工具 `preview/`(不入库)可以用样例数据直接看后台页面效果
- **2026-09-30 后台界面重做 · 第 2 批**:
  - 🎨 首页、Products、Bundles、Add-ons、Settings、Plan 全部换成新组件库(统一 1240px 宽度、同一套卡片 / 列表 / 按钮样式)
  - 🧭 Products / Bundles / Add-ons 合成「Offers」分区,顶部分页签切换
  - 🖱 列表整行可点进编辑页;首页统计卡可点击跳转
  - ⚡ 这些页面的前端代码从依赖 Polaris 变为每页 1–2KB
- **2026-09-30 后台界面重做 · 第 1 批(赠品页)**:新建轻量组件库 `app/ui/kit.tsx` + `kb.css`,赠品 5 个页面迁移完成
- **2026-09-30 赠品步骤 1「独立管理界面」上线**:
  - 🧭 Free gifts 有了自己的导航:活动 / 产品 / 赠品 / 品牌(和 bundle 界面分开)
  - 📦 **产品视图**:每个产品送哪些赠品、来自哪些活动、怎么被纳入(直接 / 某集合);按品牌 / 活动 / 状态筛选;标出同时在多个进行中活动里的产品
  - 🎁 **赠品视图**:每个赠品被多少产品在送、当前库存(缺货 / 低库存标色)
  - 🏷 **品牌视图**:按品牌汇总,点进去看该品牌产品
  - 🔧 **修复**:按集合触发原来只取前 250 个产品,超过的结账拿不到赠品 → 已改为完整翻页
  - 🗄 新增覆盖索引表 `GiftCoverage`(正式库迁移已成功执行)
- **2026-09-22 ~ 09-29 赠品 / 加购 / 样式一轮大改**(kitbundle-89 → 111):
  - 🎁 **赠品**:按变体送 + 触发主产品按变体触发(折扣 Function 强制校验,防薅羊毛);三种模式 Fixed / Choice / **All(全送)**;All 模式**每个赠品一对一封顶**(堵住"删便宜赠品、加贵赠品"漏洞);No thanks 联动取消;**只配赠品没配 bundle 的产品也能正确带赠品加购**
  - ⏰ **限时赠品结账端强制**:过期 / 未开始的活动在结账时不再免费(Function 读店铺本地日期);前台显示「Offer ends …」,赠品行带可见属性「Free until …」(购物车 / 结账 / 订单 / 拣货单都看得到)
  - 🏷 折扣名统一 **FREE GIFT**(去掉 emoji,打单不乱码)
  - 🛒 **加购按钮**:替换主题按钮,并镜像其文字(Pre-Order Now)/ 禁用 / 字体 / 圆角 / 高度;"接管原生按钮"方案因预售 app 抢按钮被否
  - 🔢 **总价条**:数量框与 items / 总价两个独立盒子并排,随变体 / 数量 / 赠品实时变化
  - 🎨 **样式**:"拆盒子极简"方案被否已回退;改为对齐主题 Stock Availability 卡片(底色、6px 圆角、标题字号);赠品行单行标题 + FREE 在前;赠品标题颜色可在主题编辑器设置
  - ⚙️ **后台**:每个 bundle / add-on 可单独切换前台显示 / 隐藏
- **2026-07-24 上线安装到 cinegearpro 正式店铺,开始真实测试**:
  - **兼容 Stock Availability 插件** —— 同步显示库存信息
  - 同步显示 **Pick-Up(自提)信息**
  - 更新**购物车按钮样式**
  - 新增 **App 样式设置**(初步:主题色、激活色等)
- **07-20 计费/修复**:Pro 计划改 **$29/月 + 7 天试用**(原 $9.99/14 天);修 discount 状态误显示 "Not active"
- **beta1**(07-17~07-20,48 提交):
  - Phase1:从 bundle-addon-app fork,独立 app + Function 扩展;**非 Plus dev store Function 折扣验证通过**(购物车三件全打折);合规 webhook
  - Phase2:afterAuth 自动激活 Function 折扣(ensureFunctionDiscount)、删原生折扣 accessories 系、品牌化标题、干净卸载、非 Dawn 主题购物车兜底
  - Phase3:Billing API(Pro $9.99/月 + 14 天试用)、freemium 服务端 gating(Free=1产品+1赠品)、隐私政策公开页、listing 文案初稿、FREE_SHOPS 白名单(自家店免费)
