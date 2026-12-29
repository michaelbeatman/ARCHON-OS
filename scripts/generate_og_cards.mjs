import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SITE = path.join(ROOT, "site");
const IMG_DIR = path.join(SITE, "assets", "img");

const handsB64 = fs.readFileSync(path.join(IMG_DIR, "davinci_creation.webp")).toString("base64");
const font = (name) => fs.readFileSync(path.join(SITE, "assets", "fonts", `${name}.woff2`)).toString("base64");
const geistB64 = fs.readFileSync(path.join(SITE, "assets", "fonts", "geist-latin.woff2")).toString("base64");

const LANGS = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt", "ru", "zh", "pl", "tr"];

// Karten zur neuen Startseite (HOME_LANGS in build_site_i18n.py): gleiche Überschrift, weiß.
const HOME_TITLES = Object.fromEntries(
  LANGS.map((lang) => {
    const file = path.join(SITE, "i18n", "home", `${lang}.json`);
    return [lang, JSON.parse(fs.readFileSync(file, "utf8"))["hero.h1"]];
  }),
);
const facesB64 = fs.readFileSync(path.join(IMG_DIR, "og-faces.webp")).toString("base64");

const CJK = { ja: "'Noto Sans CJK JP', sans-serif", ko: "'Noto Sans CJK KR', sans-serif", zh: "'Noto Sans CJK SC', sans-serif" };

function buildHomeHtml(lang) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${geistB64}) format('woff2'); font-weight: 100 900; }
  @font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${font("geist-latin-ext")}) format('woff2'); font-weight: 100 900; unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${font("geist-cyrillic")}) format('woff2'); font-weight: 100 900; unicode-range: U+0400-045F, U+2116; }
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #0c0c0e; font-family: 'Geist', ${CJK[lang] || "sans-serif"}; }
  .hands { position: absolute; right: -250px; top: -70px; width: 960px; opacity: .5; -webkit-mask-image: linear-gradient(to right, transparent 5%, #000 45%); }
  .name { position: absolute; left: 64px; top: 48px; font-size: 30px; font-weight: 700; letter-spacing: -.02em; }
  h1 { position: absolute; left: 64px; top: 118px; font-size: 82px; line-height: 1.04; font-weight: 700; letter-spacing: -.04em; white-space: nowrap; }
  .faces { position: absolute; left: 0; bottom: 0; width: 1200px; height: 200px; background: url(data:image/webp;base64,${facesB64}) left / auto 200px; }
  </style></head><body><img class="hands" src="data:image/webp;base64,${handsB64}"><div class="name">Archon OS</div>
  <h1>${HOME_TITLES[lang]}</h1><div class="faces"></div></body></html>`;
}

// Bilder für die Links zum Teilen (site/i18n/share.json), Aufruf einzeln über den Namen.
const SHARE = JSON.parse(fs.readFileSync(path.join(SITE, "i18n", "share.json"), "utf8"));

function buildShareHtml(card) {
  const art = fs.readFileSync(path.join(IMG_DIR, `${card.art}.webp`)).toString("base64");
  const top = card.h1.split("<br>").length === 2 ? 160 : 118;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${geistB64}) format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #0c0c0e; font-family: 'Geist', sans-serif; }
  .art { position: absolute; ${card.artCss}; -webkit-mask-image: linear-gradient(to right, transparent 5%, #000 45%); }
  .name { position: absolute; left: 64px; top: 48px; font-size: 30px; font-weight: 700; letter-spacing: -.02em; }
  h1 { position: absolute; left: 64px; top: ${top}px; font-size: 82px; line-height: 1.04; font-weight: 700; letter-spacing: -.04em; white-space: nowrap; }
  .band { position: absolute; inset: 430px 0 0 0; background: ${card.color}; color: ${card.ink}; display: flex; align-items: center; padding: 0 64px; gap: 40px; }
  .band b { flex: 1; font-size: 33px; line-height: 1.15; font-weight: 650; letter-spacing: -.02em; border-left: 4px solid currentColor; padding: 6px 0 6px 20px; }
  </style></head><body><img class="art" src="data:image/webp;base64,${art}"><div class="name">Archon OS</div>
  <h1>${card.h1}</h1><div class="band">${card.facts.map((f) => `<b>${f}</b>`).join("")}</div></body></html>`;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });

  // Optional nur einzelne Sprachen: node scripts/generate_og_cards.mjs de en
  const only = process.argv.slice(2);
  for (const lang of LANGS) {
    if (only.length && !only.includes(lang)) continue;
    await page.setContent(buildHomeHtml(lang), { waitUntil: "load" });
    // Lange Überschriften so weit verkleinern, dass sie neben den Händen Platz haben.
    await page.evaluate(async () => {
      await document.fonts.ready;
      const h1 = document.querySelector("h1");
      for (let size = 82; h1.offsetWidth > 900 && size > 48; size -= 2) h1.style.fontSize = `${size}px`;
    });
    const outPath = path.join(IMG_DIR, `og-card-${lang}.png`);
    await page.screenshot({ path: outPath, type: "png" });
    console.log("Generated", outPath);
  }

  for (const [slug, card] of Object.entries(SHARE)) {
    if (only.length && !only.includes(slug)) continue;
    await page.setContent(buildShareHtml(card), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(IMG_DIR, `share-${slug}.png`), type: "png" });
  }

  // Keep og-card.png and social-preview.png in sync with the English card
  const enCard = path.join(IMG_DIR, "og-card-en.png");
  fs.copyFileSync(enCard, path.join(IMG_DIR, "og-card.png"));
  fs.copyFileSync(enCard, path.join(SITE, "assets", "social-preview.png"));
  console.log("Synced og-card.png and assets/social-preview.png");

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
