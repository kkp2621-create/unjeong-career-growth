import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { categories, orderedPosts, postIdPattern } from '../assets/board-shared.mjs';

const site = 'https://ujcc2017.com';
const name = '운정진로성장연구원';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const generated = new Map();
const urls = new Set();
const htmlEscape = text => String(text).replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const plain = html => html.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => {
    if (key.startsWith('#')) {
      const point = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return point <= 0x10ffff ? String.fromCodePoint(point) : '';
    }
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[key.toLowerCase()];
  }).replace(/\s+/g, ' ').trim();
const absolute = path => new URL(path, site).href;
const postPath = (category, id) => 'post-' + category + '-' + id + '.html';
const postHref = (category, id) => id === 'intro' ? category + '.html?post=intro#board' : postPath(category, id);
const seoBlock = /<!-- BEGIN GENERATED SEARCH -->[\s\S]*?<!-- END GENERATED SEARCH -->/g;
const boardMarker = '<div class="category-board" data-category-board id="board">';
const navBlock = /<!-- BEGIN GENERATED BOARD LINKS -->[\s\S]*?<!-- END GENERATED BOARD LINKS -->/g;

function sections(html) {
  const result = [];
  const marker = /<\/?section\b[^>]*>/gi;
  const stack = [];
  for (const match of html.matchAll(marker)) {
    if (match[0].startsWith('</')) {
      const opening = stack.pop();
      if (opening?.id) result.push({ ...opening, end: match.index + match[0].length });
    } else {
      stack.push({ start: match.index, id: match[0].match(/\bdata-post-id="([^"]+)"/)?.[1], tag: match[0] });
    }
  }
  return result.sort((a, b) => a.start - b.start);
}

function describe(source, fallback) {
  const body = Array.from(source.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), ([, value]) => plain(value))
    .filter(value => value.length >= 25 && !/원문 보기|세부 정보는 덜어냈|페이스북 원문|^이양순 원장/.test(value));
  const chars = Array.from(body.join(' ') || fallback);
  if (chars.length <= 155) return chars.join('');
  const cut = chars.slice(0, 152).join('');
  return (cut.slice(0, cut.lastIndexOf(' ')) || cut) + '…';
}

function metadata(html, { url, title, description, article, image, imageAlt, author }) {
  let tags = [
    '<link rel="canonical" href="' + htmlEscape(url) + '">',
    '<meta name="description" content="' + htmlEscape(description) + '">',
    ...Object.entries({ 'og:site_name': name, 'og:locale': 'ko_KR', 'og:type': article ? 'article' : 'website',
      'og:title': title, 'og:description': description, 'og:url': url,
      ...(image ? { 'og:image': image, ...(imageAlt ? { 'og:image:alt': imageAlt } : {}) } : {}) })
      .map(([key, value]) => '<meta property="' + key + '" content="' + htmlEscape(value) + '">')
  ];
  if (article) {
    const data = { '@context': 'https://schema.org', '@type': 'Article', headline: title, description,
      url, mainEntityOfPage: url, inLanguage: 'ko-KR',
      publisher: { '@type': 'Organization', name, url: site + '/' },
      ...(author ? { author: { '@type': 'Person', name: '이양순' } } : {}),
      ...(image ? { image } : {}) };
    tags.push('<script type="application/ld+json">' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script>');
  }
  return html.replace(seoBlock, '').replace('assets/category-board.mjs"', 'assets/category-board.mjs?v=2"').replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<\/head>/i, '<!-- BEGIN GENERATED SEARCH -->' + tags.join('') + '<!-- END GENERATED SEARCH --></head>');
}

function numberedLinks(category, posts, selected) {
  if (posts.length < 2) return '';
  return '<!-- BEGIN GENERATED BOARD LINKS --><nav class="board-pages" data-board-links aria-label="게시글 페이지">' +
    posts.map((post, index) => '<a data-link-post="' + post.id + '" href="' + postHref(category, post.id) +
      '" aria-label="' + htmlEscape((index + 1) + '번 게시글 · ' + post.title) + '"' +
      (post.id === selected ? ' aria-current="page"' : '') + '>' + (index + 1) + '</a>').join('') +
    '</nav><!-- END GENERATED BOARD LINKS -->';
}

const entries = categories.map(category => {
  const file = category + '.html';
  const html = read(file).replace(navBlock, '');
  const boardStart = html.indexOf(boardMarker);
  const endMain = html.indexOf('</main>', boardStart);
  if (boardStart < 0 || endMain < 0) throw new Error('Missing board: ' + category);
  const inner = html.slice(boardStart + boardMarker.length, endMain);
  const categoryTitle = plain(html.match(/<title>([^<]*)<\/title>/i)[1].split(' | ')[0]);
  const ids = new Set();
  const posts = orderedPosts(sections(inner).map(({ start, end, id, tag }) => {
    const source = inner.slice(start, end);
    const published = tag.match(/\bdata-published="([^"]+)"/)?.[1] || '';
    const order = tag.match(/\bdata-order="(\d+)"/)?.[1] || '';
    if (!postIdPattern.test(id) || ids.has(id) || (published && !/^\d{4}-\d{2}-\d{2}$/.test(published))) {
      throw new Error('Invalid post: ' + category + '/' + id);
    }
    ids.add(id);
    const heading = source.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/)?.[1];
    const title = id === 'intro' ? categoryTitle + ' 안내' : plain(heading || categoryTitle);
    return { id, title, source, start, end, dataset: { published, order } };
  }));
  const latest = posts[0];
  if (!latest) throw new Error('Empty board: ' + category);
  const originalOrder = [...posts].sort((a, b) => a.start - b.start);
  const last = originalOrder.at(-1);
  const prefix = html.slice(0, boardStart + boardMarker.length);
  const suffix = inner.slice(last.end) + html.slice(endMain);
  const categoryUrl = absolute(file);
  urls.add(categoryUrl);
  const categoryPage = prefix + inner.slice(0, last.end) + numberedLinks(category, posts, latest.id) + suffix;
  generated.set(file, metadata(categoryPage, { url: categoryUrl, title: categoryTitle + ' | ' + name,
    description: describe((posts.find(post => post.id === 'intro') || latest).source, categoryTitle + '의 글과 활동 기록을 확인하세요.') }));

  for (const post of posts.filter(post => post.id !== 'intro')) {
    const file = postPath(category, post.id);
    const url = absolute(file);
    urls.add(url);
    const img = post.source.match(/<img\b[^>]*>/i)?.[0];
    const src = img?.match(/\bsrc="([^"]+)"/i)?.[1];
    const image = src ? absolute(src.replace(/&amp;/g, '&')) : undefined;
    const imageAlt = img?.match(/\balt="([^"]+)"/i)?.[1];
    const author = /<p\b[^>]*>\s*(?:[^<]*?\s·\s*)?이양순 원장(?:\s|<)/u.test(post.source);
    const articleBody = post.source.replace(/[ \t]+(?=\r?$)/gm, '').replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/i, '<h1$2>$3</h1>');
    const page = prefix.replace(/<(\/?)h1\b/gi, '<$1h2')
      .replace(boardMarker, boardMarker.replace(' id=', ' data-board-category="' + category + '" id='))
      + articleBody + numberedLinks(category, posts, post.id) + suffix;
    generated.set(file, metadata(page.replace(/<title>[^<]*<\/title>/i, '<title>' + htmlEscape(post.title + ' | ' + name) + '</title>'),
      { url, title: post.title, description: describe(post.source, post.title), article: true, image, imageAlt, author }));
  }
  return { category, board: categoryTitle, id: latest.id, title: latest.title, url: postHref(category, latest.id),
    published: latest.dataset.published, ...(latest.dataset.order ? { order: Number(latest.dataset.order) } : {}) };
});

entries.sort((a, b) => (b.order || 0) - (a.order || 0) || b.published.localeCompare(a.published));
generated.set('assets/board-latest.json', JSON.stringify(entries, null, 2) + '\n');
const homeCards = entries.map(entry => '<a class="new-card" href="' + htmlEscape(entry.url) + '"><p>' +
  htmlEscape(entry.board) + '</p><h3>' + htmlEscape(entry.title) + '</h3></a>').join('');
const homeBlock = /(<section\b[^>]*data-board-home[^>]*>[\s\S]*?<div class="new-grid"[^>]*>)[\s\S]*?(<\/div><\/section>)/;
const home = read('index.html');
if (!homeBlock.test(home)) throw new Error('Missing homepage board links');
generated.set('index.html', metadata(home.replace(homeBlock, (_, start, end) => start + homeCards + end), {
  url: site + '/', title: name, description: '운정진로성장연구원 이양순 원장의 심리상담, 진로코칭, 부모교육과 교육 활동을 소개합니다.'
}));
urls.add(site + '/');
for (const file of readdirSync(root).filter(file =>
  /^[a-z-]+\.html$/.test(file) && !file.startsWith('post-') && !generated.has(file) && file !== 'board-admin.html')) {
  const html = read(file);
  const title = plain(html.match(/<title>([^<]*)<\/title>/i)?.[1] || name);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';
  const url = absolute(file);
  urls.add(url);
  generated.set(file, metadata(html, { url, title, description: describe(main, title + '의 안내와 소개입니다.') }));
}
generated.set('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  [...urls].sort().map(url => '  <url><loc>' + htmlEscape(url) + '</loc></url>').join('\n') + '\n</urlset>\n');
generated.set('robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n');

const check = process.argv.includes('--check');
for (const [path, html] of generated) {
  if (check) {
    if (read(path).replace(/\r\n/g, '\n') !== html.replace(/\r\n/g, '\n')) throw new Error(path + ' is out of date');
  } else {
    let previous;
    try { previous = read(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (previous !== html) writeFileSync(new URL(path, root), html);
  }
}
console.log(entries.length + ' boards and ' + urls.size + ' canonical URLs indexed');
