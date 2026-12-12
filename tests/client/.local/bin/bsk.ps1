# Local test double. No IPC, no browser.
if ($env:BSK_AUTO_START -ne '0' -or $args[-1] -cne '--json') { exit 1 }
switch ($args[0]) {
    'session' {
        if ($args[1] -cne 'list') { exit 1 }
        $mode = if ($env:LOGIN_TEST_CASE -eq 'disabled') {'disabled'} else {'enabled'}
        @(@{session_id='another';browser_instance_id='other'},@{session_id='test-1';browser_instance_id='fixture';interaction=@{request_help=$mode}}) | ConvertTo-Json
    }
    'browsers' {
        if ($env:LOGIN_TEST_CASE -eq 'disabled') { exit 1 }
        $version = if ($env:LOGIN_TEST_CASE -eq 'old') {'0.3.4'} else {'0.3.5-login.1'}
        @(@{instance_id='other';extension_version='0.3.5-login.1'},@{instance_id='fixture';extension_version=$version}) | ConvertTo-Json
    }
    'request-help' {
        if ($args[1] -cne '--session' -or $args[2] -cne 'test-1' -or $args[3] -cne '--tab-id' -or $args[4] -cne '42' -or
            $args[7] -cne '--target' -or $args[8] -cne 'pagehand:login:v1|https://id.example.test/login|https://app.example.test/console|#signed-in' -or
            $args[9] -cne '--timeout' -or $args[10] -cne '300s') { exit 1 }
        $result = @{ outcome='completed'; completed_by='system'; tab_id=42; resolved_targets=@(@{matched=$true;selector='pagehand:login:v1'}) }
        switch ($env:LOGIN_TEST_CASE) {
            'ready' {}
            'old' { exit 1 }
            'disabled' { exit 1 }
            'no_proof' { $result.Remove('resolved_targets') }
            'fake_match' { $result.resolved_targets[0].matched='true' }
            'other_target' { $result.resolved_targets[0].selector='body' }
            'manual' { $result.completed_by='user' }
            'wrong_tab' { $result.tab_id=43 }
            'cancelled' { $result.outcome='cancelled'; $result.note='DO_NOT_ECHO' }
            'wrong_site' { $result.outcome='cancelled'; $result.note='wrong_site' }
            'bad_reply' { 'DO_NOT_ECHO'; exit 0 }
            'ipc_error' { Write-Error 'DO_NOT_ECHO' -ErrorAction Continue; exit 1 }
            default { $result.outcome=$env:LOGIN_TEST_CASE }
        }
        $result | ConvertTo-Json -Depth 5
    }
    default { exit 1 }
}
exit 0
