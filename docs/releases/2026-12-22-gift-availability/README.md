# 缺货主品与赠品专用配件

工作台版本 `kitbundle-gift-availability-20261222-r1`，Shopify 版本 `kitbundle-free-only-20261222-r1`。正式主题 183074816378 仅新增 `templates/product.cgp-free-only.liquid`，未更改 Include。前台文件与 CDN 字节一致。发布包以线上 Shopify 版本为准，16 个模块中仅新增渠道发布、结账保护读取权限和赠品脚本变更，两个 Function 二进制保持一致。

## 操作

- [缺货套装 PK2561](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=40530760564815) 及 [原条码 540340](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=55467788730746) 在正常发布、跟踪库存且库存不大于零、禁止超卖时，核对组合和活动，跳过新旧购物车。按设置完成统计。补货后点「重新检查」可以补测，缺货期间不会自动生成实测记录。
- [混合赠品 PK2211](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=40526023524431) 第一次点击「去旧设置修改」时，弹窗确认将 [538797](https://admin.shopify.com/store/cinegearpro/products/15051241095546/variants/55258764018042) 的原草稿设为赠品专用。先给草稿加单卖保护、隐藏标记和专用模板，再仅对 Online Store 发布，回读通过才允许继续。错误时不要改旧组合。后续款式复用同一商品，按各自数量赠送，533558 保留零售。仍能 No thanks。
- 首批只开放清单中已核对的 538797。SKU、条码、商品与款式 ID、单款、零价、旧组合、库存、渠道、模板、保护规则任一异常均停止。原 PK 转条码仍需另行交接。全店其他草稿不在此功能范围内。
- 模板跳回首页并隐藏普通详情，搜索隐藏与结账校验配合使用。零价配件可随合资格商品入车。单独提交时由已启用的 KitBundle gift guard 阻止超额或无资格结账。请勿手工将草稿改成可售，也不要开启整个活动的禁止单卖开关。
- [Shopify 更新授权](https://admin.shopify.com/store/cinegearpro/apps/kitbundle) 后刷新。系统会重新核对渠道与结账规则。发布时未改动正式商品或活动，初次回读尚待管理员授予新增权限。详见 [Shopify 授权说明](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes) 和 [渠道发布](https://shopify.dev/docs/api/admin-graphql/latest/mutations/publishablePublish)。

## 验证与回退

133 项工作台测试、23 项组合与折扣测试、单卖保护 7 个输入及购物车模拟通过。隔离环境覆盖撤销确认、并列零售赠品、独立份数、缺货两批、限流、同页复用和装箱清单。正式环境只读回查为草稿、零价、库存 22。尚未进行正式商品转换或真实结账。工作台线上检查见 checked.json，同事指引见 guide.html。

前版工作台 `kitbundle-gift-contents-20261222-r1`，前版 Shopify `kitbundle-free-gift-20261222-r2`。回退前先检查是否已有赠品专用商品，若有需保留结账保护与模板，先协调对应活动。禁止直接删除保护。

## 授权后复核与第二版

首次授权后，已确认 read_publications、write_publications、read_validations 生效。KitBundle gift guard 函数存在，应用规则查询为空。经用户同意，Shopify 版本 kitbundle-gift-guard-20261222-r1 仅追加 write_validations，文件和其余配置均未改。店铺二次授权后按同一函数查重，已启用则不重复创建，已存在但禁用则启用，否则使用 gift-guard 创建。新增时保留 Shopify 默认的 blockOnFailure=false，不因函数本身异常拦截整店正常交易。

工作台 kitbundle-gift-availability-20261222-r2 已核实线上资源（checked-r2.json）。[Shopify 渠道记录](https://shopify.dev/docs/api/admin-graphql/latest/objects/ResourcePublicationV2) 中 isPublished 为 false 仍可能是待发布。538797 首次确认时只移出已核对的 Google & YouTube、Inbox、Linktree、Facebook & Instagram、Shop 五个未排期待发布渠道，再确认仅保留 Online Store。新渠道、已发布或有排期时停止，不改其他商品。135 项测试通过。正式预检仅查未写，确认前请保持旧组合完整。

## 2026-12-22 17:46 · 结账保护启用

店铺已授予 write_validations。先按 KitBundle 应用及 gift-guard 函数查重，无既有规则。创建规则 215908730 并独立回读确认 enabled=true、blockOnFailure=false。PK2211 正式预检无阻塞项，原组合完整，538797 为库存 22 的草稿。未执行任何商品转换、加购或下单。待操作人确认后，再检查该配件的独立购买拦截和随主品领取效果。
