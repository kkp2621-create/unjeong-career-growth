import { readFileSync, writeFileSync } from 'node:fs';
import { categories, orderedPosts, postIdPattern } from '../assets/board-shared.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const text = html => html.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g,
  (_, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]).trim();

const entries = categories.map(category => {
  const html = read(`${category}.html`);
  const board = html.split('data-category-board id="board">')[1]?.split('</main>')[0];
  if (!board) throw new Error(`Missing board: ${category}`);
  const title = text(html.match(/<title>([^<]*)<\/title>/)[1].split(' | ')[0]);
  const ids = new Set();
  const posts = Array.from(board.matchAll(/<section\b[^>]*\bdata-post-id="([^"]+)"([^>]*)>([\s\S]*?)(?=<section\b[^>]*\bdata-post-id="|$)/g), ([, id, attributes, content]) => {
    const published = attributes.match(/\bdata-published="([^"]+)"/)?.[1] ?? '';
    if (!postIdPattern.test(id) || ids.has(id) || (published && !/^\d{4}-\d{2}-\d{2}$/.test(published))) throw new Error(`Invalid post: ${category}/${id}`);
    const order = attributes.match(/\bdata-order="(\d+)"/)?.[1] ?? '';
    ids.add(id);
    return { dataset: { published, order }, id, title: content.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/)?.[1] };
  });
  const latest = orderedPosts(posts)[0];
  if (!latest) throw new Error(`Empty board: ${category}`);
  return { category, board: title, id: latest.id, title: latest.id === 'intro' ? title + ' 안내' : text(latest.title || title), published: latest.dataset.published, ...(latest.dataset.order ? { order: Number(latest.dataset.order) } : {}) };
});
entries.sort((a, b) => (b.order || 0) - (a.order || 0) || b.published.localeCompare(a.published));
const path = new URL('../assets/board-latest.json', import.meta.url);
const content = JSON.stringify(entries, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== content) throw new Error('Board index is out of date');
} else {
  writeFileSync(path, content);
}
console.log(`${entries.length} boards indexed`);
