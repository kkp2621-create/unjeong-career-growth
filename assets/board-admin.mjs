import { apiBase } from './board-config.mjs';

const form = document.querySelector('form');
const key = document.querySelector('#token');
const status = document.querySelector('[role=status]');
const list = document.querySelector('ol');
const more = document.querySelector('#more');
let cursor = 0;

async function api(query = '', body) {
  const response = await fetch(`${apiBase}/api/board-admin${query}`, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { Authorization: `Bearer ${key.value}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message);
  return result;
}

async function load(append = false) {
  if (!append) {
    list.replaceChildren();
    cursor = 0;
    more.hidden = true;
  }
  try {
    const result = await api(cursor ? '?before=' + cursor : '');
    for (const comment of result.comments) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${comment.category} / ${comment.post} (#${comment.id})`;
      const body = document.createElement('p');
      body.textContent = comment.body;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '삭제';
      button.addEventListener('click', async () => {
        if (!confirm('이 댓글을 삭제할까요?')) return;
        button.disabled = true;
        try {
          await api('', { id: comment.id, action: 'delete' });
          item.remove();
          status.textContent = '댓글을 삭제했습니다.';
        } catch (error) {
          status.textContent = error.message;
          button.disabled = false;
        }
      });
      item.append(title, body, button);
      list.append(item);
      cursor = comment.id;
    }
    more.hidden = result.comments.length < 30;
    status.textContent = list.children.length ? '' : '댓글이 없습니다.';
  } catch (error) {
    status.textContent = error.message;
  }
}

form.addEventListener('submit', event => { event.preventDefault(); void load(); });
more.addEventListener('click', async () => {
  more.disabled = true;
  try { await load(true); } finally { more.disabled = false; }
});
