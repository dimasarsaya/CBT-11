# Tiny static file server for testing the calculator app.
# Contoh: .\serve.ps1 -Port 8010 -Root .\cbt
param(
    [int]$Port = 8000,
    [string]$Root = ""
)

$root = if ([string]::IsNullOrWhiteSpace($Root)) {
    Split-Path -Parent $MyInvocation.MyCommand.Path
} else {
    (Resolve-Path $Root).Path
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Serving $root on http://localhost:$Port/"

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
