# Build pages from HEAD without checking it out or changing the normal index.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dryRun = $false
for ($i = 0; $i -lt $args.Count; $i++) {
    switch ($args[$i]) {
        "--root" {
            $i++
            if (!$args[$i]) { throw "Missing folder for --root" }
            $root = $args[$i]
        }
        "--dry-run" { $dryRun = $true }
        default { throw "Unknown argument: $_" }
    }
}

function Invoke-PagesGit {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "git $($args[0]) failed" }
}

$paths = @("index.html", "css", "js")
$ref = "refs/heads/pages"
$saved = @{}
$tempDir = $null
$encoding = [Console]::OutputEncoding
Push-Location -LiteralPath $root
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    foreach ($key in @("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR")) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $null)
    }
    if (@(Invoke-PagesGit worktree list --porcelain) -ccontains "branch $ref") {
        Write-Host 'pages ブランチを開いている作業フォルダがあります。別のブランチに切り替えてから、もう一度行ってください。'
        exit 1
    }
    if (Invoke-PagesGit --no-optional-locks status --porcelain) {
        Write-Host "コミットしていない変更は公開に入りません"
    }
    $head = Invoke-PagesGit rev-parse HEAD
    $short = Invoke-PagesGit rev-parse --short $head
    # Read the mode and object ID together with each path.
    $entries = @(Invoke-PagesGit -c core.quotePath=false ls-tree -r $head -- @paths | ForEach-Object {
        if ($_ -notmatch '^([0-7]+) \w+ ([0-9a-f]+)\t([^"].*)$') { throw "Unexpected tree entry: $_" }
        [PSCustomObject]@{ Mode = $Matches[1]; Id = $Matches[2]; Path = $Matches[3] }
    })
    $names = @($entries.Path) + ".nojekyll"
    if ($dryRun) {
        Write-Host "files $($names.Count)"
        $names | Select-Object -First 10
        return
    }

    # Use a separate index and an empty file for .nojekyll.
    $tempDir = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString())
    [void][IO.Directory]::CreateDirectory($tempDir)
    $env:GIT_INDEX_FILE = Join-Path $tempDir "index"
    $parent = Invoke-PagesGit for-each-ref "--format=%(objectname)" $ref
    foreach ($entry in $entries) {
        Invoke-PagesGit update-index --add --cacheinfo $entry.Mode $entry.Id $entry.Path
    }
    $empty = Join-Path $tempDir ".nojekyll"
    [IO.File]::WriteAllBytes($empty, [byte[]]@())
    $blob = Invoke-PagesGit hash-object -w $empty
    Invoke-PagesGit update-index --add --cacheinfo 100644 $blob .nojekyll
    $tree = Invoke-PagesGit write-tree
    if ($parent) {
        $commit = Invoke-PagesGit commit-tree $tree -p $parent -m "pages: $short"
    } else {
        $commit = Invoke-PagesGit commit-tree $tree -m "pages: $short"
        $parent = "0" * $head.Length
    }
    Invoke-PagesGit update-ref $ref $commit $parent
    Write-Host "pages branch updated: $commit (HEAD $short, files $($names.Count))"
    Write-Host "git push origin pages"
    Write-Host "最初の 1 回は GitHub の Settings → Pages → Branch: pages / (root)"
} finally {
    foreach ($key in $saved.Keys) {
        [Environment]::SetEnvironmentVariable($key, $saved[$key])
    }
    [Console]::OutputEncoding = $encoding
    Pop-Location
    if ($tempDir) { Remove-Item -LiteralPath $tempDir -Recurse -Force }
}
