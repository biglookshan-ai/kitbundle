# KitBundle 团队登录页 · 公司标志与语言切换

[打开登录页](https://kitbundle-cgp-dzvz8efs.sealosgzg.site/staff-login?next=%2Fapp%2Fmigration)

单栏卡片使用 [CineGearPro 官网黑色横版 Logo](https://cdn.shopify.com/s/files/1/1258/4351/files/cinegearpro_logo_3_black_3_5a3d3cb1-da8c-42ab-a513-d4603f5d3de3.png?v=1763514962) 的本地副本，移除镜头图、光圈字标及标题上方的图标。English 和简体中文按钮同时显示，默认英文，绿色标示当前语言。窄屏将 Logo 和按钮分行显示。

## 检查范围

[桌面英文](desktop.png) · [桌面中文](zh.png) · [390 像素](narrow390.png) · [320 像素](narrow320.png)

截图来自本机正式构建。检查了中英文按钮、键盘切换、错误提示、停用团队登录的提示和回跳地址。正式站匿名访问赠品转换页，确认进入登录页后仍保留款式参数。核对页面标记和样式、脚本、Logo 文件，见 [核验记录](verification.json)。没有提交飞书授权或修改员工权限。

## 回退

仅在没有后续发布时，使用核验记录中的 previousImage 及版本标记 kitbundle-staff-login-20261222-r2 恢复上一个后台版本。数据库和 Shopify 配置保持原状。
