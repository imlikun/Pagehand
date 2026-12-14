#requires -Version 7.0
<#
.SYNOPSIS
在原任务的 Pagehand 标签页中协助用户选择 Chrome 保存的账号。
.DESCRIPTION
供任务调用，禁止传入含查询、片段、账号、凭据或临时签名的地址。
只接收公开路径和登录后专有的可见标记。仅 resume 为 true 时可继续。
.EXAMPLE
& .\Login-Assist.ps1 -Session $sessionId -TabId $tabId -Login https://accounts.example.test/signin -ReturnTo https://app.example.test/home -Ready '#signed-in-menu'
#>
[CmdletBinding()]
param(
    [string] $Session,
    [int] $TabId,
    [string] $Login,
    [string] $ReturnTo,
    [string] $Ready,
    [int] $TimeoutSec = 300
)
$ErrorActionPreference = 'Stop'
$previousAutoStart = $env:BSK_AUTO_START
$binDir = Join-Path $env:USERPROFILE '.local\bin'
$client = Join-Path $binDir 'ph.ps1'
if (-not (Test-Path -LiteralPath $client -PathType Leaf)) {
    $client = Join-Path $binDir 'ph.exe'
}

function Test-PagehandPublicRoute([string] $Address) {
    if ($Address.Length -gt 320 -or $Address -cnotmatch '\Ahttps?://[a-z0-9.-]+(?::[0-9]+)?(?:/[a-zA-Z0-9._~-]*)*\z') { return $false }
    $uri = $null
    if (-not [Uri]::TryCreate($Address, [UriKind]::Absolute, [ref]$uri)) { return $false }
    if ($uri.Scheme -cne 'https' -and $uri.Host -cnotin 'localhost','127.0.0.1') { return $false }
    if ($uri.Host.EndsWith('.') -or $uri.Host.Contains('..')) { return $false }
    $origin = $uri.GetLeftPart([UriPartial]::Authority)
    return $Address -ceq $origin -or $Address -ceq ($origin + $uri.AbsolutePath)
}

function Invoke-PagehandLocalClient([string[]] $Arguments) {
    $outputLines = & $client @Arguments --json 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $outputLines) { throw 'client_error' }
    return ConvertFrom-Json -InputObject ($outputLines -join [Environment]::NewLine) -Depth 12
}

function Invoke-PagehandLogin {
    if ($Session -cnotmatch '\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}\z' -or $TabId -le 0 -or
        $TimeoutSec -lt 5 -or $TimeoutSec -gt 600 -or
        -not (Test-PagehandPublicRoute $Login) -or -not (Test-PagehandPublicRoute $ReturnTo) -or
        $Ready -cnotmatch '\A(?:#|\.|testid:)[a-zA-Z][a-zA-Z0-9_-]{0,79}\z') { return 'invalid_request' }
    if (-not (Test-Path -LiteralPath $client -PathType Leaf)) { return 'client_missing' }

    # No tab list or observation. The two metadata calls return session and instance bindings.
    $sessions = @(Invoke-PagehandLocalClient @('session','list') | Where-Object { $_.session_id -ceq $Session })
    if ($sessions.Count -ne 1 -or -not $sessions[0].browser_instance_id) { return 'unknown_session' }
    $sessionInfo = $sessions[0]
    if ($sessionInfo.interaction.request_help -cne 'enabled') { return 'disabled' }
    $browsers = @(Invoke-PagehandLocalClient @('browsers') | Where-Object { $_.instance_id -ceq $sessionInfo.browser_instance_id })
    if ($browsers.Count -ne 1 -or $browsers[0].unresponsive) { return 'unavailable' }
    if ($browsers[0].extension_version -cne '0.3.6') { return 'extension_required' }

    $target = "pagehand:login:v1|$Login|$ReturnTo|$Ready"
    $answer = Invoke-PagehandLocalClient @('request-help','--session',$Session,'--tab-id',"$TabId",
        '--prompt','请核对地址栏并在 Chrome 中选择账号。','--target',$target,'--timeout',($TimeoutSec.ToString() + 's'))
    if ($answer -isnot [pscustomobject] -or $answer.outcome -isnot [string]) { return 'unconfirmed' }
    if (($answer.tab_id -isnot [long] -and $answer.tab_id -isnot [int]) -or $answer.tab_id -ne $TabId) { return 'wrong_tab' }
    if ($answer.outcome -ceq 'completed' -and $answer.completed_by -is [string] -and $answer.completed_by -ceq 'system' -and
        $answer.resolved_targets -is [array] -and $answer.resolved_targets.Count -eq 1 -and
        $answer.resolved_targets[0].matched -is [bool] -and $answer.resolved_targets[0].matched -and
        $answer.resolved_targets[0].selector -is [string] -and
        $answer.resolved_targets[0].selector -ceq 'pagehand:login:v1') { return 'ready' }
    if ($answer.outcome -cin 'timed_out','disabled') { return $answer.outcome }
    if ($answer.outcome -ceq 'cancelled') {
        if ($answer.note -cin 'wrong_tab','wrong_site','no_account_field','ambiguous','blocked','busy',
            'page_changed','focus_failed','unavailable') { return $answer.note }
        return 'cancelled'
    }
    return 'unconfirmed'
}

try {
    $env:BSK_AUTO_START = '0'
    $status = Invoke-PagehandLogin
} catch {
    # Never forward page, tool or IPC error text to the parent task.
    $status = 'client_error'
} finally {
    $env:BSK_AUTO_START = $previousAutoStart
}
$success = $status -ceq 'ready'
[ordered]@{
    status = $status
    resume = $success
    tab_id = $TabId
} | ConvertTo-Json -Compress
if ($success) { exit 0 }
exit 2
