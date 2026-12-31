const BASE = "https://linovels.com";
const ID = "linovels";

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
function titleOf(node) {
  return clean(node?.textContent) || clean(node?.getAttribute?.("title")) ||
    clean(node?.getAttribute?.("aria-label")) || clean(node?.querySelector?.("img")?.alt);
}
function cardRoot(anchor) {
  return anchor.closest("article, .novel-card, .book-card, .manga, .item, .card") ||
    anchor.parentElement?.parentElement?.parentElement || anchor.parentElement;
}
function parseCards(doc, base = BASE) {
  const found = new Map();
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = abs(a.getAttribute("href"), base);
    if (!url || new URL(url).origin !== BASE) continue;
    const path = new URL(url).pathname;
    if (path === "/" || /chapter|\\/page\\/|category|tag|author|\\/search/i.test(path)) continue;
    if (path.split("/").filter(Boolean).length > 2) continue;
    const root = cardRoot(a);
    const img = root?.querySelector("img");
    const title = titleOf(a) || clean(img?.alt);
    if (!title || title.length < 2 || title.length > 180) continue;
    const context = clean(root?.textContent);
    if (adultText(context) || adultText(title)) continue;
    const image = img?.getAttribute("data-src") || img?.getAttribute("data-lazy-src") || img?.getAttribute("src");
    const previous = found.get(url);
    const card = {
      url, title,
      ...(image ? { coverUrl: abs(image, base) } : {}),
      ...(context && context !== title ? { subtitle: context.slice(0, 140) } : {})
    };
    if (!previous || (!previous.coverUrl && card.coverUrl)) found.set(url, card);
  }
  return [...found.values()];
}
function headingSections(doc) {
  const sections = [];
  const headings = [...doc.querySelectorAll("h2, h3")];
  for (const heading of headings) {
    const title = clean(heading.textContent);
    if (!title) continue;
    let node = heading.parentElement;
    for (let i = 0; i < 3 && node && !node.querySelector("a[href]"); i++) node = node.parentElement;
    const cards = node ? parseCards(node) : [];
    if (cards.length) sections.push({ id: "section-" + sections.length, title, cards: cards.slice(0, 30) });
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
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = abs(a.getAttribute("href"), base);
    if (!url || new URL(url).origin !== BASE) continue;
    const label = titleOf(a);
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
  const header = doc.querySelector("main, article, .novel, .book, body");
  const headerText = clean(header?.textContent || "");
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
      try { return new URL(url).hostname === "linovels.com" || new URL(url).hostname === "www.linovels.com"; }
      catch { return false; }
    },
    async getHomeSections() {
      const response = await host.fetch(BASE + "/");
      if (response.status >= 400) throw new Error(ID + ": تعذّر تحميل الصفحة الرئيسية (" + response.status + ").");
      const doc = html(response.text);
      let sections = headingSections(doc);
      if (!sections.length) {
        const cards = parseCards(doc).slice(0, 30);
        if (cards.length) sections = [{ id: "latest", title: "أحدث الروايات", cards }];
      }
      if (!sections.length) throw new Error(ID + ": لم أجد قوائم الروايات في الصفحة الرئيسية.");
      return sections.slice(0, 8);
    },
    async search(query, page = 1) {
      const q = clean(query);
      const p = Math.max(1, Number(page) || 1);
      if (!q) return { cards: [], hasMore: false, query: q, page: p };
      const candidates = [
        BASE + "/?s=" + encodeURIComponent(q) + "&page=" + p,
        BASE + "/search?q=" + encodeURIComponent(q) + "&page=" + p,
        BASE + "/?query=" + encodeURIComponent(q) + "&page=" + p
      ];
      let doc, cards = [];
      for (const url of candidates) {
        const response = await host.fetch(url);
        if (response.status >= 400) continue;
        const parsed = html(response.text);
        const next = parseCards(parsed, url);
        if (next.length) { doc = parsed; cards = next; break; }
      }
      return { cards: cards.slice(0, 40), hasMore: false, query: q, page: p };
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
