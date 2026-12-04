import { apiBase } from './board-config.mjs';
const form = document.querySelector('form');
const key = document.querySelector('#token');
const select = document.querySelector('#state');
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
    const state = select.value;
    const result = await api(`?status=${state}${cursor ? '&before=' + cursor : ''}`);
    if (select.value !== state) return;
    for (const comment of result.comments) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${comment.category} / ${comment.post} (#${comment.id})`;
      const body = document.createElement('p');
      body.textContent = comment.body;
      item.append(title, body);
      for (const [action, label] of state === 'pending' ? [['approve', '공개 승인'], ['delete', '삭제']] : [['delete', '삭제']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', async () => {
          if (action === 'delete' && !confirm('이 댓글을 삭제할까요?')) return;
          for (const control of item.querySelectorAll('button')) control.disabled = true;
          try {
            await api('', { id: comment.id, action });
            item.remove();
            status.textContent = action === 'approve' ? '댓글을 공개했습니다.' : '댓글을 삭제했습니다.';
          } catch (error) {
            status.textContent = error.message;
            for (const control of item.querySelectorAll('button')) control.disabled = false;
          }
        });
        item.append(button);
      }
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
select.addEventListener('change', () => { list.replaceChildren(); more.hidden = true; status.textContent = ''; });
more.addEventListener('click', async () => {
  more.disabled = true;
  try { await load(true); } finally { more.disabled = false; }
});
