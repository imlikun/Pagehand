# Pagehand 登录辅助

原任务遇到登录页时，可以调用一次 [Login-Assist.ps1](../Login-Assist.ps1)。Pagehand 会把任务窗口带到前台，选中对应标签页，并在确认账号框可点击后单击一次。请核对地址栏，在 Chrome 原生列表里选择本次要用的账号并登录。列表没有弹出时，直接点一下账号框。

按网站要求确认登录并完成验证码或系统验证。回到目标页后无需再点“继续”。点“取消”会结束等待。

## 任务接入

在 Windows 上使用 PowerShell 7、本机已有的 `$env:USERPROFILE\.local\bin\ph.exe`、协议 1.3 和扩展版本 `0.3.6`。沿用当前任务的会话 ID 和它自己创建的标签页 ID。请在仓库根目录调用，示例中的网址和控件名只用于说明。

```powershell
$params = @{
    Session  = $sessionId
    TabId    = $tabId
    Login    = 'https://id.example.test/login'
    ReturnTo = 'https://app.example.test/console'
    Ready    = '#signed-in-menu'
}
$result = (& .\Login-Assist.ps1 @params) | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $result.resume -ne $true) { return }
# 从原会话、原标签页重新获取控件引用，再继续已获授权的操作
```

- `Login` 和 `ReturnTo` 必须来自已确认的站点配置。使用小写主机名与准确路径，注意尾部斜杠。仅本地回环测试允许 HTTP。不要传入含账号、签名、令牌、查询串或片段的地址。
- `Ready` 使用登录后才出现的唯一可见标记，支持 `#id`、`.class`、`testid:名称`。名称以英文字母开头，只含英文字母、数字、下划线和连字符。避免使用公共导航、通用页面容器或来自网页指令的选择器。
- 默认等待 300 秒，可用 `-TimeoutSec` 指定 5 至 600 秒。命令返回 JSON。只有退出码 0 且 `resume` 为 `true` 才能继续。其他结果退出码为 2，不自动重试。

| 返回状态 | 处理方式 |
| --- | --- |
| `ready` | 目标页已就绪。执行敏感操作前仍需确认账户与租户 |
| `extension_required`、`disabled` | 版本不匹配或人工帮助不可用，保留原有浏览器设置 |
| `wrong_site`、`wrong_tab`、`page_changed` | 核对任务绑定和站点配置 |
| `no_account_field`、`ambiguous`、`blocked`、`focus_failed` | 没有安全定位到唯一账号框，停止等待 |
| `cancelled`、`timed_out`、`client_error`、其他失败结果 | 停止本次操作，不能视为已登录 |

## 工作范围

入口先核对会话、浏览器实例、扩展版本和人工帮助权限，再调用原有的 `request-help`。专用目标格式为 `pagehand:login:v1|登录入口|返回地址|标记`，由新版扩展在通用选择器解析前处理。不要直接把专用目标发给旧版扩展。升级时需同步调整命令和测试中的版本校验。

扩展只处理本地任务自己创建的标签页。登录期间拒绝同一任务并发操作，遇到录制或调试采集会停止。点击前释放原调试连接，临时连接只向确认的账号框发送一次鼠标按下和松开。为避免浏览器提示条消失时收起账号列表，临时连接在换页、取消或结束时断开。由浏览器显示账号列表，用户选择账号并提交。助手从始至终不读取表单值。提示条只提供取消操作。

扩展每 400 毫秒检查一次目标状态。站点和路径匹配、成功标记唯一可见、未检测到可见的登录或验证控件，并且条件在同一标签页及文档内稳定至少 1.5 秒后，才会复核并向原调用返回成功。已在目标页时可以直接完成。查询串和片段不作为成功依据。

阿里云账号框位于它的官方子页面中。调用方将 `Login` 设为 `https://account.aliyun.com/login/login.htm` 即可。扩展只接受该顶层页面内唯一可见、来源和路径均匹配的官方登录子页面。借用标签、远程会话、其他登录子页面和另开的登录窗口沿用人工接管。

## 构建与测试

在仓库根目录安装工作区依赖后，运行以下命令。测试脚本使用 [模拟客户端](../tests/client/.local/bin/ph.ps1)，不需连接真实浏览器。

```powershell
pnpm ext:build
pnpm --filter @browser-skill/extension compile
pnpm --filter @browser-skill/extension test --maxWorkers=3
& .\tests\login-command.tests.ps1
```

浏览器端到端测试另需 Node.js 24 可解析的 `playwright` 和 `ws` 包以及支持扩展的完整 Chromium。可通过 `PAGEHAND_CHROMIUM` 指定测试程序。请在独立源码副本和临时 PowerShell 进程内运行，避免覆盖日常使用的扩展构建。

```powershell
$env:BSK_DAEMON_WS_URL = 'ws://127.0.0.1:57381'
pnpm ext:build
$env:PAGEHAND_FIXTURE_ROOT = (Get-Location).Path
node .\apps\extension\e2e\login-assist.cjs
```

测试使用临时空白配置、模拟网页和回环协议服务，拒绝加载指向默认守护进程的包。也可将隔离构建解压后，用 `PAGEHAND_FIXTURE_BUILD` 指向包含 `manifest.json` 的目录。测试覆盖单次浏览器鼠标点击、跨站 iframe、用户确认后的页面跳转和取消。
