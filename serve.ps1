# Tiny static file server for testing the CBT app.
# Contoh: .\serve.ps1 -Port 8030 -Root .\cbt
param(
    [int]$Port = 8000,
    [string]$Root = "",
    [switch]$Network
)

$root = if ([string]::IsNullOrWhiteSpace($Root)) {
    Split-Path -Parent $MyInvocation.MyCommand.Path
} else {
    (Resolve-Path $Root).Path
}
$listener = New-Object System.Net.HttpListener
$prefix = if ($Network) { "http://+:$Port/" } else { "http://localhost:$Port/" }
$listener.Prefixes.Add($prefix)
$listener.Start()
if ($Network) {
    Write-Host "Serving $root on all network interfaces at port $Port"
} else {
    Write-Host "Serving $root on http://localhost:$Port/"
}

while ($listener.IsListening) {
    $context = $listener.GetContext()
    try {
        $relative = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($relative)) { $relative = "index.html" }

        $file = Join-Path $root $relative
        if (-not (Test-Path $file -PathType Leaf)) {
            $context.Response.StatusCode = 404
        } else {
            $bytes = [System.IO.File]::ReadAllBytes($file)
            switch ([System.IO.Path]::GetExtension($file).ToLower()) {
                ".html" { $context.Response.ContentType = "text/html; charset=utf-8" }
                ".css"  { $context.Response.ContentType = "text/css; charset=utf-8" }
                ".js"   { $context.Response.ContentType = "text/javascript; charset=utf-8" }
                default { $context.Response.ContentType = "application/octet-stream" }
            }
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
    } catch {
        $context.Response.StatusCode = 500
    } finally {
        $context.Response.OutputStream.Close()
    }
}
