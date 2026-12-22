# KitBundle 团队登录页

[登录后进入赠品转换](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login?next=%2Fapp%2Fmigration)

登录页独立加载样式和自绘镜头线稿。桌面为品牌区与登录区两栏，手机保留窄页头。英文默认，当前页面可切换简体中文。保留四类错误提示、团队登录开关和安全回跳。没有重新部署 Shopify 应用扩展。

## 核验

以下是本机正式构建的截图。正式站读取登录页并按文件摘要核对独立样式、脚本与线稿。没有提交飞书授权或更改员工角色。

[桌面英文](desktop.png) · [桌面中文](zh.png) · [手机中文](narrow390.png) · [手机错误提示](error.png)

## 回退

本次仅更新团队后台镜像与版本标记。若需回退且无后续部署，恢复 verification.json 中的 previousImage 和 kitbundle-migration-20261222-r1。保留数据库、登录配置及 Shopify 版本。
