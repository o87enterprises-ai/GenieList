import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error(
    "\nMissing dependency: sharp\n" +
      "Run: npm install --save-dev sharp\n"
  );
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist-epk");

const src = (...parts) => path.join(root, ...parts);
const dst = (...parts) => path.join(out, ...parts);

/* ------------------------------------------------------------------ */
/* 0. Clean output + create directories                                */
/* ------------------------------------------------------------------ */
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const dir of [
  "assets/generated",
  "assets/photos",
  "samples/king-city/photos",
]) {
  mkdirSync(dst(...dir.split("/")), { recursive: true });
}

/* ------------------------------------------------------------------ */
/* 1. Copy the EPK shell                                                */
/* ------------------------------------------------------------------ */
cpSync(src("epk"), out, { recursive: true });

/* ------------------------------------------------------------------ */
/* 2. Copy the real template (tour) and demo/sites listing pages        */
/* ------------------------------------------------------------------ */
cpSync(src("template"), dst("template"), { recursive: true });
cpSync(src("demo"), dst("demo"), { recursive: true });
cpSync(src("sites"), dst("sites"), { recursive: true });

/* ------------------------------------------------------------------ */
/* 3. Optimize sample photos into samples/king-city/photos and assets   */
/* ------------------------------------------------------------------ */
async function optimizeDir(from, to, width) {
  mkdirSync(to, { recursive: true });

  const names = readdirSync(from).filter((name) =>
    /\.(jpe?g|png|webp)$/i.test(name)
  );

  for (const name of names) {
    const targetName = name
      .replace(/\.jpeg$/i, ".jpg")
      .replace(/\.png$/i, ".jpg")
      .replace(/\.webp$/i, ".jpg");

    await sharp(path.join(from, name))
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 84, mozjpeg: true })
      .toFile(path.join(to, targetName));
  }

  return names.length;
}

const photoCount = await optimizeDir(
  src("samples", "king-city", "photos"),
  dst("samples", "king-city", "photos"),
  1600
);

// Mirror optimized photos to assets/photos for the EPK mini-tours.
cpSync(dst("samples", "king-city", "photos"), dst("assets", "photos"), {
  recursive: true,
});

// Copy any non-photo sample files (floor plan, metadata, etc.).
for (const entry of readdirSync(src("samples", "king-city"))) {
  if (entry.toLowerCase() === "photos") continue;
  cpSync(
    src("samples", "king-city", entry),
    dst("samples", "king-city", entry),
    { recursive: true }
  );
}

/* ------------------------------------------------------------------ */
/* 4. Rewrite the tour listing and write it beside template/index.html  */
/* ------------------------------------------------------------------ */
function rewriteListing(value) {
  if (Array.isArray(value)) return value.map(rewriteListing);

  if (value && typeof value === "object") {
    const next = {};
    for (const [key, child] of Object.entries(value)) {
      next[key] = rewriteListing(child);
    }
    return next;
  }

  if (typeof value === "string") {
    const match = value.match(
      /(?:\.\.\/)?samples\/king-city\/photos\/([^/]+)$/
    );
    if (match) return `../assets/photos/${match[1]}`;
  }

  return value;
}

const listing = rewriteListing(
  JSON.parse(readFileSync(src("template", "listing.json"), "utf8"))
);

listing.property = {
  ...listing.property,
  mls: "DEMO",
  status: "Example tour",
  address: "11490 SW Crown Dr #2",
  city: "King City",
  state: "OR",
  zip: "97224",
};
listing.agent = {
  ...listing.agent,
  name: "Sample Realty",
  brokerage: "GenieList Demo",
};
listing.disclaimer =
  "Example tour built from sample listing photos and floor plan (11490 SW Crown Dr #2). Not a live listing.";

writeFileSync(
  dst("template", "listing.json"),
  JSON.stringify(listing, null, 2)
);

/* ------------------------------------------------------------------ */
/* 5. Final listing examples (real rendered HTML pages)                 */
/* ------------------------------------------------------------------ */
function pickSrc(candidates) {
  for (const rel of candidates) {
    const clean = rel.split("#")[0];
    if (existsSync(src(...clean.split("/")))) return rel;
  }
  return "";
}

const desktopSrc =
  process.env.EPK_DESKTOP_SRC ||
  pickSrc([
    "sites/editorial/index.html",
    "demo/site.html",
    "sites/director/index.html",
    "sites/showcase/index.html",
  ]);

const roomSrc =
  process.env.EPK_ROOM_SRC ||
  (existsSync(src("demo", "view.html"))
    ? "demo/view.html"
    : desktopSrc
      ? `${desktopSrc}#living`
      : "");

const examples = [];

if (desktopSrc) {
  examples.push({
    id: "desktop",
    src: desktopSrc,
    width: 1440,
    height: 900,
    kicker: "CROWN · Desktop Listing",
    title: "Editorial Hero",
    caption:
      "11490 SW Crown Dr #2 · King City, OR 97224 · $149,900 · 1 bed · 1 bath · 771 sq ft",
    scrollSelector: "",
  });
}

if (roomSrc) {
  examples.push({
    id: "room",
    src: roomSrc,
    width: 1440,
    height: 900,
    kicker: "Living Room · 18'9\" x 12'4\"",
    title: "Room Spread",
    caption:
      "Editorial multi-photo spread with room dimensions and walkthrough flow.",
    scrollSelector: roomSrc.includes("#") ? `#${roomSrc.split("#")[1]}` : "",
  });
}

if (desktopSrc) {
  examples.push({
    id: "mobile",
    src: desktopSrc,
    width: 390,
    height: 844,
    kicker: "CROWN · Mobile Card",
    title: "Mobile Listing Card",
    caption:
      "Shareable vertical layout for social, text, and mobile buyers.",
    scrollSelector: "",
  });
}

writeFileSync(
  dst("assets", "generated", "examples.json"),
  JSON.stringify(
    {
      property: {
        brand: "SAMPLE REALTY",
        headline: "CROWN",
        address: "11490 SW Crown Dr #2",
        city: "KING CITY, OR 97224",
        price: "$149,900",
        specs: "1 BED · 1 BATH · 771 SQ FT",
      },
      examples,
    },
    null,
    2
  )
);

/* ------------------------------------------------------------------ */
/* 6. Mini-tour data                                                    */
/* ------------------------------------------------------------------ */
const tours = {
  property: {
    address: "11490 SW Crown Dr #2",
    city: "King City",
    state: "OR",
    price: 149900,
    beds: 1,
    baths: 1,
    sqft: 771,
  },
  tours: [
    {
      id: "living",
      name: "Living Room",
      size: "18'9\" x 12'4\"",
      photos: [
        {
          src: "assets/photos/listing-03.jpg",
          caption: "Living room toward the patio slider",
        },
        {
          src: "assets/photos/listing-04.jpg",
          caption: "Living room, park-greenbelt view",
        },
      ],
      hotspots: [
        {
          x: 58,
          y: 55,
          label: "Patio slider",
          photo: 0,
          caption: "A new vinyl slider opens to a private patio.",
        },
        {
          x: 32,
          y: 45,
          label: "Park view",
          photo: 1,
          caption: "Living room, park-greenbelt view.",
        },
        {
          x: 70,
          y: 70,
          label: "Open plan",
          photo: 0,
          caption: "Living and dining sit on one level.",
        },
      ],
    },
    {
      id: "kitchen",
      name: "Kitchen",
      size: "10'7\" x 7'9\"",
      photos: [
        {
          src: "assets/photos/listing-12.jpg",
          caption: "Kitchen",
        },
        {
          src: "assets/photos/listing-13.jpg",
          caption: "Kitchen counters and dishwasher",
        },
      ],
      hotspots: [
        {
          x: 36,
          y: 45,
          label: "Range",
          photo: 1,
          caption: "Kitchen counters and dishwasher.",
        },
        {
          x: 62,
          y: 55,
          label: "Sink",
          photo: 0,
          caption: "Kitchen sink and breakfast nook.",
        },
        {
          x: 74,
          y: 70,
          label: "Pantry",
          photo: 1,
          caption: "Pantry shelving stays.",
        },
      ],
    },
    {
      id: "bedroom",
      name: "Bedroom",
      size: "14'3\" x 9'11\"",
      photos: [
        {
          src: "assets/photos/listing-18.jpg",
          caption: "Bedroom",
        },
        {
          src: "assets/photos/listing-19.jpg",
          caption: "Bedroom closets",
        },
      ],
      hotspots: [
        {
          x: 58,
          y: 40,
          label: "Closets",
          photo: 1,
          caption: "Bedroom closets.",
        },
        {
          x: 34,
          y: 55,
          label: "Window",
          photo: 0,
          caption: "Bedroom window and closets.",
        },
        {
          x: 60,
          y: 72,
          label: "Room to king bed",
          photo: 0,
          caption: "Room for a king bed.",
        },
      ],
    },
  ],
};

writeFileSync(
  dst("assets", "generated", "tours.json"),
  JSON.stringify(tours, null, 2)
);

/* ------------------------------------------------------------------ */
/* 7. Runtime config                                                    */
/* ------------------------------------------------------------------ */
const signupUrl =
  process.env.EPK_SIGNUP_URL ||
  "https://genielist-app.o87enterprises.workers.dev/";

const promoCode = process.env.EPK_PROMO_CODE || "GENIE50";

const config = {
  signupUrl,
  promoCode,
  utmSource: "epk",
  offer: {
    freeMonth: true,
    noUpfrontFee: true,
    discountPercent: 50,
    discountMonths: 3,
  },
};

writeFileSync(
  dst("assets", "generated", "config.js"),
  `window.GENIELIST_EPK_CONFIG = ${JSON.stringify(config, null, 2)};\n`
);

/* ------------------------------------------------------------------ */
/* 8. Social card                                                       */
/* ------------------------------------------------------------------ */
const socialSource = dst("assets", "photos", "listing-01.jpg");

if (existsSync(socialSource)) {
  const overlay = Buffer.from(`
    <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#07050d" stop-opacity=".96"/>
          <stop offset=".58" stop-color="#0d091a" stop-opacity=".72"/>
          <stop offset="1" stop-color="#07050d" stop-opacity=".36"/>
        </linearGradient>
        <radialGradient id="glow" cx="78%" cy="22%" r="42%">
          <stop offset="0" stop-color="#a78bfa" stop-opacity=".55"/>
          <stop offset="1" stop-color="#a78bfa" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#g)"/>
      <rect width="1200" height="630" fill="url(#glow)"/>
      <circle cx="86" cy="80" r="10" fill="#b79cff"/>
      <text x="112" y="89" fill="#f4f0ff" font-family="Arial, Helvetica, sans-serif"
            font-size="26" font-weight="700">GenieList</text>
      <text x="70" y="232" fill="#ffffff" font-family="Georgia, serif"
            font-size="64" font-weight="700">The tour buyers</text>
      <text x="70" y="308" fill="#ffffff" font-family="Georgia, serif"
            font-size="64" font-style="italic">can't scroll past.</text>
      <text x="70" y="392" fill="#c4b5fd" font-family="Arial, Helvetica, sans-serif"
            font-size="26">Turn listing photos + floor plan into a CROWN-level tour.</text>
      <text x="70" y="486" fill="#e9e2ff" font-family="Arial, Helvetica, sans-serif"
            font-size="24">First month free · no upfront fee · then 50% off for 3 months</text>
      <rect x="70" y="520" width="320" height="3" fill="#8b5cf6"/>
    </svg>
  `);

  await sharp(socialSource)
    .resize(1200, 630, { fit: "cover", position: "centre" })
    .composite([{ input: overlay }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(dst("assets", "generated", "social-card.jpg"));
}

console.log(
  `EPK built → ${out}\n` +
    `  photos optimized: ${photoCount}\n` +
    `  final examples:   ${examples.length} (${examples
      .map((e) => `${e.id}:${e.src}`)
      .join(", ") || "none"})\n` +
    `  tour:             template/?data=listing.json\n` +
    `  signup URL:       ${signupUrl}\n` +
    `  promo code:       ${promoCode}`
);