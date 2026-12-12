# Pagehand 0.3.5 使用说明

[项目首页](README.md) · [登录辅助调用示例](docs/login-assist.zh-CN.md) · [自维护说明](MAINTENANCE.md)

## 日常操作

页面的橙色控制条会显示当前助手的名字。要临时手动操作，点「接管」。完成后点「交还给助手」，助手会重新读取页面状态。

遇到需要登录的页面，原任务可以发起登录辅助。此时同一任务会暂停其他页面操作。

1. 核对浏览器地址栏。账号输入框会被标成橙色。如果没看到保存的账号列表，点一下这个框。
2. 自己选择账号，确认登录，按网站提示完成验证码或多因素验证。
3. 在同一标签页返回目标页面，等待提示条消失。目标地址和页面标记都符合要求后，原任务会收到继续信号。若站点或账号不对，点「取消」。

Chrome 决定是否显示保存的账号。Pagehand 无法替你确认当前账号或租户。遇到跨站嵌套登录框、新窗口登录或多个无法区分的账号输入框时，请使用手动接管。

## 从源码构建

在仓库根目录使用 Node.js 和项目指定的 pnpm 10。

```powershell
pnpm install --frozen-lockfile
pnpm ext:build
pnpm --filter @browser-skill/extension compile
pnpm --filter @browser-skill/extension test --maxWorkers=3
& .\tests\login-command.tests.ps1
```

生成目录为 `apps/extension/dist/chrome-mv3`，其中的 `manifest.json` 应显示 `Pagehand` 和 `0.3.5`。本仓库的命令行源码同步到 0.3.5。只更新扩展的用户可沿用 Pagehand CLI 和守护进程 `0.3.3+vendor.1`、通信协议 `1.3`。

## 更新已有的本地扩展

等现有任务结束后，在浏览器的扩展管理页核对 Pagehand 的加载目录。备份原目录，把新构建的完整内容放到原路径，重新加载这一张 Pagehand 卡片，核对版本。保留同一路径有助于维持本地扩展的身份。请避免在同一个配置中加载两份。

原任务需要使用与扩展配套的 [Login-Assist.ps1](Login-Assist.ps1)，并提供已有会话、任务创建的标签页、公开的登录入口、目标路径及目标页特有的标记。详见[参数与返回状态](docs/login-assist.zh-CN.md)。脚本需要 PowerShell 7 和已配置的本地 Pagehand 客户端。

## 开发参考

- [浏览器配置](docs/browser-profiles.md)
- [操作审计](docs/operation-audit.md)
- [架构](docs/architecture.md)
- [问题排查](docs/website-debugging.md)
- [许可](LICENSE)
