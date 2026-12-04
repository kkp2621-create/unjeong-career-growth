import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { categories, postIdPattern } from '../assets/board-shared.mjs';

const [category, id, snippetPath, option] = process.argv.slice(2);
const undated = option === '--undated';
if (!categories.includes(category) || !postIdPattern.test(id || '') || !snippetPath || (option && !undated)) {
  console.error('Usage: node scripts/register-board-post.mjs <category> <post-id> <content.html> [--undated]');
  process.exit(1);
}

const file = new URL(`../${category}.html`, import.meta.url);
const original = readFileSync(file, 'utf8');
const snippet = readFileSync(snippetPath, 'utf8').trim();
if (!/<h2(?:\s[^>]*)?>[\s\S]*?<\/h2>/i.test(snippet) || /\bdata-post-id\s*=|<\/?(?:html|body|article|main)\b/i.test(snippet)) {
  throw new Error('Provide a trusted HTML fragment with an h2 title, photo and body.');
}
if (original.includes(`data-post-id="${id}"`)) throw new Error('Post ID already exists in this category.');
const date = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
const marker = category === 'still-active' ? '</div></div></main>' : '</div></article>';
if (!original.includes(marker) || !original.includes('data-category-board')) throw new Error('Could not find the end of the board.');
const catalog = JSON.parse(readFileSync(new URL('../assets/board-latest.json', import.meta.url), 'utf8'));
const order = Math.max(0, ...catalog.map(entry => entry.order || 0)) + 1;
const published = undated ? '' : ` data-published="${date}"`;
const post = `<section class="board-post" data-post-id="${id}" data-order="${order}"${published}>${snippet}</section>`;
const end = original.indexOf(marker, original.indexOf('data-category-board'));
if (end < 0) throw new Error('Could not find the board insertion point.');
writeFileSync(file, original.slice(0, end) + post + original.slice(end));
try {
  execFileSync(process.execPath, [fileURLToPath(new URL('./build-board-index.mjs', import.meta.url))], { stdio: 'inherit' });
} catch (error) {
  writeFileSync(file, original);
  throw error;
}
console.log(`${category}.html?post=${id}#board`);
