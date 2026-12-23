# Buyer and seller portals: research and design (approach 1 approved and built 2026-12-23)

## Sources (read 2026-12-23)
- [Zillow buyers report 2026](https://www.zillow.com/research/buyers-housing-trends-report-2026/)
- [Zillow sellers report 2026](https://www.zillow.com/research/sellers-consumer-housing-trends-report-2026/)
- [NAR Profile of Home Buyers and Sellers 2025](https://www.nar.realtor/news/real-estate-news/nar-2025-profile-of-home-buyers-sellers-reveals-market-extremes)

## Seller pains and what GenieList can do
| Pain (evidence) | Have today | Portal adds |
|---|---|---|
| Stress: 38% cried | Nothing seller-facing | "Where we are / what's next" timeline |
| Wants maximum reach: 74% very important | Tour link, ads, posts, mail | A note from the agent |
| Is it working? Profit (52%) and timeline (36%) come first | Visit and lead counts (agent only) | Visits and inquiries for their home |
| Floor plan (78%) and tour (64%) rated highly important | Interactive tour from plan and photos | Their tour, share button |
| 71% leave home for showings | Nothing | Showing times, confirm or ask to move |
| 47% had an offer fall through; financing 44%, insurance 20% | Nothing | Checklist: proof of funds, insurance quote, inspection, appraisal |
| 78% did a prep project | Nothing | Prep checklist |

## Buyer pains and what GenieList can do
| Pain (evidence) | Have today | Portal adds |
|---|---|---|
| 64% stressed, first-timers most | Nothing buyer-facing | Step-by-step "you are here" |
| Closing costs higher than expected: 42% (51% first-time) | Nothing | "Costs to ask about" list. No estimates, so nothing is presented as advice |
| Floor plan drives interest: 82% more likely to view | Interactive tour | Saved homes with tours side by side |
| 63% (first-time 66%) wish more listings had 3D tours | Interactive tour | Same |
| 67% of first-timers want online scheduling | Ask form only | Request a showing |
| Text is the preferred channel (43%) | Lead form | One-tap text to the agent |
| 40% would feel cheated by a hidden listing | Nothing | Agent adds every matching home |

## Approaches
No buyer or seller accounts exist today; only agents sign in.

1. **Private link per client (recommended).** The agent creates a client, picks seller or buyer and attaches tours. The client opens an unguessable link, no password. Cost: anyone holding the link can see it, so it holds no documents or financial data; the agent can revoke it.
2. **Client sign-in.** Email accounts with a buyer or seller role and an invite from the agent. Safer and can hold documents. Much more work (roles, row rules, invites, emails) and a password step for a typical client (median seller age 64).
3. **Public self-signup.** Buyers and sellers join without an agent. A different product.

## Base branch
Build from `origin/main` (has the CRM and lead tables). The `stripe-billing` checkout is 43 commits behind it.

## Not in scope
Document storage, e-signing, payments, mortgage or price advice, MLS search, deploying.
