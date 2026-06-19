/**
 * Cloudflare Pages Functions 용 API.
 *
 * /api/* 요청을 모두 처리합니다. 데이터는 Cloudflare KV에 저장합니다.
 * KV 네임스페이스를 변수명 `MEETING` 으로 바인딩하세요.
 *
 * 사람마다 별도의 키(person_이름)로 저장 → 동시에 저장해도 안 덮어씁니다.
 * 로컬/일반 호스팅은 기존 server.js(파일 저장)를 그대로 쓰면 됩니다.
 */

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

// 이름 -> 안전한 키 (한글/특수문자 대비, Workers에는 Buffer가 없어 직접 base64url)
function keyFor(name) {
  const bytes = new TextEncoder().encode(name);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return (
    PREFIX +
    btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  );
}

async function readAll(kv) {
  const { keys } = await kv.list({ prefix: PREFIX });
  const people = {};
  await Promise.all(
    keys.map(async (k) => {
      const rec = await kv.get(k.name, { type: 'json' });
      if (rec && typeof rec.name === 'string' && Array.isArray(rec.slots)) {
        people[rec.name] = rec.slots;
      }
    })
  );
  return { people, total: Object.keys(people).length };
}

// 실제 요청 처리 (kv를 주입받아 테스트 가능)
export async function handle(request, kv) {
  if (!kv) {
    return json(
      {
        error:
          'KV 바인딩(MEETING)이 설정되지 않았습니다. Cloudflare Pages 설정 → Functions → KV 바인딩에서 연결하세요.',
      },
      500
    );
  }
  const { pathname, searchParams } = new URL(request.url);
  const method = request.method;

  // GET /api/data
  if (method === 'GET' && pathname.endsWith('/data')) {
    return json(await readAll(kv));
  }

  // POST /api/availability   { name, slots: string[] }
  if (method === 'POST' && pathname.endsWith('/availability')) {
    let body;
    try {
      body = await request.json();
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
    await kv.put(
      keyFor(name),
      JSON.stringify({ name, slots: clean, updatedAt: Date.now() })
    );
    return json({ ok: true, ...(await readAll(kv)) });
  }

  // DELETE /api/availability?name=...
  if (method === 'DELETE' && pathname.endsWith('/availability')) {
    const name = (searchParams.get('name') || '').trim();
    if (name) await kv.delete(keyFor(name));
    return json({ ok: true, ...(await readAll(kv)) });
  }

  return json({ error: 'Not Found' }, 404);
}

// Cloudflare Pages Functions 진입점
export async function onRequest(context) {
  return handle(context.request, context.env.MEETING);
}
