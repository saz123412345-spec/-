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
  return (value || "").replace(/\\s+/g, " ").trim();
}
function abs(value, base = BASE) {
  try { return new URL(value, base).href; } catch { return ""; }
}
function adultText(value) {
  return /(?:\\+\\s*18|18\\s*\\+|للبالغين|محتوى\\s*ناضج|للكبار\\s*فقط)/i.test(value || "");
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
  if (src && !/^data:image\\//i.test(src)) return src;
  const srcset = img.getAttribute("data-srcset") || img.getAttribute("srcset");
  if (srcset) return srcset.split(",")[0].trim().split(/\\s+/)[0];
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
  return values.find(v => v.length > 2 && !/^(رائجة|مستمرة|مكتملة|جديدة|\\+18)$/i.test(v)) || "";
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

export default function createSource(host) {
  return {
    canHandle(url) {
      try { return /(^|\\.)linovels\\.com$/i.test(new URL(url).hostname); }
      catch { return false; }
    },
    async getHomeSections() {
      const response = await host.fetch(BASE + "/");
      if (response.status >= 400) throw new Error(ID + ": تعذّر تحميل الصفحة الرئيسية (" + response.status + ").");
      const sections = parseHomeSections(html(response.text));
      if (!sections.length) throw new Error(ID + ": لم أجد روايات ذات أغلفة في الصفحة الرئيسية.");
      return sections.slice(0, 6);
    },
    async search(query, page = 1) {
      const q = clean(query);
      const p = Math.max(1, Number(page) || 1);
      if (!q) return { cards: [], hasMore: false, query: q, page: p };
      // Keep Arabic query text intact; Linovels accepts it through its site search.
      const candidates = [
        BASE + "/?s=" + encodeURIComponent(q) + "&post_type=novel" + (p > 1 ? "&paged=" + p : ""),
        BASE + "/?s=" + encodeURIComponent(q) + (p > 1 ? "&paged=" + p : ""),
        BASE + "/search/" + encodeURIComponent(q) + "/"
      ];
      for (const url of candidates) {
        const response = await host.fetch(url);
        if (response.status >= 400) continue;
        const cards = parseNovelCards(html(response.text), url);
        if (cards.length) return { cards: cards.slice(0, 50), hasMore: false, query: q, page: p };
      }
      return { cards: [], hasMore: false, query: q, page: p };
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
