# KitBundle

- [在线使用手册](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/guide)（公司 Lark 登录）
- [手册 Markdown](docs/manual/KitBundle-使用手册.md)

KitBundle 是 CineGearPro 自用的套装、加购优惠、赠品及包装清单管理应用，使用 Shopify Function 执行购物车折扣。

当前部署及使用以 PROGRESS.md 和对应发布记录为准。PLAN.md 的早期 App Store 规划保留作历史参考。

## SMART FUSION hybrid candidate (2026-12-03; not deployed)

Bundle groups can attach validated `gifts`; `storefrontHidden` retires an entry while preserving existing-cart qualification. `allowMainComboDeal` explicitly retains existing main-product combo deals only for complete groups with zero additional discount and no limited offer. Accessories and gifts never inherit that deal.

`/api/smart-fusion-stock` reads a fixed public product scope through the installed shop session. It returns canonical warehouse available quantities, active unreceived shipment batches and Shopify arrival dates, caches for 30 seconds and fails closed. It needs `read_inventory_transfers` and `read_inventory_shipments` in addition to existing inventory/location permissions; the candidate scopes are not yet granted. No inventory/order writes or schema migration are introduced.

`scripts/smart-fusion-release.ts` provides an explicit dry-run/apply/retire CLI using existing config/campaign save flows. Product release evidence, formulas, backups and rollback instructions are in the SMART FUSION product project `docs/releases/2026-12-03-hybrid-live/`.


### Required Included bundle parts (2026-12-04)

A bundle `gifts[]` reference can set `included: true`. The widget always adds that part, independently of optional-gift decline, and the cart guard keeps its quantity aligned with the complete paid bundle. Gift-only products marked `bundleOnly: true` qualify at checkout only through complete saved bundle groups with matching cart group markers. This does not change discount amounts. SMART FUSION Rod Clamp setup and release/rollback evidence are in the product-update project’s `docs/releases/2026-12-04-bundle-included-part/`.


## 团队后台与共用 Bundle（2026-12-18，已上线）

团队模式沿用 Promo 的 Lark 身份代理，后台统一身份检查，角色与页面权限保存在 KitBundle。共用 Bundle 是逐套手动指定额外付费组成产品页，顾客在当前页直接选择并加购同一规范组合；不复制价格或赠品规则。What’s included 使用独立清单数据，赠品和 Included 来自实际购买结果，旧产品清单保留回退。

使用方式、实际验证与回退见 [正式发布记录](docs/releases/2026-12-18-team-workspace/README.md)。正式入口为 https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login ；其他同事首次登录后由管理员开通角色和页面。共用和新清单保持逐套手动启用。
