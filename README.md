<img src="apps/extension/public/icon/128.png" alt="" width="64" />

# Pagehand · 页手

**助手操作网页，你随时可以接手。**

Pagehand 让你和 AI 助手在同一个浏览器里协作。助手在单独的任务窗口里操作网页，你可以继续用自己的标签页。需要亲自处理某一步时，直接在原页面接手，处理完再交还。

**扩展 0.3.5**　[使用与更新](README.zh-CN.md) · [接入登录辅助](docs/login-assist.zh-CN.md) · [版本记录](CHANGELOG.md) · [隐私说明](apps/extension/PRIVACY.zh-CN.md)

## 比如，让助手查一笔订单

1. **助手打开订单后台。** 任务页会亮起橙色边框，顶部显示谁在操作。即便开着很多标签，你也能找到这个任务。
2. **网站要求重新登录。** 支持登录辅助的任务会把对应窗口带到前台，橙框标出账号输入框。核对地址栏，在浏览器的列表里选对账号。如果列表没弹出，点一下框内。
3. **你确认登录。** 验证码和系统解锁都由你完成。回到订单页后，Pagehand 核对原标签页、网址和登录后才有的页面标记。确认页面稳定后，助手就能继续查订单，无需再发一句“好了”。

登录辅助不会查看浏览器保存的账号列表，不读取输入框里的账号和密码，也不会替你选择账号或提交表单。**只有你能确认选的是哪一个账号。** 如果打开了错误的站点或账号，请点「取消」。

## 也可以随时自己操作

| 你想做什么 | 在任务页怎么做 |
| --- | --- |
| 看看是谁在操作 | 查看页面顶部的控制条。助手提供了名字时，会显示「Codex 正在控制」这样的提示 |
| 亲手改个筛选条件 | 点「接管」，等到页面显示「你正在操作」再修改。期间助手会暂停操作 |
| 让助手从当前位置接着做 | 点「交还给助手」。助手先重新检查当前页面，再继续任务 |
| 停止本次控制 | 点「中断」。只想结束本次登录等待时，点登录提示中的「取消」 |

## 接入现有任务

已有 Pagehand 0.3.4 的用户可沿用原来的 CLI 和守护进程。等浏览器任务结束后，[更新扩展](README.zh-CN.md#更新已有的本地扩展) 并配套使用 [Login-Assist.ps1](Login-Assist.ps1)。扩展权限不变。

登录辅助由原任务主动请求，只支持该任务在本机创建的标签页。调用方提供登录入口、目标地址和成功标记。涉及新窗口或嵌套登录框时，使用手动接管。[查看调用示例和返回状态](docs/login-assist.zh-CN.md)

## 项目来源

Pagehand 基于腾讯开源的 [BrowserSkill](https://github.com/Tencent/BrowserSkill) 开发，感谢原项目作者和贡献者。我们从 0.3.2 的代码起步，在 [imlikun/Pagehand](https://github.com/imlikun/Pagehand) 独立维护。这里的版本围绕浏览器里的协作体验持续改进，包括控制方提示、橙色标签标记、主动接管与交还、登录辅助。

[MIT 许可与原版权声明](LICENSE) · [版本沿革与构建](MAINTENANCE.md)

### English

Pagehand lets you and your AI assistant take turns in the same browser. See who controls a page, take over to make a change, then hand it back. With login assistance, you choose the account and complete verification in the browser. Pagehand checks the destination and a page-specific marker in the original tab before notifying the task.

Build the extension with `pnpm install --frozen-lockfile` and `pnpm ext:build` from the repository root. The unpacked extension is in `apps/extension/dist/chrome-mv3`. Existing Pagehand clients using protocol 1.3 can stay in place.

Independently maintained by [imlikun](https://github.com/imlikun), based on [Tencent BrowserSkill](https://github.com/Tencent/BrowserSkill) under the [MIT License](LICENSE).
