# Switches GenieList payments on. Test mode by default; -Live takes real money.
# Run it yourself, after `stripe login`. No key is printed.
param([switch]$Live)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

$mode = if ($Live) { 'LIVE' } else { 'test' }
$events = 'checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.trial_will_end'
$stripeArgs = @('webhook_endpoints', 'create', '--url', 'https://genielist-app.o87enterprises.workers.dev/api/stripe')
foreach ($e in $events) { $stripeArgs += '-d', "enabled_events[]=$e" }
if ($Live) { $stripeArgs += '--live' }

$hook = (& stripe @stripeArgs) -join "`n" | ConvertFrom-Json
if (-not $hook.secret) { throw "Stripe did not create the $mode webhook. Run 'stripe login' and try again." }
$hook.secret | npx wrangler secret put STRIPE_WEBHOOK_SECRET -c wrangler.jsonc
Remove-Variable hook

Write-Host "`nNow paste your Stripe $mode SECRET key (dashboard > Developers > API keys) at the prompt below."
npx wrangler secret put STRIPE_SECRET_KEY -c wrangler.jsonc
Write-Host "`nDone: $mode payments are on. Running this again adds a second webhook; delete the old one in Stripe first."
