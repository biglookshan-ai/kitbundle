# 2026-11-30 · KitBundle 从 Railway 恢复至 Sealos

## 已发布

- 用户明确批准发布本应用配置；Shopify 版本 `kitbundle-sealos-20261130` 已发布。
- 新服务器：https://kitbundle-cgp-hyizeqfa.cloud.sealos.io
- Shopify 后台：https://admin.shopify.com/store/cinegearpro/apps/kitbundle
- 独立逻辑数据库/账号 `kitbundle`，数据库服务共用 `cgp-apps-db`（PostgreSQL 16）。旧 Railway 数据库没有覆盖或删除。

## 数据与验证

- 17 条活动从 2026-11-25 本地备份恢复；Shopify 现有 437 条赠品标记与活动内容一致，3 个套装商品索引、467 条覆盖索引、429 个标记哈希已重建。
- Shopify 后台已打开：3 Products / 3 Bundles / 13 Gift campaigns，自动折扣 active。独立测试车：Kit3×1 三赠品各1、Kit2×2 两赠品各2；正式发布后重测 Kit2×1 两赠品各1，均零元；测试车已清空，未建单/改库存。14 项购物车模拟通过。

## 当前限制

- 旧操作记录、活动事件与订单包含项历史尚未取回。自动同步 KB_GIFT_SCHEDULER=off，等待单独确认恢复。#CGP127571 和 #CGP127551 均无赠品行，后一单早于 Railway 停服；两单原因未确认，未修改历史订单。
- 本次未编辑主题、未建测试订单、未直接调整真实库存。

## 运维

- 部署名 `cgp-kitbundle`；私有镜像 `ghcr.io/biglookshan-ai/cgp-kitbundle-sealos:recovery-20261130`。
- 可复用配置：根目录 `shopify.app.sealos.toml`，构建：`docker build --platform linux/amd64 -f deploy/sealos/Dockerfile .`。
- 凭证仅在 Sealos Secret/私密迁移目录，未加入仓库。
- 数据库迁移后已做私密本地 pg_dumpall 压缩备份并验证可解压；不是旧 Railway 库完整恢复证明。
- 自动重新连接旧 Railway 会丢失切换后新增数据；恢复历史必须先对新库备份并合并，不能整库覆盖。
