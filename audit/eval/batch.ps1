param(
  [Parameter(Mandatory = $true)][string]$BatchName,
  [Parameter(Mandatory = $true)][string]$SpecList
)

$Specs = $SpecList.Split(',')

$evalDir = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $evalDir '..\..')).Path
$logDir = Join-Path $evalDir 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$procs = @()
foreach ($spec in $Specs) {
  $parts = $spec.Split(':')
  $task = $parts[0]
  $condition = $parts[1]
  $rep = $parts[2]
  $log = Join-Path $logDir "$BatchName-$condition-$task-r$rep.log"
  $args = @(
    'audit/eval/run.mjs',
    '--manifest', 'audit/eval/manifests/final.json',
    '--task', $task,
    '--condition', $condition,
    '--rep', $rep,
    '--force'
  )
  $p = Start-Process -FilePath 'node' -ArgumentList $args -WorkingDirectory $repo `
    -RedirectStandardOutput $log -RedirectStandardError "$log.err" `
    -PassThru -WindowStyle Hidden
  $procs += [pscustomobject]@{ Spec = $spec; Proc = $p; Log = $log }
}

foreach ($item in $procs) {
  $item.Proc.WaitForExit()
  $exit = $item.Proc.ExitCode
  Write-Output "$($item.Spec) exit=$exit log=$($item.Log)"
}
