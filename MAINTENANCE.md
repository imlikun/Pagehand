# Pagehand 自维护说明

[imlikun/Pagehand](https://github.com/imlikun/Pagehand) 使用自己的 `main` 作为默认产品分支。`line/0.3.2` 保留既有维护线的历史。扩展版本独立递增。日常构建和更新以本仓库的代码为准。

## 1. 版本和来源

| 组件 | 版本 | 说明 |
| --- | --- | --- |
| 浏览器扩展 | 0.3.5 | 基于 Pagehand 0.3.4 主动接管版，新增登录辅助 |
| CLI 与守护进程源码 | 0.3.5 | 通信协议 1.3。现有的 0.3.3+vendor.1 仍可配合扩展使用 |
| 宿主插件 | 0.3.2 | 沿用维护线原版本 |
| 原始代码 | [BrowserSkill 0.3.2](https://github.com/Tencent/BrowserSkill/commit/75ba2949d9abce07931534f8382a055ddb447b9c) | 保留 [MIT 许可](LICENSE) |

Pagehand 采用独立的更新节奏。对其他项目的修复逐项评估和验证，见[修复清单](BACKPORT.md)。

## 1.1 兼容性

日常使用的名称为 **Pagehand（页手）**。本地命令为 `ph`，旧任务可继续使用兼容的 `bsk` 入口。环境变量 `BSK_*`、数据目录 `~/.bsk`、技能名称 `browser-skill` 和协议包名保持不变，以便沿用已配置的客户端。

## 2. 协作功能

- **控制方提示**　创建会话时可传 `--agent-name` 或 `BSK_AGENT_NAME`。页面顶部显示控制方，名称经过控制字符过滤并限制在 32 个字符内。
- **橙色标记**　任务页使用橙色边框和站点图标提示。支持原生标签组时，Pagehand 尝试为合适的标签页添加无标题橙色分组，跳过已有分组和置顶标签。浏览器决定原生标签组的外观与同步方式。该实现参考了 [BrowserSkill #507](https://github.com/Tencent/BrowserSkill/pull/507)。
- **主动接管与交还**　用户点击「接管」后，Pagehand 等待当前输入完成或取消，并保留会话。用户点击「交还给助手」后，任务先重新观察页面。相关设计可参考 [BrowserSkill 的人机协作说明](https://github.com/Tencent/BrowserSkill/blob/7e300ff6a35b326ac9abd03f315f30769ad01861/docs/shared-browser-control.zh-CN.md)。
- **登录辅助**　原任务调用 [Login-Assist.ps1](Login-Assist.ps1) 指定登录入口、返回页和成功标记。用户在浏览器里选账号并确认登录。扩展核对原标签页和返回条件后通知原任务。

## 3. 扩展构建与更新

扩展构建、安装和回滚前的准备见[中文说明](README.zh-CN.md)。命令行脚本与端到端测试的版本校验需要随扩展版本同步更新。登录辅助的场景和隔离测试命令见[开发说明](docs/login-assist.zh-CN.md)。

安装脚本默认查找本仓库发布的 CLI 包。仅包含扩展的发布包没有 CLI 所需的 `version.json`，现有 Pagehand 用户更新扩展时无需运行安装脚本。首次构建 CLI 需 Rust 工具链和系统编译依赖，在仓库根目录执行 `cargo build --release -p bsk --locked`。

## 4. 回滚

等待任务结束，恢复已备份的扩展目录和同版本调用脚本，重新加载原来的 Pagehand 扩展并核对版本。回到 0.3.4 后使用主动接管，不再调用 0.3.5 的登录辅助入口。回滚扩展无需更改浏览器启动参数、系统策略或共享守护进程。
