import { categories, postIdPattern } from '../assets/board-shared.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const PAGE_SIZE = 20;

async function signature(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const result = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function allowed(request, env, action) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const window = Math.floor(Date.now() / 600000);
  const fingerprint = await signature(env.BOARD_SECRET, `rate:${action}:${window}:${ip}`);
  const max = action === 'comment' ? 4 : action === 'admin' ? 12 : 45;
  const row = await env.DB.prepare(`INSERT INTO rate_limits (window, fingerprint) VALUES (?, ?)
    ON CONFLICT (window, fingerprint) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ? RETURNING attempts`).bind(window, fingerprint, max).first();
  return Boolean(row);
}

async function readBoard(env, category, post, visitor, offset) {
  const bind = sql => env.DB.prepare(sql).bind(category, post);
  const liked = visitor ? await signature(env.BOARD_SECRET, `like:${visitor.toLowerCase()}`) : '';
  const [count, own, commentCount, comments] = await env.DB.batch([
    bind('SELECT COUNT(*) AS total FROM likes WHERE category = ? AND post = ?'),
    env.DB.prepare('SELECT 1 AS found FROM likes WHERE category = ? AND post = ? AND visitor = ?').bind(category, post, liked),
    bind("SELECT COUNT(*) AS total FROM comments WHERE category = ? AND post = ? AND status = 'approved'"),
    env.DB.prepare("SELECT body FROM comments WHERE category = ? AND post = ? AND status = 'approved' ORDER BY id DESC LIMIT ? OFFSET ?").bind(category, post, PAGE_SIZE, offset)
  ]);
  return { likes: count.results[0].total, liked: Boolean(own.results.length), commentCount: commentCount.results[0].total, comments: comments.results };
}

function commentBody(value) {
  if (typeof value !== 'string' || value.length > 500) return '';
  const body = value.trim();
  const normalized = body.normalize('NFKC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g, '').toLowerCase();
  const compact = normalized.replace(/[\s\p{P}\p{S}]/gu, '');
  const links = /(?:https?|ftp)\s*[:：]|www\s*\.|[\w-]+\s*\.\s*(?:com|net|org|kr|io|co|me|link|xyz|shop|info|ai|dev|app)\b|[\w.+-]+\s*@\s*[\w.-]+/iu;
  const personal = /(?:\d[\s.()-]*){8,}|(?:이름|성명|실명|주소|계좌번호|주민등록번호|전화번호|휴대전화|연락처)\s*[:：]\s*\S|(?:[가-힣]{2,}\s*(?:초등학교|중학교|고등학교))\s*(?:\d\s*학년|[가-힣]{2,4}\s*(?:학생|군|양))/u;
  const abusive = /씨발|시발놈|시발년|ㅅㅂ|ᄉᄇ|병신|ㅂㅅ|ᄇᄉ|개새끼|좆|존나|지랄|꺼져|죽어버려|느금마|fuck|bitch|asshole/i;
  const advertising = /무료체험신청|수익보장|광고문의|투자추천|텔레그램문의|카톡문의|오픈채팅문의|대출상담|카지노|토토사이트/u;
  if (compact.length < 2 || links.test(normalized) || personal.test(normalized) ||
      abusive.test(compact) || advertising.test(compact) || /(.)\1{8,}/u.test(normalized)) return '';
  return body;
}

async function jsonBody(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json') || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const origins = (env.BOARD_ORIGINS || 'https://ujcc2017.com,https://www.ujcc2017.com').split(',');
    const allowedOrigin = origins.includes(origin);
    const headers = {
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff',
      ...(allowedOrigin ? { 'Access-Control-Allow-Origin': origin } : {})
    };
    const send = (data, status = 200) => Response.json(data, { status, headers });
    if (origin && !allowedOrigin) return send({ message: '허용되지 않은 요청입니다.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, {
      status: 204,
      headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' }
    });
    if (!env.DB || !env.BOARD_SECRET) return send({ message: '게시판 서비스를 준비 중입니다.' }, 503);
    try {
      if (url.pathname === '/api/board-admin') {
        const token = request.headers.get('Authorization');
        if (!env.ADMIN_TOKEN || !token || token.length > 512 ||
            await signature(env.BOARD_SECRET, token) !== await signature(env.BOARD_SECRET, `Bearer ${env.ADMIN_TOKEN}`)) return send({ message: '관리자 인증이 필요합니다.' }, 401);
        if (!(await allowed(request, env, 'admin'))) return send({ message: '잠시 후 다시 시도해 주세요.' }, 429);
        if (request.method === 'GET') {
          const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
          const rows = await env.DB.prepare("SELECT id, category, post, body FROM comments WHERE status = 'approved' AND id < ? ORDER BY id DESC LIMIT 30").bind(before).all();
          return send({ comments: rows.results });
        }
        if (request.method === 'POST') {
          const data = await jsonBody(request);
          if (!Number.isSafeInteger(data?.id) || data.id < 1) return send({ message: '댓글 번호를 확인해 주세요.' }, 400);
          if (data.action !== 'delete') return send({ message: '지원되지 않는 작업입니다.' }, 400);
          await env.DB.prepare("DELETE FROM comments WHERE id = ? AND status = 'approved'").bind(data.id).run();
          return send({ ok: true });
        }
        return send({ message: '지원되지 않는 요청입니다.' }, 405);
      }
      const parts = url.pathname.match(/^\/api\/board\/([^/]+)\/([^/]+)$/);
      if (!parts || !categories.includes(parts[1]) || !postIdPattern.test(parts[2])) return send({ message: '게시글을 찾을 수 없습니다.' }, 404);
      const [, category, post] = parts;
      if (request.method === 'GET') {
        const visitor = url.searchParams.get('visitor');
        const offset = Number(url.searchParams.get('offset') || 0);
        if ((visitor && !uuid.test(visitor)) || !Number.isSafeInteger(offset) || offset < 0 || offset > 10000) return send({ message: '조회 범위를 확인해 주세요.' }, 400);
        return send(await readBoard(env, category, post, visitor, offset));
      }
      if (request.method !== 'POST') return send({ message: '지원되지 않는 요청입니다.' }, 405);
      const data = await jsonBody(request);
      if (typeof data?.visitor !== 'string' || !uuid.test(data.visitor) || !['like', 'comment'].includes(data.action)) return send({ message: '요청 내용을 확인해 주세요.' }, 400);
      if (!(await allowed(request, env, data.action))) return send({ message: '등록 요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429);
      if (data.action === 'like') {
        const visitor = await signature(env.BOARD_SECRET, `like:${data.visitor.toLowerCase()}`);
        await env.DB.prepare('INSERT OR IGNORE INTO likes (category, post, visitor) VALUES (?, ?, ?)').bind(category, post, visitor).run();
        return send(await readBoard(env, category, post, data.visitor, 0));
      }
      const body = commentBody(data.body);
      if (!body || data.trap !== '' || !Number.isFinite(data.elapsed) || data.elapsed < 1500) return send({ message: '댓글을 등록할 수 없습니다. 광고성 링크, 욕설, 개인정보, 반복 문자를 확인해 주세요.' }, 400);
      await env.DB.prepare("INSERT INTO comments (category, post, body, status) VALUES (?, ?, ?, 'approved')").bind(category, post, body).run();
      return send(await readBoard(env, category, post, data.visitor, 0), 201);
    } catch {
      return send({ message: '게시판에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, 503);
    }
  },
  async scheduled(_event, env) {
    const cutoff = Math.floor(Date.now() / 600000) - 144;
    await env.DB.prepare('DELETE FROM rate_limits WHERE window < ?').bind(cutoff).run();
    await env.DB.prepare("DELETE FROM comments WHERE status = 'pending' AND created_at < unixepoch() - 2592000").run();
  }
};
