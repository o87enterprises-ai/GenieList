# GenieList: design and build overview (for approval)

Nothing below is built until you approve it.

## The bar

Your reference images set it. The penthouse images are quality standards, not designs to copy. No design ships unless it holds up next to them on desktop and on a phone.
They guide style only: no brand, logo, photo or wording is copied.

## What exists today (rendered 2026-12-08)

| Design | Verdict | Why |
|---|---|---|
| Site: Editorial | Reject | Plain centred text, no photo in the first screen, reads as generic AI |
| Site: 3D teardown | Reject | Toy brick house that covers the headline |
| Site: 3D showroom | Reject | Toy low-poly car |
| Site: Cinematic tour | Rework | Good full-bleed photo, ordinary everything else |
| Ad: Spotlight | Rework | Closest to the bar |
| Ad: Editorial | Rework | Strong idea, crude spacing |
| Ad: Showcase | Reject | Small boxed photo, weak hierarchy |

The 27-model 3D library is low-poly vehicles and devices. It has nothing at your quality level for homes.

## Three site families (each is a site and a matching ad set)

| Family | From your image | Look | Best for |
|---|---|---|---|
| **Director** | Folioblox | Warm colour wash, portrait hero, huge headline, numbered services | The agent's own brand |
| **Showcase** | Headphones page | Pale and airy, giant word behind one subject, slow reveals | One signature listing |
| **Editorial** | Mafia page | Monochrome, massive type cut by the subject, hard bands | A bold agent or brokerage |

Ads come in square, tall, story and print flyer.

Motion on every site: staged entrance, scroll-linked parallax, section reveals, smooth scroll, and a still version for people who turn motion off.

## How you approve

You approve every template and 3D model, on desktop and phone, before the final demo push.

| Item | Status |
|---|---|
| 3D floor plan | Approved 2026-12-08, as it is |
| Showcase site (`sites/showcase/`) | Approved 2026-12-08, deployed to the demo |
| Director site (`sites/director/`) | Approved 2026-12-08, deployed to the demo |
| Editorial site (`sites/editorial/`) | Approved 2026-12-08, deployed to the demo |
| Ad sets: 12 designs (`web/art.js`) | Approved 2026-12-08 |
| Postcards: 3 fronts and the address side | Approved 2026-12-08 |

## Quality gates in the app

- Photos too small or too dark are refused, with a plain reason.
- The agent picks a family and fills in a few words. Layout, type and spacing are locked.
- No AI-written filler text.

## "Fully working" in demo mode

| Tile | Works for real, free | Needs outside approval or money |
|---|---|---|
| Tour | Built | |
| Site | Pick a family, publish a live page | Agent's own domain |
| Post | Plan, best times, finished images to download | Auto-posting (Meta review, weeks) |
| Ads | Design and download | Running the ad (agent's ad spend) |
| Leads | Real list fed by forms on the sites and tours | |
| Mail | Map area, list upload, print-ready postcard PDF | Printing and postage |
| Charts | Real visits, tour views and leads | |
| Performance | Ten real page checks, her site beside competitors she enters; Google's own scores once a free key is set | Search ranking and traffic comparisons (paid data) |

Build order after the 3D floor plan: Site, Leads, Charts, Performance, Ads, Post, Mail.
