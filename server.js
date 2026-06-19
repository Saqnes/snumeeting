'use strict';

/**
 * 만날 시간 정하기 - 의존성 없는 순수 Node.js 서버
 *
 * - 정적 파일(public/)을 서빙하고
 * - 간단한 JSON API로 각자의 가능한 시간을 저장/조회합니다.
 * - 데이터는 data.json 파일에 저장됩니다 (별도 DB 불필요).
 *
 * 실행:  node server.js   (또는 npm start)
 * 포트:  환경변수 PORT 사용, 없으면 3000
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

// 제한값 (악용/실수 방지)
const MAX_NAME_LEN = 40;
const MAX_SLOTS = 5000;
const MAX_BODY_BYTES = 1024 * 1024; // 1MB

// ---------------------------------------------------------------------------
// 데이터 로드 / 저장
// ---------------------------------------------------------------------------
let data = { people: {} }; // { people: { [name]: { slots: string[], updatedAt: number } } }

function loadData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.people) {
      data = parsed;
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('데이터 파일을 읽지 못했습니다:', err.message);
    }
  }
}

// 동시 쓰기 충돌을 막기 위한 단순 직렬화 큐 + 원자적 쓰기(temp -> rename)
let writeChain = Promise.resolve();
function saveData() {
  writeChain = writeChain.then(
    () =>
      new Promise((resolve) => {
        const tmp = DATA_FILE + '.tmp';
        fs.writeFile(tmp, JSON.stringify(data), (err) => {
          if (err) {
            console.error('저장 실패:', err.message);
            return resolve();
          }
          fs.rename(tmp, DATA_FILE, (err2) => {
            if (err2) console.error('저장(rename) 실패:', err2.message);
            resolve();
          });
        });
      })
  );
  return writeChain;
}

// ---------------------------------------------------------------------------
// 유틸
// ---------------------------------------------------------------------------
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('본문이 너무 큽니다.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res) {
  // URL -> 파일 경로 (디렉터리 탈출 방지)
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

// ---------------------------------------------------------------------------
// API 핸들러
// ---------------------------------------------------------------------------
function publicData() {
  // 프론트가 쓰기 좋은 형태로 변환: { people: { name: slots[] }, total }
  const people = {};
  for (const [name, rec] of Object.entries(data.people)) {
    people[name] = rec.slots;
  }
  return { people, total: Object.keys(people).length };
}

async function handleApi(req, res, url) {
  // GET /api/data
  if (req.method === 'GET' && url === '/api/data') {
    return sendJson(res, 200, publicData());
  }

  // POST /api/availability   body: { name, slots: string[] }
  if (req.method === 'POST' && url === '/api/availability') {
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      return sendJson(res, 400, { error: '잘못된 요청입니다.' });
    }
    let name = typeof body.name === 'string' ? body.name.trim() : '';
    const slots = Array.isArray(body.slots) ? body.slots : null;
    if (!name) return sendJson(res, 400, { error: '이름을 입력해 주세요.' });
    if (name.length > MAX_NAME_LEN) name = name.slice(0, MAX_NAME_LEN);
    if (!slots) return sendJson(res, 400, { error: '시간 정보가 없습니다.' });
    if (slots.length > MAX_SLOTS)
      return sendJson(res, 400, { error: '선택한 시간이 너무 많습니다.' });

    // 슬롯은 문자열만 허용 + 중복 제거
    const clean = [
      ...new Set(
        slots.filter((s) => typeof s === 'string' && s.length <= 40)
      ),
    ];

    data.people[name] = { slots: clean, updatedAt: Date.now() };
    await saveData();
    return sendJson(res, 200, { ok: true, ...publicData() });
  }

  // DELETE /api/availability?name=...   (특정 사람 삭제)
  if (req.method === 'DELETE' && url.startsWith('/api/availability')) {
    const q = new URL(req.url, 'http://x').searchParams;
    const name = (q.get('name') || '').trim();
    if (name && data.people[name]) {
      delete data.people[name];
      await saveData();
    }
    return sendJson(res, 200, { ok: true, ...publicData() });
  }

  return sendJson(res, 404, { error: 'Not Found' });
}

// ---------------------------------------------------------------------------
// 서버
// ---------------------------------------------------------------------------
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) {
    handleApi(req, res, url).catch((err) => {
      console.error(err);
      sendJson(res, 500, { error: '서버 오류' });
    });
    return;
  }
  serveStatic(req, res);
});

loadData();
server.listen(PORT, HOST, () => {
  console.log(`\n  ⏰  만날 시간 정하기 서버 실행 중`);
  console.log(`  ➜  로컬:   http://localhost:${PORT}`);
  console.log(`  ➜  데이터: ${DATA_FILE}\n`);
});
