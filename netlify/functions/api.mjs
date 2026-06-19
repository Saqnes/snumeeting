import { getStore } from '@netlify/blobs';

/**
 * Netlify Functions 용 API (서버리스).
 *
 * Netlify는 디스크 저장이 유지되지 않으므로 데이터를 Netlify Blobs에 저장합니다.
 * (Netlify에 내장 · 무료 · 추가 설정 불필요)
 *
 * 사람마다 별도의 키(person_이름)로 저장해서 동시에 저장해도 서로 안 덮어씁니다.
 *
 * 로컬 개발은 기존 server.js(파일 저장)를 그대로 쓰면 됩니다.
 */

export const config = { path: '/api/*' };

const MAX_NAME_LEN = 40;
const MAX_SLOTS = 5000;
const PREFIX = 'person_';

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });

// 이름 -> 안전한 키 (한글/특수문자 대비 base64url)
const keyFor = (name) => PREFIX + Buffer.from(name, 'utf8').toString('base64url');

async function readAll(store) {
  const { blobs } = await store.list({ prefix: PREFIX });
  const people = {};
  await Promise.all(
    blobs.map(async (b) => {
      const rec = await store.get(b.key, { type: 'json' });
      if (rec && typeof rec.name === 'string' && Array.isArray(rec.slots)) {
        people[rec.name] = rec.slots;
      }
    })
  );
  return { people, total: Object.keys(people).length };
}

// 실제 요청 처리 (store를 주입받아 테스트 가능)
export async function handle(req, store) {
  const { pathname, searchParams } = new URL(req.url);

  // GET /api/data
  if (req.method === 'GET' && pathname.endsWith('/data')) {
    return json(await readAll(store));
  }

  // POST /api/availability   { name, slots: string[] }
  if (req.method === 'POST' && pathname.endsWith('/availability')) {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: '잘못된 요청입니다.' }, 400);
    }
    let name = typeof body.name === 'string' ? body.name.trim() : '';
    const slots = Array.isArray(body.slots) ? body.slots : null;
    if (!name) return json({ error: '이름을 입력해 주세요.' }, 400);
    if (name.length > MAX_NAME_LEN) name = name.slice(0, MAX_NAME_LEN);
    if (!slots) return json({ error: '시간 정보가 없습니다.' }, 400);
    if (slots.length > MAX_SLOTS)
      return json({ error: '선택한 시간이 너무 많습니다.' }, 400);

    const clean = [
      ...new Set(slots.filter((s) => typeof s === 'string' && s.length <= 40)),
    ];
    await store.setJSON(keyFor(name), {
      name,
      slots: clean,
      updatedAt: Date.now(),
    });
    return json({ ok: true, ...(await readAll(store)) });
  }

  // DELETE /api/availability?name=...
  if (req.method === 'DELETE' && pathname.endsWith('/availability')) {
    const name = (searchParams.get('name') || '').trim();
    if (name) await store.delete(keyFor(name));
    return json({ ok: true, ...(await readAll(store)) });
  }

  return json({ error: 'Not Found' }, 404);
}

export default (req) => handle(req, getStore('meeting'));
