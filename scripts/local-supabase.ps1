$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

# Keep this separate from other Supabase projects on the same computer.
$network = 'paircast-local'
if ($network -notin (docker network ls --format '{{.Name}}')) {
    docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 $network | Out-Null
    if ($LASTEXITCODE) { throw 'Could not initialize Docker network.' }
}
$skip = 'studio,postgres-meta,mailpit,edge-runtime,storage-api,imgproxy,logflare,vector,supavisor'
supabase.cmd start --network-id $network --exclude $skip 1>$null
if ($LASTEXITCODE) { throw 'Supabase startup failed.' }

$config = (supabase.cmd status --agent no -o json | Out-String) | ConvertFrom-Json
if ($config.API_URL -ne 'http://127.0.0.1:55421' -or !$config.PUBLISHABLE_KEY -or !$config.SECRET_KEY) {
    throw 'Unexpected local Supabase configuration.'
}
$file = Join-Path (Get-Location) '.env.local'
$existing = if (Test-Path -LiteralPath $file) { Get-Content -LiteralPath $file }
if ($existing -match '^NEXT_PUBLIC_SUPABASE_URL=(?!http://127\.0\.0\.1:55421$)') {
    throw 'Refusing to replace a non-local Supabase connection.'
}
$lines = @($existing | Where-Object { $_ -notmatch '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)=' })
$lines += "NEXT_PUBLIC_SUPABASE_URL=$($config.API_URL)"
$lines += "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$($config.PUBLISHABLE_KEY)"
$lines += "SUPABASE_SECRET_KEY=$($config.SECRET_KEY)"
[IO.File]::WriteAllLines($file, [string[]]$lines, [Text.UTF8Encoding]::new($false))
Write-Output 'Local credentials configured in .env.local'
