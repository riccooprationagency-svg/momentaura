import { existsSync } from "node:fs";
import { join } from "node:path";
import site from "../data/site.json";
import { bannerVisible } from "./christmas";
import { price, products, type Product } from "./products";

/* The homepage Christmas banner: one 2:1 render of one product, written to
 * site.json "christmasBanner" by `node scripts/images.mjs --banner` and by nothing
 * else. It is its own surface. It is not the group hero (site.json heroImage,
 * --hero), and the lead-image rule for product pages does not govern it; CLAUDE.md
 * (Imagery) carries its one authorisation line and its conditions.
 *
 * Two things are decided here, once, at build.
 *
 * Validity. The entry is checked the way hero.ts checks the hero: it throws on a
 * name the script would not have written, on a slug that is not in products.json,
 * on widths other than 800 and 1200, and on a rendition file that is not in
 * public/img/. A picture that is missing fails the build. It is never rendered
 * broken, and never quietly dropped. A null entry is the supported way to have no
 * banner, and then nothing renders.
 *
 * Visibility. bannerVisible() in christmas-state.js: dates set, today (Nairobi) on
 * or before lastOrderOn, and the product's stock above 0. The date logic is not
 * repeated here or in the component. */

/* Must match BANNER_WIDTHS in scripts/images.mjs. */
export const BANNER_WIDTHS = [800, 1200];

export interface BannerImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  kind: "render";
  slug: string;
  widths: number[];
}

const NAMED = /^\/img\/christmas-banner-800\.([0-9a-f]{8})\.webp$/;

const resolve = (): BannerImage | null => {
  const raw = (site as unknown as { christmasBanner?: unknown }).christmasBanner;
  if (raw === null || raw === undefined) return null;
  const fail = (why: string): never => {
    throw new Error(`site.json: "christmasBanner" ${why}. Never hand-edit it; run node scripts/images.mjs --banner.`);
  };
  const b = raw as Partial<BannerImage>;
  if (typeof b !== "object") return fail("must be an object or null");
  const named = typeof b.src === "string" ? NAMED.exec(b.src) : null;
  if (!named) fail(`src ${JSON.stringify(b.src)} is not a name the script would have written (/img/christmas-banner-800.<hash>.webp)`);
  if (typeof b.alt !== "string" || b.alt.trim() === "") fail("has no alt text");
  if (!Number.isInteger(b.width) || !Number.isInteger(b.height) || b.width! <= 0 || b.height! <= 0) {
    fail("needs whole-number width and height");
  }
  if (b.width! !== 2 * b.height!) fail(`is ${b.width}x${b.height}; the banner is 2:1`);
  if (b.kind !== "render") fail(`kind is ${JSON.stringify(b.kind)}; the banner is a render`);
  if (typeof b.slug !== "string" || !products.some((p) => p.slug === b.slug)) {
    fail(`slug is ${JSON.stringify(b.slug)}, which is not in products.json`);
  }
  if (!Array.isArray(b.widths) || b.widths.join() !== BANNER_WIDTHS.join()) {
    fail(`widths must be ${BANNER_WIDTHS.join(", ")}`);
  }
  for (const w of BANNER_WIDTHS) {
    for (const ext of ["avif", "webp"]) {
      const file = `christmas-banner-${w}.${named![1]}.${ext}`;
      if (!existsSync(join(process.cwd(), "public", "img", file))) {
        fail(`needs /img/${file}, which is not in public/img/`);
      }
    }
  }
  return b as BannerImage;
};

const image = resolve();
const product: Product | undefined = image ? products.find((p) => p.slug === image.slug) : undefined;

/** The banner's picture and the facts printed beside it, or null when it does not
 *  render today. The "From" figure is the lowest price among the pajama products,
 *  read from the catalogue and never typed. */
export interface Banner {
  image: BannerImage;
  href: string;
  from: string;
  srcset: (ext: "avif" | "webp") => string;
}

const resolveBanner = (): Banner | null => {
  if (!image || !product) return null;
  if (!bannerVisible(product.stock)) return null;
  const prices = products.filter((p) => p.category === "pajamas" && !p.test).map((p) => p.price);
  const stem = image.src.replace(/-800\.([0-9a-f]{8})\.webp$/, "");
  const hash = NAMED.exec(image.src)![1];
  return {
    image,
    href: `/products/${product.slug}`,
    from: price(Math.min(...prices)),
    srcset: (ext) => BANNER_WIDTHS.map((w) => `${stem}-${w}.${hash}.${ext} ${w}w`).join(", "),
  };
};

export const banner: Banner | null = resolveBanner();
