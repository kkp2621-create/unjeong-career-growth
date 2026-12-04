import { categories, orderedPosts } from './board-shared.mjs';
import { apiBase } from './board-config.mjs';

const element = (tag, value, className) => {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
};

async function request(category, post, query, body) {
  const response = await fetch(`${apiBase}/api/board/${category}/${post}${query}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store'
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || '잠시 후 다시 시도해 주세요.');
  return result;
}

function visitorId() {
  const key = 'ujcc-board-visitor';
  try {
    const previous = localStorage.getItem(key);
    if (/^[0-9a-f-]{36}$/.test(previous || '')) return previous;
    const next = crypto.randomUUID();
    localStorage.setItem(key, next);
    return next;
  } catch {
    return crypto.randomUUID();
  }
}

function reactions(category, post) {
  const visitor = visitorId();
  const box = element('section', '', 'board-reactions');
  const like = element('button', '좋아요');
  like.type = 'button';
  const heading = element('h3', '댓글');
  const list = element('ol', '', 'board-comments');
  const status = element('p');
  status.setAttribute('role', 'status');
  const form = element('form');
  const field = element('textarea');
  field.id = 'board-comment';
  field.required = true;
  field.maxLength = 500;
  field.rows = 4;
  const label = element('label', '댓글 작성');
  label.htmlFor = field.id;
  const guidance = element('small', '댓글은 등록 즉시 익명으로 공개됩니다. 개인정보와 학생을 알아볼 수 있는 내용을 적지 마세요.');
  const trap = element('input', '', 'board-trap');
  trap.tabIndex = -1;
  trap.autocomplete = 'off';
  trap.setAttribute('aria-hidden', 'true');
  const submit = element('button', '댓글 등록');
  submit.type = 'submit';
  const more = element('button', '댓글 더 보기');
  more.type = 'button';
  more.hidden = true;
  let offset = 0;
  let liked = false;
  let writing = false;
  let readSequence = 0;
  let started = Date.now();

  function render(data, append = false) {
    liked = data.liked;
    like.textContent = `좋아요 ${data.likes}`;
    like.setAttribute('aria-pressed', String(liked));
    like.disabled = liked;
    heading.textContent = `댓글 ${data.commentCount}`;
    if (!append) list.replaceChildren();
    list.append(...data.comments.map(comment => element('li', comment.body)));
    offset = list.childElementCount;
    more.hidden = offset >= data.commentCount;
    submit.disabled = false;
  }

  function load(next = 0) {
    const sequence = ++readSequence;
    return request(category, post, `?visitor=${encodeURIComponent(visitor)}&offset=${next}`).then(data => { if (sequence === readSequence && !writing) render(data, next > 0); });
  }

  function failure(error) {
    status.textContent = error instanceof SyntaxError || error instanceof TypeError
      ? '댓글과 좋아요 서비스를 연결할 수 없습니다.' : error.message;
  }

  like.disabled = submit.disabled = true;
  load().catch(failure);
  const refresh = () => {
    if (document.visibilityState === 'visible' && !writing && !more.disabled && offset <= 20) load().catch(() => {});
  };
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 10000);
  like.addEventListener('click', async () => {
    if (writing) return;
    writing = true;
    readSequence++;
    like.disabled = true;
    try {
      render(await request(category, post, '', { action: 'like', visitor }));
      status.textContent = '좋아요가 등록되었습니다.';
    } catch (error) {
      failure(error);
      like.disabled = liked;
    } finally { writing = false; }
  });
  more.addEventListener('click', async () => {
    more.disabled = true;
    try { await load(offset); } catch (error) { failure(error); }
    finally { more.disabled = false; }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (writing) return;
    writing = true;
    readSequence++;
    submit.disabled = true;
    try {
      render(await request(category, post, '', { action: 'comment', visitor, body: field.value, trap: trap.value, elapsed: Date.now() - started }));
      form.reset();
      started = Date.now();
      status.textContent = '댓글을 등록했습니다.';
    } catch (error) { failure(error); }
    finally { writing = false; submit.disabled = false; }
  });
  form.append(label, guidance, field, trap, submit);
  box.append(like, heading, list, more, form, status);
  return box;
}

function mountBoard(board, category) {
  const posts = orderedPosts(board.querySelectorAll(':scope > [data-post-id]'));
  if (!posts.length) return;
  const params = new URLSearchParams(location.search);
  const hash = location.hash.slice(1);
  const linked = posts.find(post => post.dataset.postId === params.get('post') ||
    (hash && (post.id === hash || Array.from(post.querySelectorAll('[id]')).some(node => node.id === hash))));
  const requested = Number(params.get('page'));
  const index = linked ? posts.indexOf(linked) : Number.isInteger(requested) && requested > 0 && requested <= posts.length ? requested - 1 : 0;
  posts.forEach((post, position) => { post.hidden = position !== index; });
  const active = posts[index];
  active.append(reactions(category, active.dataset.postId));
  if (posts.length > 1) {
    const nav = element('nav', '', 'board-pages');
    nav.setAttribute('aria-label', '게시글 페이지');
    posts.forEach((post, position) => {
      const number = position + 1;
      const link = element('a', String(number));
      link.href = `?post=${post.dataset.postId}#board`;
      link.setAttribute('aria-label', `${number}번 게시글 · ${post.querySelector('h2,h3')?.textContent || '카테고리 안내'}`);
      if (position === index) link.setAttribute('aria-current', 'page');
      nav.append(link);
    });
    board.append(nav);
  }
}

async function mountHome(home) {
  const cards = home.querySelector('.new-grid');
  try {
    const response = await fetch('assets/board-latest.json');
    if (!response.ok) throw new Error();
    const entries = await response.json();
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      if (!categories.includes(entry.category) || !/^[a-z0-9-]+$/.test(entry.id)) continue;
      const link = element('a', '', 'new-card');
      link.href = `${entry.category}.html?post=${entry.id}#board`;
      link.append(element('p', entry.board), element('h3', entry.title));
      fragment.append(link);
    }
    cards.replaceChildren(fragment);
  } catch {
    cards.textContent = '최신 게시글을 불러오지 못했습니다.';
  }
}

const category = location.pathname.split('/').pop().replace(/\.html$/, '');
const board = document.querySelector('[data-category-board]');
const home = document.querySelector('[data-board-home]');
if (board && categories.includes(category)) mountBoard(board, category);
if (home) mountHome(home);
