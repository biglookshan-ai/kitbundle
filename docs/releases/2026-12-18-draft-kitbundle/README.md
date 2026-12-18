# KitBundle 手动开单 · 2026-12-18

正式发布 [kitbundle-drafts-20261218-r2](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301596569601)，发布时 Shopify 已回读 active。发布前比对发现 R1 缺少 12/14 的赠品选款与库存修复，因此未启用 R1。R2 使用 Shopify 回读的广州配置，仅添加 write_draft_orders 权限。发布确认清单里只有两个新后台操作及权限有差异。正式商品页的 addon-save.js、addon-save.css、cart-guard.js 上线前后逐字节一致，原折扣与校验程序均保留。随后另一条工作线发布了 [kitbundle-team-20261218-r1](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301605842945)，已在版本页核实保留两个 Draft 入口及 write_draft_orders。不能用本次归档覆盖团队版本。

正式 Draft 菜单可见，授权更新后应用会话已确认 write_draft_orders。按 SF12-TW 命中 1 套，当前 7 个配置主品核对无漏项。应用端调用 draftOrderCalculate 被 Shopify 拒绝访问 CalculatedDraftOrder，需在[开发者后台](https://dev.shopify.com/dashboard/209995382/apps/399021932545/settings/protected_customer_data)处理 Protected customer data 一级权限。本人验证后确认 Store management 已保存，权限申请状态仍为 Draft（0/9），正式店重试两次均被拒绝。未选择姓名、电话、地址或邮箱字段，未代填数据保护问卷。试算通过前不要使用扩展开单。Draft 分支已修复配件请求返回顺序引起的误报，未重发团队版。

经用户授权，单独建立 CGP-KitBundle Draft 自用应用，源码在同级目录 cgp-kitbundle-draft。保留原团队版本，不从此处部署独立应用。其入口以 CGP · 开头，开发与验证进度以独立应用的 PROGRESS.md 为准。

- **状态** 已发布独立版本 [cgp-kitbundle-draft-2](https://dev.shopify.com/dashboard/209995382/apps/461756563457/versions/1301631205377)，还未安装到正式店。
- **进度** 已核实 active，两个操作的 11 项构建测试通过。正式商品配置只读核对了 8 套，未创建或修改草稿。SF12-TW 默认 2 件付费商品、1 件 Included、4 件赠品。拒绝赠品保留 Included。
- **下一步** [分发页面](https://dev.shopify.com/dashboard/209995382/apps/461756563457/distribution)要求开发者本人身份验证，Custom 目前禁用。验证后选择 Custom，仅绑定 cinegearpro.myshopify.com。一级权限 Store management 已按开发用途预选，须回读自用分发授权。不要申请姓名、电话、邮箱或地址。安装后先实际试算，确认赠品为零、普通商品未被误折和数量正确。

## 店员操作

- 在 Orders → Drafts 的 More actions 选择 **Create draft with KitBundle**，或打开已保存、未发送账单的草稿，从 More actions 选择 **Add KitBundle**。先保存当前编辑。
- 输入组合码（如 SF12-TW）、主品名或配件名，选款式、套数和赠品。No thanks 只放弃可选赠品。Review prices 先试算，再选择创建或加入。不会发送账单或完成订单。
- 自动优惠对整张单生效。检查原有商品的价差提示。商品小计不代表客户最终应付金额，确认后核对 Shopify 的市场定价、运费、税和折扣。保存后 Shopify 将组件显示为独立行，在原生编辑器调数量不会自动联动，请同步核对所有组件和赠品。
- 出现保存结果不确定提示时先回 Drafts 查看，不要立即重试。已发账单或合计超过 100 行的草稿不追加。

## 运行方式与边界

两个 Admin Action 共用同一套组件，使用当前员工的在线 Shopify 权限。需要应用 write_draft_orders 和员工草稿管理、折扣权限。扩展直接查询 Shopify，使用 2026-10 Admin GraphQL。搜索读取有 kb 前缀标签的在用商品和三个定制页主品，再检查 custom.addon_config。若旧商品缺标签需重新同步。八个定制组合按前台开放的组 ID 识别，普通隐藏、编辑中和已归档的组排除。新开定制页面需同步维护 kits.js 中的 customPages。

写入前重新加载商品和试算，校验款式、数量、标记、赠品零价与折扣。对已有单保留原商品、定制商品、原行属性、价格覆盖、行折扣和组件。仅提交明细、自动折扣开关和 Shopify 返回的组合指纹。稳定接口替换完整行列表，提交前复读草稿，无法消除复读和写入之间的并发窗口。试算不读取客户身份和地址，保存后再核对行金额，差异会提示。没有后台定时改单程序。

## 隔离验证

- 正式基线 kitbundle-transit-20261214-r2。隔离构建采用 12 月 14 日的主题扩展，并以正式 CDN 回读替换本地过期的 addon-save.js，未打入工作区另一个项目的新前台文件。折扣与结账保护 WASM 的 SHA-256 分别为 31b4d4c4693cc4d2aa075894aad2ca9688bb120745f2f9809899d28fbc959f70 和 59e2fbc7f232b61c0da538b959361eb24fcc40b37e458a8a4148540963cd6a56。
- Shopify CLI 配置、构建、两种目标组件、GraphQL 验证和扩展 TypeScript 检查通过。现有折扣及守卫 76 项通过。
- 运行 `node tests/draft-replay.mjs "../../Shopify Dev/product-updates/smart-fusion-lineup/docs/audits/2026-12-14-full-gift-audit"`。48 组既有前台记录的商品、数量、属性与折扣函数计算结果匹配。覆盖 SF、LA3、LA4 的 8 个不同组合、多个页面入口、数量 1/2、接受或拒绝赠品。
- 构建后用 jsdom 26 运行 `node tests/draft-actions.mjs`（可通过 NODE_PATH 指定临时安装目录）。R2 的 10 项模拟通过，包括搜索、新建、追加、重复点击、原价覆盖、手工服务项、拒赠、变价、缺折扣、赠品收费、并发修改、已发票、过长草稿及网络异常。使用模拟 Shopify 数据，没有据此断言正式建单成功。
- 后续用错序响应重新测试，R2 复现误报变价。Draft 分支将并行查询结果按原配置顺序写入，隔离副本 esbuild 构建后 11 项通过，TypeScript 通过。未改共享店铺版本。
- 已登记的 test2 开发店在当前组织不可用。正式店没有创建、修改、发送或完成订单。

## 权限待办

[Shopify 官方说明](https://shopify.dev/docs/apps/launch/protected-customer-data) 中，公开分发正式店访问 Level 1 需要审核。现有 /privacy 尚未说明员工通过后台扩展处理草稿商品和金额，且仍指向旧的托管环境。若沿用公开分发，需核实现有协议、保留期限、加密与隐私说明，再由有依据的负责人完成问卷和提审。当前操作只在 Shopify 后台直接查询，不收集客户联系方式，草稿明细不存入 KitBundle 数据库。另一选项为获准后使用 Shopify 的[自用扩展应用](https://shopify.dev/docs/apps/build/app-extensions/build-extension-only-app)，仅安装于本店。不可直接将 KitBundle 原应用更改分发方式。

## 回退

若当前版本仍是本次发布，获准后从 Shopify 开发者后台重新启用 kitbundle-transit-20261214-r2。若已有后续版本，仅移除本次两个 Draft 操作及无其他用途的新增权限。版本回退不会自动删除草稿。
