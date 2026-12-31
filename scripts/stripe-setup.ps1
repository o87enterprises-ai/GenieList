# Switches GenieList payments on. Test mode by default; -Live takes real money.
# Asks for one Stripe secret key and does the rest. The key is never shown. Safe to run again.
param([switch]$Live)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

$mode = if ($Live) { 'live' } else { 'test' }
$secure = Read-Host "Paste your Stripe $mode secret key (starts with sk_${mode}_ or rk_${mode}_), then press Enter" -AsSecureString
$key = (New-Object Net.NetworkCredential('', $secure)).Password.Trim()
if ($key -notmatch "^[sr]k_${mode}_") { throw "That is not a $mode secret key. Nothing was changed." }

$hookUrl = 'https://genielist-app.o87enterprises.workers.dev/api/stripe'
$api = 'https://api.stripe.com/v1/webhook_endpoints'
$auth = @{ Authorization = "Bearer $key" }
$events = 'checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.trial_will_end'
$body = 'url=' + [uri]::EscapeDataString($hookUrl) + (-join ($events | ForEach-Object { "&enabled_events[]=$_" }))

function Save-Secret($name, $value) {
  $value | npx wrangler secret put $name -c wrangler.jsonc
  if ($LASTEXITCODE) { throw "Cloudflare did not save $name. Run this again." }
}

# Stripe shows a webhook's secret only once, so GenieList's own old one is replaced after the new one is saved
$old = @((Invoke-RestMethod "${api}?limit=100" -Headers $auth).data | Where-Object { $_.url -eq $hookUrl })
$hook = Invoke-RestMethod $api -Method Post -Headers $auth -ContentType 'application/x-www-form-urlencoded' -Body $body
Save-Secret STRIPE_WEBHOOK_SECRET $hook.secret
Save-Secret STRIPE_SECRET_KEY $key
foreach ($o in $old) { $null = Invoke-RestMethod "$api/$($o.id)" -Method Delete -Headers $auth }

Write-Host "`nDone: $mode payments are on."
