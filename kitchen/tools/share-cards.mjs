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

// Keep in sync with COURSES in index.html (fill colors).
const COURSES = { Starters: "#D9822B", Soups: "#C0492E", Salads: "#5C8A3A", Bowls: "#E3A72F", Mains: "#6B3361",
  Sides: "#3E7C6E", Desserts: "#B23A62", Drinks: "#2B6F8A" };

// The card matches the Kitchen page (see ../DESIGN.md): the dish photo taped down on the espresso desk
// on the left, a notebook page with its red margin rule on the right, title in Fraunces with a pencil
// underline in the course color, and a small rosemary sprig beside the name. Recipes without a photo
// get a rosemary sprig laid across an empty paper square.
function cardHtml(r){
  const photo = r.photos?.[0];
  const img = photo ? pathToFileURL(join(root, photo.src)).href : null;
  const meta = [r.time ? String(r.time).replace(/^about\s+/i, "") : null, r.baseServings ? "serves " + r.baseServings : null].filter(Boolean).join(", ");
  const c = COURSES[r.category] || "#9C7840";
  const len = (r.title || "").length;
  const size = len > 48 ? 54 : len > 24 ? 62 : 80;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Fraunces;font-weight:100 900;src:url(${font("@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2")}) format("woff2")}
@font-face{font-family:Hanken;font-weight:300 800;src:url(${font("@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2")}) format("woff2")}
@font-face{font-family:Plex;font-weight:400;src:url(${font("@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2")}) format("woff2")}
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{background:#1b140f;color:#f1e8da;font-family:Hanken,sans-serif;position:relative;--c:${c};--ct:color-mix(in oklab,var(--c) 60%,#fff)}
.sheet{position:absolute;left:630px;top:0;right:0;bottom:0;background:#261d16;box-shadow:-18px 0 40px -24px rgba(0,0,0,.8)}
.sheet::before{content:"";position:absolute;top:0;bottom:0;left:56px;width:2px;background:#8a4a40}
.photo{position:absolute;left:88px;top:92px;width:446px;height:446px;transform:rotate(-1.4deg);border-radius:3px;overflow:visible;
  box-shadow:0 26px 44px -20px rgba(0,0,0,.85)}
.photo .pic{position:absolute;inset:0;border-radius:3px;overflow:hidden;background:#261d16;display:grid;place-items:center}
.photo .pic img{width:100%;height:100%;object-fit:cover;display:block}
.photo .pic.empty{border:2px dashed rgba(185,171,152,.45)}
.photo .pic.empty svg{width:380px;height:auto;transform:rotate(-28deg)}
.photo::before{content:"";position:absolute;z-index:2;top:-20px;left:50%;width:36%;height:42px;transform:translateX(-50%) rotate(-2.5deg);background:rgba(226,214,190,.34);
  clip-path:polygon(0 10%,4% 0,50% 5%,96% 0,100% 12%,97% 34%,100% 58%,97% 80%,100% 100%,52% 95%,4% 100%,0 88%,3% 64%,0 40%,3% 22%)}
.text{position:absolute;left:720px;right:56px;top:20px;bottom:110px;display:flex;flex-direction:column;justify-content:center}
.cat{font-family:Plex,monospace;font-size:24px;color:var(--ct)}
h1{position:relative;font-family:Fraunces,serif;font-variation-settings:"SOFT" 100,"opsz" 96;font-weight:470;font-size:${size}px;line-height:1.04;letter-spacing:-.02em;margin:18px 0 0;text-wrap:balance}
h1 svg{position:absolute;overflow:visible}
h1 svg path{fill:none;stroke:var(--ct);stroke-width:3.2;stroke-linecap:round}
.meta{font-family:Plex,monospace;font-size:23px;color:#b9ab98;margin-top:34px}
.brand{position:absolute;left:720px;bottom:46px;display:flex;align-items:center;gap:14px;font-family:Fraunces,serif;font-variation-settings:"SOFT" 100;font-weight:480;font-size:28px;color:#f1e8da}
.brand svg{width:96px;height:auto}
.stem{fill:none;stroke:#8a7553;stroke-width:2.2;stroke-linecap:round}
.lf.top{fill:#6f8f5e}.lf.under{fill:#a7b59c}
</style></head><body>
<div class="photo"><div class="pic${img ? "" : " empty"}">${img ? `<img src="${img}">` : `<svg class="sprig" data-sprig="190,18,6,1.15"></svg>`}</div></div>
<div class="sheet"></div>
<div class="text">
  <div class="cat">${esc(r.category || "Recipe")}</div>
  <h1>${esc(r.title)}</h1>
  ${meta ? `<div class="meta">${esc(meta)}</div>` : ""}
</div>
<div class="brand"><svg class="sprig" data-sprig="82,9,3,1.6"></svg>Max's Cookbook</div>
<script>
// Same rosemary as the Kitchen page: a bowed stem with near-opposite needles angled toward the tip.
function rnd(seed){ let s = seed; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
function sprig(len, pairs, seed, bend, ls){
  const r = rnd(seed), P = t => [t * len, -bend * 4 * t * (1 - t)], tan = t => Math.atan2(-bend * 4 * (1 - 2 * t), len);
  let out = '<path class="stem" d="M0 0 Q ' + len / 2 + ' ' + (-bend * 2) + ' ' + len + ' 0"/>';
  for (let i = 0; i < pairs; i++){
    const t = 0.08 + 0.86 * (i / (pairs - 1)), [x, y] = P(t), a = tan(t) * 180 / Math.PI;
    const L = ((len * 0.105) * (1 - 0.45 * t) + r() * 2) * ls, w = Math.max(1.4, L * 0.13);
    for (const side of [-1, 1]){
      const ang = a + side * (42 - 16 * t) + (r() - .5) * 7;
      out += '<g transform="translate(' + x + ' ' + (y + side * 1.1) + ') rotate(' + ang + ')">' +
        '<path class="lf under" d="M0 0 Q ' + L * .45 + ' ' + w * 1.3 + ' ' + L + ' 0Z"/>' +
        '<path class="lf top" d="M0 0 Q ' + L * .45 + ' ' + (-w) + ' ' + L + ' 0 Q ' + L * .45 + ' ' + w + ' 0 0Z"/></g>';
    }
  }
  return out + '<path class="lf top" d="M' + len + ' 0 q 6 -1 11 -1 q -5 2 -11 1Z"/>';
}
document.querySelectorAll("[data-sprig]").forEach((el, k) => {
  const [len, pairs, bend, ls] = el.dataset.sprig.split(",").map(Number);
  el.setAttribute("viewBox", "-10 " + (-bend * 2 - 22) + " " + (len + 26) + " " + (bend * 2 + 40));
  el.innerHTML = sprig(len, pairs, 7 + k * 6, bend, ls);
});
// Pencil underline under the title's last line.
document.fonts.ready.then(() => {
  const h = document.querySelector("h1"), rg = document.createRange(); rg.selectNodeContents(h);
  const rs = [...rg.getClientRects()]; const last = rs[rs.length - 1], box = h.getBoundingClientRect();
  const w = last.width + 10, R = rnd(11), y = () => (6 + (R() - .5) * 3.4).toFixed(2);
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("width", w); s.setAttribute("height", 12); s.setAttribute("viewBox", "0 0 " + w + " 12");
  s.style.left = (last.left - box.left - 5) + "px"; s.style.top = (last.bottom - box.top + 2) + "px";
  s.innerHTML = '<path d="M2 ' + y() + ' C ' + w * .3 + ' ' + y() + ', ' + w * .62 + ' ' + y() + ', ' + (w - 2) + ' ' + y() + '"/>';
  h.append(s); document.body.dataset.ready = "1";
});
</script>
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
<style>body{font-family:Georgia,serif;background:#1b140f;color:#f1e8da;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#9cc27a}</style>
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
  await page.waitForSelector("body[data-ready]");
  mkdirSync(join(root, "share"), { recursive: true });
  await page.screenshot({ path: join(root, "share", r.id + ".jpg"), type: "jpeg", quality: 88 });
  mkdirSync(join(root, "r", r.id), { recursive: true });
  writeFileSync(join(root, "r", r.id, "index.html"), sharePage(r));
  console.log("built", r.id);
}
await browser.close();
rmSync(join(here, ".card.html"), { force: true });
