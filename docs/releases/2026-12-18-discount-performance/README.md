# KitBundle 多套装折扣性能修复

2026-12-18 已通过 Shopify 版本列表确认 [kitbundle-perf-20261218-r1](https://dev.shopify.com/dashboard/209995382/apps/399021932545/versions/1301812379649) 生效。基准为 kitbundle-team-20261218-r1。仅更改 addon-discount 的计算和两个配置字段的读取方式。配置和权限不变，已比对 18 个模块、7 个主题资源、两个开单脚本和赠品校验程序。

## 原因与修改

多套装合单时，反复解析配置和检查套装完整性可能超过 [Shopify 函数指令限制](https://shopify.dev/docs/apps/build/functions/optimize-instruction-counts)。改用原生 JSON，兼容旧字符串，按购物车套装实例和对应配置复用完整性检查。保持折扣规则及价格校验。

## 验证

- 73 项 JS 测试通过。另用发布版二进制直接执行 5 个既有样例，旧输入和原生 JSON 输入均符合预期。
- [120 种模拟组合](matrix.csv) 使用 function-runner 9.2.2，两个普通商品加 8 款套装中任选 3 套，允许重复。逐组核对旧版完整输出和新版输出，全部相同。超过 1100 万条指令的组合由 81 降至 0，最高 10,660,713。LA3-GRIP、SF12-GRIP、SF075-GRIP 的组合从 13,638,192 降至 8,496,859。模拟值不代表线上精确指令数，也不保证更多套装不超限。
- 正式店只读试算分别追加 LA3、LA4、SF075、SF12 的 TW 和 GRIP 共 8 款，原 12 行金额均不变，无需拆分零价行。后台 CGP · Add KitBundle 实测 SF075-GRIP 可到确认页，套装 £325，夹具与 4 件赠品 £0。未保存。
- 发布版 WASM SHA-256 为 `9a10f20eca11ca4cebd6288c998ae86172310d6d7917b42f6d5902bf16422fd0`。

## 后续发布

后续版本请同时保留 run.graphql、run.js 和 kit-matrix.test.js。若出现回归，先确认当前版本仍为 kitbundle-perf-20261218-r1，再按授权回退至 kitbundle-team-20261218-r1。不得覆盖并行发布。
