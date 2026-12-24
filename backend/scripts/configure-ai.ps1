$ErrorActionPreference = 'Stop'
$backendDirectory = Split-Path -Parent $PSScriptRoot
$repositoryDirectory = Split-Path -Parent $backendDirectory
$privateFile = Join-Path $backendDirectory '.env'
Push-Location -LiteralPath $repositoryDirectory
try {
    $tracked = & git ls-files -- backend/.env
    if ($LASTEXITCODE -ne 0 -or $tracked) { throw 'Private configuration must be untracked.' }
    & git check-ignore --quiet backend/.env
    if ($LASTEXITCODE -ne 0) { throw 'Private configuration must be ignored by Git.' }
    if (-not (Test-Path -LiteralPath $privateFile -PathType Leaf)) { throw 'Create backend/.env from the example first.' }
    $item = Get-Item -LiteralPath $privateFile
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing linked private configuration.' }
    $lines = [IO.File]::ReadAllLines($privateFile)
    if (-not ($lines -match '^\s*LLM_MODEL\s*=\s*\S+')) { throw 'Configure LLM_MODEL in backend/.env first.' }
    $confirmed = Read-Host 'Have you revoked every key shared in chat? Type ROTATED to continue'
    if ($confirmed -cne 'ROTATED') { throw 'Cancelled. No configuration changed.' }
    $secureKey = Read-Host 'Fresh unshared Gemini key (hidden; never paste it in chat)' -AsSecureString
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
        $privateKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        if ($privateKey -notmatch '^[A-Za-z0-9_.-]{10,300}$') { throw 'Invalid key format. No configuration changed.' }
        $replacement = @{
            LLM_API_KEY = 'LLM_API_KEY="' + $privateKey + '"'
            AI_KEY_ROTATION_CONFIRMED = 'AI_KEY_ROTATION_CONFIRMED=true'
        }
        foreach ($name in $replacement.Keys) {
            $pattern = '^\s*' + [regex]::Escape($name) + '\s*='
            $found = $false
            $lines = @($lines | ForEach-Object { if ($_ -match $pattern) { $found = $true; $replacement[$name] } else { $_ } })
            if (-not $found) { $lines += $replacement[$name] }
        }
        [IO.File]::WriteAllLines($privateFile, [string[]]$lines, [Text.UTF8Encoding]::new($false))
        Write-Output 'Private Gemini configuration saved. No credential values were printed. Reply configured in chat.'
    } finally {
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        $privateKey = $null
        $secureKey = $null
        $replacement = $null
        $lines = $null
    }
} finally { Pop-Location }
