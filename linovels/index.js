const BASE = "https://linovels.com";
const ID = "linovels";
const SECTION_NAMES = [
  { id: "popular", match: /الأكثر شعبية/, title: "الأكثر شعبية" },
  { id: "latest", match: /أحدث الروايات/, title: "أحدث الروايات" },
  { id: "top-rated", match: /أعلى الروايات تقييماً|أعلى الروايات تقييمًا/, title: "أعلى الروايات تقييماً" }
];

function html(text) {
  return new DOMParser().parseFromString(text, "text/html");
}
function clean(value) {
  return (value || "").replace(/\s+/g, " ").trim();
}
function abs(value, base = BASE) {
  try { return new URL(value, base).href; } catch { return ""; }
}
function adultText(value) {
  return /(?:\+\s*18|18\s*\+|للبالغين|محتوى\s*ناضج|للكبار\s*فقط)/i.test(value || "");
}
function isNovelUrl(value, base = BASE) {
  const url = abs(value, base);
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.origin !== BASE || u.search || u.hash) return false;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length !== 1) return false;
    const slug = parts[0].toLowerCase();
    if (/^(category|tag|author|search|page|chapter|login|register|store|support|about|contact|privacy|terms|community|random|feed|wp-admin)$/i.test(slug)) return false;
    if (/(?:chapter|الفصل|فصل|category|tag|author|search|page)/i.test(slug)) return false;
    return true;
  } catch { return false; }
}
function cardRoot(anchor) {
  return anchor.closest("article, .novel-card, .book-card, .manga, .item, .card, [class*='novel'], [class*='book']") ||
    anchor.parentElement?.parentElement?.parentElement || anchor.parentElement;
}
function imageOf(node) {
  const img = node?.querySelector?.("img");
  if (!img) return "";
  const src = img.getAttribute("data-src") || img.getAttribute("data-lazy-src") ||
    img.getAttribute("data-original") || img.getAttribute("src");
  if (src && !/^data:image\//i.test(src)) return src;
  const srcset = img.getAttribute("data-srcset") || img.getAttribute("srcset");
  if (srcset) return srcset.split(",")[0].trim().split(/\s+/)[0];
  return "";
}
function titleOfNovel(anchor, root) {
  const img = root?.querySelector?.("img");
  const heading = root?.querySelector?.("h2, h3, h4, .title, [class*='title']");
  const values = [
    heading?.textContent,
    img?.getAttribute("alt"),
    anchor.getAttribute("title"),
    anchor.getAttribute("aria-label")
  ].map(clean).filter(Boolean);
  return values.find(v => v.length > 2 && !/^(رائجة|مستمرة|مكتملة|جديدة|\+18)$/i.test(v)) || "";
}
function parseNovelCards(doc, base = BASE) {
  const found = new Map();
  for (const a of doc.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    if (!isNovelUrl(href, base)) continue;
    const url = abs(href, base);
    const root = cardRoot(a);
    const image = imageOf(a) || imageOf(root);
    if (!image) continue;
    const title = titleOfNovel(a, root);
    if (!title || title.length > 180) continue;
    const context = clean(root?.textContent || a.textContent);
    if (adultText(title) || adultText(context)) continue;
    const coverUrl = abs(image, base);
    if (!coverUrl) continue;
    const card = { url, title, coverUrl };
    if (!found.has(url)) found.set(url, card);
  }
  return [...found.values()];
}
function sectionCards(heading) {
  let node = heading.parentElement;
  let best = [];
  for (let depth = 0; depth < 6 && node; depth++, node = node.parentElement) {
    const cards = parseNovelCards(node);
    if (cards.length > best.length) best = cards;
    if (cards.length >= 2) break;
    if (node.tagName === "BODY") break;
  }
  return best;
}
function parseHomeSections(doc) {
  const sections = [];
  for (const heading of doc.querySelectorAll("h2, h3")) {
    const headingText = clean(heading.textContent);
    const match = SECTION_NAMES.find(item => item.match.test(headingText));
    if (!match) continue;
    const cards = sectionCards(heading);
    if (cards.length) sections.push({
      id: match.id,
      title: match.title,
      cards: cards.slice(0, 40)
    });
  }
  if (!sections.length) {
    const cards = parseNovelCards(doc).slice(0, 40);
    if (cards.length) sections.push({ id: "novels", title: "الروايات", cards });
  }
  return sections;
}
function getImage(doc) {
  const img = doc.querySelector('meta[property="og:image"]')?.content ||
    doc.querySelector('main img, article img, .novel-cover img, img[alt*="غلاف"]')?.getAttribute("src");
  return img ? abs(img) : undefined;
}
function getChapterLinks(doc, base) {
  const items = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href]")) {
    const url = abs(a.getAttribute("href"), base);
    if (!url || new URL(url).origin !== BASE) continue;
    const label = clean(a.textContent) || clean(a.getAttribute("title"));
    const path = new URL(url).pathname;
    if (!label || adultText(label) || !/(?:chapter|الفصل|فصل)/i.test(path + " " + label)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({ id: items.length + 1, title: label, url, lines: [] });
  }
  return items;
}
function parseNovel(doc, url) {
  const title = clean(doc.querySelector("h1")?.textContent) ||
    clean(doc.querySelector('meta[property="og:title"]')?.content) || "رواية بلا عنوان";
  if (adultText(clean(doc.querySelector("h1")?.parentElement?.parentElement?.textContent))) {
    throw new Error(ID + ": هذا العنوان مقيّد بالعمر ولا يمكن عرضه.");
  }
  const chapters = getChapterLinks(doc, url);
  if (!chapters.length) throw new Error(ID + ": لم أتمكن من العثور على قائمة الفصول في صفحة الرواية.");
  const description = clean(
    doc.querySelector('meta[name="description"]')?.content ||
    doc.querySelector(".description, .summary, .novel-description, .content-description")?.textContent
  );
  const tags = [...doc.querySelectorAll(".tag, .genre, a[href*='genre'], a[href*='tag']")]
    .map(x => clean(x.textContent)).filter(x => x && !adultText(x)).slice(0, 30);
  const author = clean(doc.querySelector(".author, [rel='author'], a[href*='author']")?.textContent);
  return {
    title, author, language: "ar", direction: "rtl",
    coverUrl: getImage(doc), description, tags, meta: [],
    volumes: [{ id: 1, title: "الفصول", chapters }]
  };
}


const RENDER_CARDS_SCRIPT = `
  const clean = value => (value || "").replace(/\\s+/g, " ").trim();
  const abs = value => { try { return new URL(value, location.href).href; } catch { return ""; } };
  const adult = value => /(?:\\+\\s*18|18\\s*\\+|للبالغين|محتوى\\s*ناضج|للكبار\\s*فقط)/i.test(value || "");
  const isNovel = value => {
    try {
      const u = new URL(value, location.href);
      if (u.origin !== "https://linovels.com" || u.search || u.hash) return false;
      const p = u.pathname.split("/").filter(Boolean);
      if (p.length !== 1) return false;
      return !/^(category|tag|author|search|page|chapter|login|register|store|support|about|contact|privacy|terms|community|random|feed|wp-admin)$/i.test(p[0]) &&
        !/(chapter|الفصل|فصل|category|tag|author|search|page)/i.test(p[0]);
    } catch { return false; }
  };
  const titleFrom = (a, root, img, href) => {
    const h = root && root.querySelector("h2,h3,h4,.title,[class*='title']");
    let title = clean(h && h.textContent) || clean(img && img.getAttribute("alt")) ||
      clean(a.getAttribute("title")) || clean(a.getAttribute("aria-label"));
    if (!title || /^(رائجة|مستمرة|مكتملة|جديدة|\\+18)$/i.test(title)) {
      try {
        const slug = new URL(href).pathname.split("/").filter(Boolean).pop();
        title = decodeURIComponent(slug || "").replace(/[-_]+/g, " ").trim();
      } catch {}
    }
    return title;
  };
  const cardFor = a => {
    const href = abs(a.getAttribute("href"));
    if (!href || !isNovel(href)) return null;
    const root = a.closest("article,.novel-card,.book-card,.manga,.item,.card,[class*='novel'],[class*='book']") ||
      a.parentElement?.parentElement?.parentElement || a.parentElement;
    const img = a.querySelector("img") || (root && root.querySelector("img"));
    if (!img) return null;
    const raw = img.getAttribute("data-src") || img.getAttribute("data-lazy-src") ||
      img.getAttribute("data-original") || img.getAttribute("data-srcset") ||
      img.getAttribute("src") || img.getAttribute("srcset") || "";
    const coverUrl = abs(raw.split(",")[0].trim().split(/\\s+/)[0]);
    if (!coverUrl || /^data:/i.test(coverUrl)) return null;
    const title = titleFrom(a, root, img, href);
    const context = clean((root && root.textContent) || a.textContent) + " " +
      clean(img.getAttribute("alt")) + " " + title;
    if (!title || title.length > 180 || adult(context)) return null;
    return { url: href, title, coverUrl };
  };
  const cardsIn = node => {
    const out = new Map();
    if (!node) return [];
    for (const a of node.querySelectorAll("a[href]")) {
      const card = cardFor(a);
      if (card && !out.has(card.url)) out.set(card.url, card);
    }
    return [...out.values()];
  };
  const headingText = node => clean(node.textContent);
  const names = [
    { id: "popular", re: /الأكثر شعبية/, title: "الأكثر شعبية" },
    { id: "latest", re: /أحدث الروايات/, title: "أحدث الروايات" },
    { id: "top-rated", re: /أعلى الروايات تقييماً|أعلى الروايات تقييمًا/, title: "أعلى الروايات تقييماً" }
  ];
  const sections = [];
  for (const h of document.querySelectorAll("h2,h3")) {
    const label = headingText(h);
    const spec = names.find(x => x.re.test(label));
    if (!spec) continue;
    let node = h.parentElement, best = [];
    for (let depth = 0; depth < 7 && node; depth++, node = node.parentElement) {
      const cards = cardsIn(node);
      if (cards.length > best.length) best = cards;
      if (cards.length >= 2 || node.tagName === "BODY") break;
    }
    if (best.length) sections.push({ id: spec.id, title: spec.title, cards: best.slice(0, 40) });
  }
  if (!sections.length) {
    const cards = cardsIn(document).slice(0, 40);
    if (cards.length) sections.push({ id: "novels", title: "الروايات", cards });
  }
  return sections;
`;

export default function createSource(host) {
  return {
    canHandle(url) {
      try { return /(^|\.)linovels\.com$/i.test(new URL(url).hostname); }
      catch { return false; }
    },
    async getHomeSections() {
      const sections = await host.renderAndExtract(BASE + "/", {
        waitForSelector: "h2",
        timeoutMs: 25000,
        script: RENDER_CARDS_SCRIPT
      });
      if (!Array.isArray(sections) || !sections.length) throw new Error(ID + ": لم أجد بطاقات الروايات بعد تحميل الصفحة التفاعلية.");
      return sections.slice(0, 6);
    },
    async search(query, page = 1) {
      const q = clean(query);
      const p = Math.max(1, Number(page) || 1);
      if (!q) return { cards: [], hasMore: false, query: q, page: p };
      const url = BASE + "/?s=" + encodeURIComponent(q) + (p > 1 ? "&paged=" + p : "");
      const cards = await host.renderAndExtract(url, {
        waitForPredicate: "document.readyState === 'complete'",
        timeoutMs: 25000,
        script: RENDER_CARDS_SCRIPT
      });
      const all = Array.isArray(cards) ? cards.flatMap(section => section.cards || []) : [];
      const unique = [...new Map(all.map(card => [card.url, card])).values()];
      return { cards: unique.slice(0, 50), hasMore: false, query: q, page: p };
    },
    async getNovel(url) {
      const response = await host.fetch(url);
      if (response.status >= 400) throw new Error(ID + ": تعذّر تحميل الرواية (" + response.status + ").");
      return parseNovel(html(response.text), url);
    },
    async getChapterContent(chapter) {
      const response = await host.fetch(chapter.url);
      if (response.status >= 400) throw new Error(ID + ": تعذّر تحميل الفصل (" + response.status + ").");
      const doc = html(response.text);
      const candidates = [
        ".chapter-content", ".reading-content", ".reader-content",
        ".chapter-body", ".entry-content", "article", "main"
      ];
      let body = null;
      for (const selector of candidates) {
        const node = doc.querySelector(selector);
        if (node && clean(node.textContent).length > 100) { body = node; break; }
      }
      if (!body) throw new Error(ID + ": لم أتمكن من تحديد نص الفصل.");
      const lines = [];
      for (const node of body.querySelectorAll("p, h2, h3, blockquote, img")) {
        if (node.tagName === "IMG") {
          const src = node.getAttribute("data-src") || node.getAttribute("src");
          if (src) lines.push({ type: "image", content: abs(src, chapter.url) });
          continue;
        }
        const text = clean(node.textContent);
        if (text && text.length > 1 && !adultText(text)) lines.push({ type: "text", content: text });
      }
      if (!lines.length) {
        const text = clean(body.textContent);
        if (text) lines.push({ type: "text", content: text });
      }
      return lines;
    }
  };
}
