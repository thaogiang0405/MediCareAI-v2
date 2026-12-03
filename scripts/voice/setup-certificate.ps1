$ErrorActionPreference = "Stop"

if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  Write-Host "Chua cai mkcert. Chay lenh sau trong CMD/PowerShell:" -ForegroundColor Yellow
  Write-Host "winget install -e --id FiloSottile.mkcert"
  exit 1
}

$active = Get-NetIPConfiguration |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } |
  Select-Object -First 1

$ip = $active.IPv4Address |
  Where-Object { $_.IPAddress -and $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
  Select-Object -First 1 -ExpandProperty IPAddress

if (-not $ip) { throw "Khong tim thay IPv4 cua Wi-Fi. Hay kiem tra ket noi Wi-Fi." }

$certDir = Join-Path $PSScriptRoot "certs"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

Write-Host "Tao local CA va TLS certificate cho IP $ip ..."
mkcert -install
if ($LASTEXITCODE -ne 0) { throw "mkcert -install that bai." }

$cert = Join-Path $certDir "$ip.pem"
$key = Join-Path $certDir "$ip-key.pem"
mkcert -cert-file $cert -key-file $key $ip
if ($LASTEXITCODE -ne 0) { throw "Khong tao duoc TLS certificate." }

$caRoot = (mkcert -CAROOT | Out-String).Trim()
$caPemPath = Join-Path $caRoot "rootCA.pem"
if (-not (Test-Path $caPemPath)) { throw "Khong tim thay rootCA.pem tai $caRoot" }

$pem = Get-Content -Raw $caPemPath
$base64 = $pem -replace "-----BEGIN CERTIFICATE-----", "" -replace "-----END CERTIFICATE-----", "" -replace "\s", ""
$der = [Convert]::FromBase64String($base64)
$rootCer = Join-Path $certDir "medicare-local-rootCA.cer"
[IO.File]::WriteAllBytes($rootCer, $der)

Write-Host ""
Write-Host "Da tao certificate cho: $ip" -ForegroundColor Green
Write-Host "Server certificate: $cert"
Write-Host "Server private key: $key"
Write-Host "Chi chuyen file CA cong khai nay sang iPhone:"
Write-Host $rootCer -ForegroundColor Cyan
Write-Host ""
Write-Host "KHONG chuyen rootCA-key.pem. KHONG commit thu muc certs."
Write-Host "Tren iPhone: mo file .cer, cai profile; sau do Settings > General > About > Certificate Trust Settings > bat full trust."
Write-Host "Chi tiep tuc khi iPhone va laptop cung mang Wi-Fi tin cay."
