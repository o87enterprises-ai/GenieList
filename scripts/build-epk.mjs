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
/* 2. Copy the real template (tour). Never sites/ or demo/: real person's profile        */
/* ------------------------------------------------------------------ */
cpSync(src("template"), dst("template"), { recursive: true });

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

console.log(
  `EPK built → ${out}\n` +
    `  photos optimized: ${photoCount}\n` +
    `  tour:             template/?data=listing.json\n` +
    `  signup URL:       ${signupUrl}\n` +
    `  promo code:       ${promoCode}`
);