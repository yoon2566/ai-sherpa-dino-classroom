$ErrorActionPreference = 'Stop'
# Local fixture only. This known test cookie is never used for production.
$taskRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Push-Location $taskRoot
try {
    $config = '.\wt-code-gate\tests-code-gate\wrangler.local.json'
    $state = '.\wt-code-gate\.wrangler\code-gate-state'
    & .\node_modules\.bin\wrangler.cmd d1 execute CLASSROOM_DB --local --config $config --persist-to $state --file .\wt-code-gate\classroom-schema.sql
    if ($LASTEXITCODE -ne 0) { throw 'Local schema setup failed' }
    $testHash = node -e "process.stdout.write(require('node:crypto').createHash('sha256').update('a'.repeat(64)).digest('hex'))"
    $testExpiry = [DateTimeOffset]::UtcNow.AddHours(2).ToUnixTimeMilliseconds()
    $sql = "INSERT OR REPLACE INTO classrooms(code,name,created_at,open_mask,deleted_at) VALUES ('123456','Local code gate lesson',1,65535,NULL),('654321','Deleted local lesson',2,65535,3); INSERT OR REPLACE INTO classroom_sessions(token_hash,expires_at) VALUES ('$testHash',$testExpiry); INSERT OR REPLACE INTO classroom_code_aliases(old_code,new_code,migrated_at) VALUES ('ABCDEF','123456',1);"
    & .\node_modules\.bin\wrangler.cmd d1 execute CLASSROOM_DB --local --config $config --persist-to $state --command $sql
    if ($LASTEXITCODE -ne 0) { throw 'Local fixture setup failed' }
} finally { Pop-Location }
