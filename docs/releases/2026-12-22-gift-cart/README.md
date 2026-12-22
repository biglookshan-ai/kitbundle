# 赠品转换 · 独立购物车复查

[PK3132 转换记录](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/app/migration?variant=56002455044474)

## 操作说明

- 「已启用 · 待复查」表示赠品活动已写入，购物车验收尚未完成。无需重复修改 Bundles.app。点「重新检查」只复核现有配置并测试领取和拒赠。
- 「待修复」时核对具体差异。商品、赠品、金额、数量或所属活动与预期不符不能通过验收。
- 实测以一件主商品为准。两件为预览，前台按钮、主题交互、其他搭配折扣和结账需另行抽查。

## 故障和核验

旧队列中 PK3131 实测通过。PK3132 已在 03:59:03 UTC 完成活动同步，随后独立测试车清空未确认，第二次复查读取返回 429。无法从旧记录判断第一次未确认的具体原因。正式活动只有一条，适用范围是三个明确款式，原组合均只剩三支镜头。

新版从工作台服务器只读核对商品及活动，实际创建两个匿名测试车，PK3132 领取时主品 £2,049、534593 镜头箱 1 个 £0，拒赠时只剩主品 £2,049。两个新车都已确认清空，未下单。[脱敏实测结果，金额为便士](anonymous-check.jsonl)。此独立验证不写入正式转换进度。

[模拟限流后的界面](pending.png) · [模拟重新检查通过](rechecked.png)。隔离测试连续返回三次 429，恢复后重新检查成功。活动更新时间未改变，三个款式仍在同一个活动内。类型检查、静态检查、106 项测试及构建通过。

## 实现与边界

使用 Shopify [Storefront API](https://shopify.dev/docs/api/storefront/latest) 的匿名购物车功能。英国市场，英镑。验收每个场景通常使用两次请求。[cartCreate](https://shopify.dev/docs/api/storefront/latest/mutations/cartCreate) 创建测试车并读取折后价格、行属性和数量，[cartLinesRemove](https://shopify.dev/docs/api/storefront/latest/mutations/cartLinesRemove) 移除所有行并确认总数量和行列表都为空。未保存购物车密钥，不使用顾客 Cookie。仅对明确的 429 或 THROTTLED 做限时重试，遵守 Retry-After。连接超时、清空未确认或回包不完整不能记为成功。限流状态在单一工作台进程内共享。旧记录按原错误提示兼容显示，无需批量改库。
