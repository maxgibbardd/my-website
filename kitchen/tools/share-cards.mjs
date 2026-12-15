// Builds a share page and a 1200x630 preview card for every recipe in SEED_RECIPES.
// Run from the kitchen folder after adding or changing a recipe:
//   cd kitchen/tools && npm install && cd .. && node tools/share-cards.mjs
// Writes r/<id>/index.html (Open Graph tags, then forwards to /kitchen/#<id>) and share/<id>.jpg.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const SITE = "https://my-website-kappa-ashen.vercel.app/kitchen"; // the Kitchen section of the main site
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const require = createRequire(join(here, "package.json"));
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = await import("playwright")); }

const html = readFileSync(join(root, "index.html"), "utf8");
const line = html.split("\n").find(l => l.startsWith("const SEED_RECIPES = "));
const recipes = JSON.parse(line.slice("const SEED_RECIPES = ".length).replace(/;\s*$/, ""));

const font = p => pathToFileURL(join(here, "node_modules", p)).href;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const EMOJI = [
  [/quiche|frittata|omelet|egg/i, "🥚"], [/pierogi|dumpling|gnocchi/i, "🥟"],
  [/soup|stew|chili|broth|ramen/i, "🍲"], [/salad|slaw/i, "🥗"], [/bowl/i, "🥣"],
  [/pasta|spaghetti|noodle|lasagna/i, "🍝"], [/chicken|poultry|wing/i, "🍗"],
  [/beef|steak|brisket/i, "🥩"], [/fish|salmon|shrimp/i, "🐟"],
];
// Keep in sync with COURSES in index.html: fill, text on light.
const COURSES = { Starters: ["#D9822B", "#A35F18"], Soups: ["#C0492E", "#A63D25"], Salads: ["#5C8A3A", "#4A7230"],
  Bowls: ["#E3A72F", "#8F650F"], Mains: ["#6B3361", "#6B3361"], Sides: ["#3E7C6E", "#31665A"],
  Desserts: ["#B23A62", "#9E3156"], Drinks: ["#2B6F8A", "#245E75"] };
const initialOf = r => ((r.title || "?").match(/[A-Za-z]/) || ["?"])[0].toUpperCase();
const emoji = r => (EMOJI.find(([re]) => re.test([r.title, r.category, r.description].join(" "))) || [0, "🥘"])[1];

function cardHtml(r){
  const photo = r.photos?.[0];
  const img = photo ? pathToFileURL(join(root, photo.src)).href : null;
  const meta = [r.time ? String(r.time).replace(/^about\s+/i, "") : null, r.baseServings ? "serves " + r.baseServings : null].filter(Boolean).join(", ");
  const [cFill, cText] = COURSES[r.category] || ["#1F3B2D", "#1F3B2D"];
  const len = (r.title || "").length;
  const size = len > 48 ? 52 : len > 32 ? 64 : 80;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:"Bodoni Moda";font-style:normal;font-weight:400 900;src:url(${font("@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2")}) format("woff2")}
@font-face{font-family:"Bodoni Moda";font-style:italic;font-weight:400 900;src:url(${font("@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-opsz-italic.woff2")}) format("woff2")}
@font-face{font-family:Hanken;src:url(${font("@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2")}) format("woff2");font-weight:300 800}
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{background:#FBFBF8;color:#1A1A18;font-family:Hanken,sans-serif;position:relative}
.panel{position:absolute;inset:0 auto 0 0;width:630px;background:${cFill}}
.photo{position:absolute;left:90px;top:90px;width:450px;height:450px;overflow:hidden;background:#F0EFE9;display:grid;place-items:center;
  box-shadow:0 24px 50px -18px rgba(0,0,0,.6);font-family:"Bodoni Moda",serif;font-style:italic;font-size:220px;color:${cText}}
.photo img{width:100%;height:100%;object-fit:cover;display:block}
.text{position:absolute;left:700px;right:70px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
.cat{font-family:"Bodoni Moda",serif;font-style:italic;font-weight:600;font-size:26px;color:${cText}}
h1{font-family:"Bodoni Moda",serif;font-weight:500;font-size:${size}px;line-height:1;letter-spacing:-.02em;margin:16px 0 0;text-wrap:balance}
.double{width:56px;height:4px;border-radius:2px;background:${cFill};margin:30px 0 22px}
.meta{font-family:"Bodoni Moda",serif;font-style:italic;font-size:24px;color:#6B675E}
.brand{position:absolute;right:70px;bottom:46px;font-family:"Bodoni Moda",serif;font-style:italic;font-size:24px;color:#1F3B2D}
</style></head><body>
<div class="panel"></div>
<div class="photo">${img ? `<img src="${img}">` : esc(initialOf(r))}</div>
<div class="text">
  <div class="cat">${esc(r.category || "Recipe")}</div>
  <h1>${esc(r.title)}</h1>
  <div class="double"></div>
  ${meta ? `<div class="meta">${esc(meta)}</div>` : ""}
</div>
<div class="brand">Max's Cookbook</div>
</body></html>`;
}

function sharePage(r){
  const url = `${SITE}/r/${r.id}/`;
  const image = `${SITE}/share/${r.id}.jpg`;
  const title = `${r.title} · Max's Cookbook`;
  const desc = r.description || "A recipe from Max's Cookbook.";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Max's Cookbook">
<meta property="og:title" content="${esc(r.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(r.title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(r.title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${image}">
<script>location.replace("/kitchen/#${r.id}");</script>
<style>body{font-family:system-ui,sans-serif;background:#F3F6EA;color:#232A1E;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#D1442A;font-weight:700}</style>
</head>
<body><p>Opening <a href="/kitchen/#${r.id}">${esc(r.title)}</a>…</p></body>
</html>
`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const r of recipes){
  if (r.photos?.[0] && !existsSync(join(root, r.photos[0].src))) throw new Error("Missing photo for " + r.id);
  const tmp = join(here, ".card.html");
  writeFileSync(tmp, cardHtml(r));
  await page.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  mkdirSync(join(root, "share"), { recursive: true });
  await page.screenshot({ path: join(root, "share", r.id + ".jpg"), type: "jpeg", quality: 88 });
  mkdirSync(join(root, "r", r.id), { recursive: true });
  writeFileSync(join(root, "r", r.id, "index.html"), sharePage(r));
  console.log("built", r.id);
}
await browser.close();
rmSync(join(here, ".card.html"), { force: true });
