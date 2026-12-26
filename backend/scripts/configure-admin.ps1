$ErrorActionPreference = 'Stop'
$backendDirectory = Split-Path -Parent $PSScriptRoot
$privatePassword = $null
$passwordPointer = [IntPtr]::Zero
Push-Location -LiteralPath $backendDirectory
try {
    $adminEmailInput = Read-Host 'Administrator email'
    $adminNameInput = Read-Host 'Administrator display name'
    $privatePassword = Read-Host 'Administrator password (12-128 characters)' -AsSecureString
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($privatePassword)
    $env:ADMIN_EMAIL = $adminEmailInput
    $env:ADMIN_NAME = $adminNameInput
    $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    & node scripts/create-admin.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Administrator setup did not complete. Existing accounts were preserved.' }
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ADMIN_EMAIL -ErrorAction SilentlyContinue
    Remove-Item Env:ADMIN_NAME -ErrorAction SilentlyContinue
    if ($passwordPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer) }
    $privatePassword = $null
    Pop-Location
}
