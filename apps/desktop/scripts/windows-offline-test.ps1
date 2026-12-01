param(
    [Parameter(Mandatory)][ValidateSet("Block", "Remove")][string]$Action,
    [Parameter(Mandatory)][guid]$TestId,
    [Parameter(Mandatory)][string]$Destination
)

$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
    throw "This test requires a disposable GitHub-hosted Windows runner."
}

$programs = @{
    desktop = Join-Path $Destination "Interview Workbench.exe"
    backend = Join-Path $Destination "resources\backend\interview-mcp.exe"
}
if ($Action -ne "Remove") {
    # A rule cannot enforce offline access on an interface with its firewall disabled.
    $profiles = @(Get-NetConnectionProfile | Select-Object -ExpandProperty NetworkCategory -Unique)
    if (!$profiles.Count) { throw "No active network profile found." }
    foreach ($category in $profiles) {
        $name = if ($category -eq "DomainAuthenticated") { "Domain" } else { [string]$category }
        $profile = Get-NetFirewallProfile -PolicyStore ActiveStore -Name $name
        if ($profile.Enabled -ne "True") { throw "Firewall profile $name is disabled." }
    }
}

foreach ($name in $programs.Keys) {
    $id = "InterviewWorkbenchOffline-$TestId-$name"
    if ($Action -eq "Remove") {
        Get-NetFirewallRule -Name $id -ErrorAction SilentlyContinue | Remove-NetFirewallRule
        continue
    }
    $program = (Get-Item -LiteralPath $programs[$name]).FullName
    if (!(Get-NetFirewallRule -Name $id -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -Name $id -DisplayName $id -Direction Outbound -Action Block -Program $program -Profile Any | Out-Null
    }
    $rule = Get-NetFirewallRule -PolicyStore ActiveStore -Name $id
    $filter = $rule | Get-NetFirewallApplicationFilter
    $effectivePath = [Environment]::ExpandEnvironmentVariables($filter.Program)
    if ($rule.Enabled -ne "True" -or $rule.Direction -ne "Outbound" -or $rule.Action -ne "Block" -or
        $rule.Profile -ne "Any" -or $effectivePath -ne $program) {
        throw "The offline rule for $program is inactive or targets a different program."
    }
    Write-Output "Verified outbound block for $program"
}
