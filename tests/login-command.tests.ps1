#requires -Version 7.0
$ErrorActionPreference = 'Stop'
$realProfile = $env:USERPROFILE
$realCase = $env:LOGIN_TEST_CASE
$initial = $env:BSK_AUTO_START
$count = 0
try {
    $env:USERPROFILE = Join-Path $PSScriptRoot 'client'
    if (-not (Test-Path -LiteralPath (Join-Path $env:USERPROFILE '.local\bin\bsk.ps1'))) { throw 'No mock client' }
    $script = Join-Path $PSScriptRoot '..\Login-Assist.ps1'
    $env:BSK_AUTO_START = 'fixture'
    $request = @{ Session='test-1'; TabId=42; Login='https://id.example.test/login'; ReturnTo='https://app.example.test/console'; Ready='#signed-in' }
    $cases = @{ ready='ready'; old='extension_required'; disabled='disabled'; no_proof='unconfirmed'; wrong_tab='wrong_tab';
        cancelled='cancelled'; wrong_site='wrong_site'; bad_reply='client_error'; ipc_error='client_error';
        fake_match='unconfirmed'; other_target='unconfirmed'; manual='unconfirmed';
        timed_out='timed_out'; continued='unconfirmed'; navigated='unconfirmed' }
    foreach ($case in $cases.Keys) {
        $env:LOGIN_TEST_CASE = $case
        $raw = & $script @request
        $code = $LASTEXITCODE
        $answer = $raw | ConvertFrom-Json
        if ($answer.status -cne $cases[$case] -or $answer.resume -ne ($case -eq 'ready') -or
            ($code -eq 0) -ne $answer.resume -or $raw -match 'DO_NOT_ECHO' -or $env:BSK_AUTO_START -ne 'fixture') {
            throw "Test $case failed with code $code and status $($answer.status)"
        }
        $count++
    }
    $env:LOGIN_TEST_CASE = 'ready'
    foreach ($bad in @(@{Session='missing'},@{TabId=0},@{Login='https://id.example.test/login?x=y'},@{Login='http://id.example.test/login'},
        @{ReturnTo='https://app.example.test/console#abc'},@{Login='https://u@id.example.test/'},@{Login='https://*.example.test'},
        @{Ready='body'},@{Ready='[value]'},@{Ready='#ok, input'},@{TimeoutSec=1})) {
        $copy = $request.Clone()
        foreach ($key in $bad.Keys) { $copy[$key] = $bad[$key] }
        $answer = (& $script @copy) | ConvertFrom-Json
        if ($answer.resume -or $answer.status -notin 'invalid_request','unknown_session') { throw "Unsafe test accepted" }
        $count++
    }
    "PASS $count CLI cases, fixture client only"
} finally {
    $env:USERPROFILE = $realProfile
    $env:LOGIN_TEST_CASE = $realCase
    $env:BSK_AUTO_START = $initial
}
