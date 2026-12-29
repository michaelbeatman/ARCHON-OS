import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SITE = path.join(ROOT, "site");
const IMG_DIR = path.join(SITE, "assets", "img");

const bgB64 = fs.readFileSync(path.join(IMG_DIR, "davinci_og_bg.jpg")).toString("base64");
const handsB64 = fs.readFileSync(path.join(IMG_DIR, "davinci_creation.webp")).toString("base64");
const geistB64 = fs.readFileSync(path.join(SITE, "assets", "fonts", "geist-latin.woff2")).toString("base64");
const geistMonoB64 = fs.readFileSync(path.join(SITE, "assets", "fonts", "geist-mono-latin.woff2")).toString("base64");

const CARDS = {
  en: {},
  de: {},
  es: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "SISTEMA OPERATIVO AGÉNTICO",
    tagline: "SO Multiagente para Empresas · Control de Costes y Auditoría",
    pills: ["72 Especialistas", "80 Frameworks", "Passkey & Auditoría SHA-256"],
  },
  fr: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "SYSTÈME D'EXPLOITATION AGENTIQUE",
    tagline: "OS Multi-Agents d'Entreprise · Gouvernance & Conformité RGPD",
    pills: ["72 Spécialistes", "80 Frameworks", "Passkey & Audit SHA-256"],
  },
  it: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "SISTEMA OPERATIVO AGENTICO",
    tagline: "OS Multi-Agente Aziendale · Governance, Costi e Auditabilità",
    pills: ["72 Specialisti", "80 Framework", "Passkey & Audit SHA-256"],
  },
  ja: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "エージェンティック OS",
    tagline: "企業向けマルチエージェント OS · ガバナンスと監査性",
    pills: ["72名の専門家", "80フレームワーク", "Passkey & SHA-256 監査"],
  },
  ko: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "에이전틱 운영체제",
    tagline: "엔터프라이즈 멀티에이전트 OS · 거버넌스 및 감사 추적",
    pills: ["72명의 전문가", "80개 프레임워크", "Passkey & SHA-256 감사"],
  },
  nl: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "AGENTISCH BESTURINGSSYSTEEM",
    tagline: "Enterprise Multi-Agent OS · Governance, Budget & Audit",
    pills: ["72 Specialisten", "80 Frameworks", "Passkey & SHA-256 Audit"],
  },
  pt: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "SISTEMA OPERATIVO AGÊNTICO",
    tagline: "SO Multiagente Empresarial · Governança, Custos e Auditoria",
    pills: ["72 Especialistas", "80 Frameworks", "Passkey & Auditoria SHA-256"],
  },
  ru: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "АГЕНТНАЯ ОПЕРАЦИОННАЯ СИСТЕМА",
    tagline: "Мультиагентная ОС для бизнеса · Контроль бюджета и аудит",
    pills: ["72 специалиста", "80 фреймворков", "Passkey и SHA-256 аудит"],
  },
  zh: {
    eyebrow: "OPEN SOURCE · MIT · ZERO-EGRESS",
    title: "ARCHON OS",
    subtitle: "智能体操作系统",
    tagline: "企业级多智能体操作系统 · 治理、预算控制与可审计性",
    pills: ["72位专家", "80个框架", "Passkey 与 SHA-256 审计"],
  },
};

// Karten zur neuen Startseite (HOME_LANGS in build_site_i18n.py): gleiche Überschrift, weiß.
const HOME_TITLES = Object.fromEntries(
  ["de", "en"].map((lang) => {
    const file = path.join(SITE, "i18n", "home", `${lang}.json`);
    return [lang, JSON.parse(fs.readFileSync(file, "utf8"))["hero.h1"]];
  }),
);
const facesB64 = fs.readFileSync(path.join(IMG_DIR, "home", "faces.webp")).toString("base64");

function buildHomeHtml(lang) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${geistB64}) format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #0c0c0e; font-family: 'Geist', sans-serif; }
  .hands { position: absolute; right: -250px; top: -70px; width: 960px; opacity: .5; -webkit-mask-image: linear-gradient(to right, transparent 5%, #000 45%); }
  .name { position: absolute; left: 64px; top: 48px; font-size: 30px; font-weight: 700; letter-spacing: -.02em; }
  h1 { position: absolute; left: 64px; top: 118px; font-size: 82px; line-height: 1.04; font-weight: 700; letter-spacing: -.04em; white-space: nowrap; }
  .faces { position: absolute; left: 0; bottom: 0; width: 1200px; height: 200px; background: url(data:image/webp;base64,${facesB64}) left / auto 200px; }
  </style></head><body><img class="hands" src="data:image/webp;base64,${handsB64}"><div class="name">Archon OS</div>
  <h1>${HOME_TITLES[lang]}</h1><div class="faces"></div></body></html>`;
}

function buildHtml(lang, data) {
  if (HOME_TITLES[lang]) return buildHomeHtml(lang);
  const pillsHtml = data.pills
    .map((p) => `<span class="pill">${p}</span>`)
    .join("");
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'Geist';
    src: url(data:font/woff2;base64,${geistB64}) format('woff2');
    font-weight: 100 900;
    font-style: normal;
  }
  @font-face {
    font-family: 'Geist Mono';
    src: url(data:font/woff2;base64,${geistMonoB64}) format('woff2');
    font-weight: 100 900;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #07090b;
    color: #f3f5f8;
    font-family: 'Geist', 'Segoe UI', 'Noto Sans CJK JP', 'Noto Sans CJK KR', 'Noto Sans CJK SC', 'Yu Gothic UI', 'Malgun Gothic', 'Microsoft YaHei', sans-serif;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #07090b;
  }
  .bg-plate {
    position: absolute;
    inset: 0;
    background-image: url(data:image/jpeg;base64,${bgB64});
    background-size: cover;
    background-position: center;
    opacity: 0.92;
  }
  .hands-plate {
    position: absolute;
    left: -30px;
    top: -55px;
    width: 1260px;
    height: 844px;
    background-image: url(data:image/webp;base64,${handsB64});
    background-size: contain;
    background-repeat: no-repeat;
    background-position: center;
    opacity: 0.88;
    filter: contrast(1.08) brightness(0.95);
  }
  .scrim {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 68% 58% at 50% 50%, rgba(7, 9, 12, 0.80) 0%, rgba(7, 9, 12, 0.48) 55%, rgba(7, 9, 12, 0.25) 100%),
      linear-gradient(180deg, rgba(7, 9, 12, 0.45) 0%, rgba(7, 9, 12, 0.15) 35%, rgba(7, 9, 12, 0.55) 100%);
  }
  .frame-border {
    position: absolute;
    inset: 18px;
    border: 1px solid rgba(226, 232, 240, 0.14);
    pointer-events: none;
  }
  .corner {
    position: absolute;
    width: 14px;
    height: 14px;
    border-color: rgba(226, 232, 240, 0.45);
    border-style: solid;
  }
  .corner.tl { top: 18px; left: 18px; border-width: 1.5px 0 0 1.5px; }
  .corner.tr { top: 18px; right: 18px; border-width: 1.5px 1.5px 0 0; }
  .corner.bl { bottom: 18px; left: 18px; border-width: 0 0 1.5px 1.5px; }
  .corner.br { bottom: 18px; right: 18px; border-width: 0 1.5px 1.5px 0; }

  .content {
    position: relative;
    z-index: 10;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 48px 96px;
  }
  .eyebrow {
    font-family: 'Geist Mono', monospace;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.22em;
    color: rgba(203, 213, 225, 0.78);
    margin-bottom: 18px;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  }
  .title {
    font-size: 92px;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 0.98;
    color: #ffffff;
    text-shadow: 0 6px 32px rgba(0, 0, 0, 0.95), 0 2px 8px rgba(0, 0, 0, 0.9);
  }
  .subtitle {
    margin-top: 12px;
    font-size: 27px;
    font-weight: 700;
    letter-spacing: 0.16em;
    color: #e2e8f0;
    text-shadow: 0 3px 18px rgba(0, 0, 0, 0.95);
  }
  .divider {
    width: 140px;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(226, 232, 240, 0.55), transparent);
    margin: 22px 0 18px;
  }
  .tagline {
    font-size: 23px;
    font-weight: 500;
    line-height: 1.35;
    max-width: 880px;
    color: rgba(241, 245, 249, 0.92);
    text-shadow: 0 2px 16px rgba(0, 0, 0, 0.95);
  }
  .pills {
    margin-top: 26px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
  }
  .pill {
    font-family: 'Geist Mono', 'Geist', 'Segoe UI', 'Yu Gothic UI', 'Malgun Gothic', 'Microsoft YaHei', sans-serif;
    font-size: 15px;
    font-weight: 500;
    letter-spacing: 0.03em;
    color: #e2e8f0;
    background: rgba(10, 14, 20, 0.78);
    border: 1px solid rgba(203, 213, 225, 0.28);
    padding: 8px 18px;
    border-radius: 999px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55);
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="bg-plate"></div>
    <div class="hands-plate"></div>
    <div class="scrim"></div>
    <div class="frame-border"></div>
    <div class="corner tl"></div>
    <div class="corner tr"></div>
    <div class="corner bl"></div>
    <div class="corner br"></div>
    <div class="content">
      <div class="eyebrow">${data.eyebrow}</div>
      <div class="title">${data.title}</div>
      <div class="subtitle">${data.subtitle}</div>
      <div class="divider"></div>
      <div class="tagline">${data.tagline}</div>
      <div class="pills">${pillsHtml}</div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });

  // Optional nur einzelne Sprachen: node scripts/generate_og_cards.mjs de en
  const only = process.argv.slice(2);
  for (const [lang, data] of Object.entries(CARDS)) {
    if (only.length && !only.includes(lang)) continue;
    await page.setContent(buildHtml(lang, data), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const outPath = path.join(IMG_DIR, `og-card-${lang}.png`);
    await page.screenshot({ path: outPath, type: "png" });
    console.log("Generated", outPath);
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
