// 작업B-008: 문학 나침반·한입 독서·과학·작가 노트 콘텐츠 JSON 4개를 public/ 밖(data/content/)으로 옮기고 로그인·권한 API 로만 제공한다.
// 실행: node --test tests/content_api.test.js   (실제 routes/content.js·middleware/auth.js, DB 만 모의)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.ADMIN_EMAILS = 'boss@example.com';
const { startApp, ROOT } = require('./helpers/app');

const NAMES = ['literature_db', 'digest_db', 'science_db', 'artist_notes_db'];
const PERM = { literature_db: 'perm_literature_compass', digest_db: 'perm_digest_reading', science_db: 'perm_science_reading', artist_notes_db: null };
const SCREEN = { literature_db: 'literature_compass', digest_db: 'digest_reading', science_db: 'science_reading', artist_notes_db: 'artist_notes' };

function createDb() {
  const db = { rows: new Map() };
  db.pool = {
    query: async (sql, params = []) => {
      const r = db.rows.get(params[0]);
      return { rows: r ? [r] : [] };
    },
  };
  db.trackUsage = () => {};
  return db;
}
const okRow = extra => Object.assign({ role: 'user', is_approved: true, is_blocked: false, perm_literature_compass: true, perm_digest_reading: true, perm_science_reading: true }, extra);
const get = async (app, name, user) => {
  const headers = {};
  if (user !== null) headers.Authorization = 'Bearer ' + jwt.sign({ id: user, email: 'u' + user + '@example.com' }, process.env.JWT_SECRET || 'mydict-jwt-secret');
  const r = await fetch(app.base + '/api/content/' + name, { headers });
  const text = await r.text();
  return { status: r.status, text, cache: r.headers.get('cache-control'), type: r.headers.get('content-type') };
};

test('B-008 (a) 4개 파일은 public/ 에 없고 data/content/ 에 있으며 JSON 으로 읽힌다', () => {
  for (const n of NAMES) {
    assert.equal(fs.existsSync(path.join(ROOT, 'public', n + '.json')), false, n + ' 은 public/ 에 없음');
    const f = path.join(ROOT, 'data', 'content', n + '.json');
    assert.ok(fs.existsSync(f), n + ' 은 data/content/ 에 있음');
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(f, 'utf8')));
  }
});

test('B-008 (b) 옛 주소(/literature_db.json 등)는 정적 서빙(public/)에서 404 이다', async t => {
  const app = express();
  app.use(express.static(path.join(ROOT, 'public')));
  const server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  t.after(() => new Promise(res => server.close(res)));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const n of NAMES) assert.equal((await fetch(`${base}/${n}.json`)).status, 404, n);
  assert.equal((await fetch(`${base}/data/content/${NAMES[0]}.json`)).status, 404, 'data/ 는 정적 폴더 밖');
});

test('B-008 (c) 토큰이 없으면 4개 라우트 모두 401', async t => {
  const db = createDb();
  const app = await startApp(['routes/content.js'], { db });
  t.after(() => app.close());
  for (const n of NAMES) assert.equal((await get(app, n, null)).status, 401, n);
});

test('B-008 (d) 권한: perm 명시적 false 만 403, 그 밖에는 200 이고 본문은 파일 원문 그대로, Cache-Control private no-store; 작가 노트는 로그인만; 차단·미승인은 403', async t => {
  const db = createDb();
  const app = await startApp(['routes/content.js'], { db });
  t.after(() => app.close());
  db.rows.set(1, okRow());                                                                          // 모든 권한 true
  db.rows.set(2, okRow({ perm_literature_compass: false, perm_digest_reading: false, perm_science_reading: false }));
  db.rows.set(3, okRow({ perm_literature_compass: null, perm_digest_reading: null, perm_science_reading: null }));   // 값 없음 → 화면 규칙과 같이 허용
  db.rows.set(4, okRow({ is_blocked: true }));
  db.rows.set(5, okRow({ is_approved: false }));
  for (const n of NAMES) {
    const file = fs.readFileSync(path.join(ROOT, 'data', 'content', n + '.json'), 'utf8');
    const ok = await get(app, n, 1);
    assert.equal(ok.status, 200, n);
    assert.equal(ok.text, file, n + ' 본문은 파일 원문 그대로');
    assert.match(ok.type, /application\/json/);
    assert.equal(ok.cache, 'private, no-store');
    const denied = await get(app, n, 2);
    if (PERM[n]) { assert.equal(denied.status, 403, n + ' perm false'); assert.deepEqual(JSON.parse(denied.text), { ok: false, error: '이용 권한이 없습니다.' }); }
    else assert.equal(denied.status, 200, n + ' 권한 열 없음: 로그인만');
    assert.equal((await get(app, n, 3)).status, 200, n + ' perm 값 없음은 허용');
    assert.equal((await get(app, n, 4)).status, 403, n + ' 차단');
    assert.equal((await get(app, n, 5)).status, 403, n + ' 미승인');
  }
});

test('B-008 (d2) 콘텐츠 파일을 읽지 못하면 500 {ok:false,error}', async t => {
  const db = createDb();
  const CF = require(path.join(ROOT, 'lib', 'content_files.js'));
  const orig = CF.FILES.science_db;
  const app = await startApp(['routes/content.js'], { db });
  const CF2 = require(path.join(ROOT, 'lib', 'content_files.js'));   // startApp 이 캐시를 비웠으므로 새 모듈
  db.rows.set(1, okRow());
  CF2.FILES.science_db = path.join(ROOT, 'data', 'content', '없는파일.json');
  const origErr = console.error; console.error = () => {};
  t.after(() => { console.error = origErr; CF2.FILES.science_db = orig; return app.close(); });
  const r = await get(app, 'science_db', 1);
  assert.equal(r.status, 500);
  assert.deepEqual(JSON.parse(r.text), { ok: false, error: '콘텐츠를 불러오지 못했습니다.' });
});

test('B-008 (e) 화면 4곳에 옛 파일명 fetch 가 없고 /api/content/ 로 받는다. 스크립트 기본 경로도 data/content/', () => {
  for (const n of NAMES) {
    const html = fs.readFileSync(path.join(ROOT, 'public', SCREEN[n] + '.html'), 'utf8');
    assert.equal(new RegExp(`fetch\\(\\s*['"\`][^'"\`]*${n}\\.json`).test(html), false, SCREEN[n] + ' 에 옛 fetch 가 남아 있음');
    assert.ok(html.includes(`fetch('/api/content/${n}'`), SCREEN[n] + ' 이 /api/content/ 를 부름');
    assert.ok(/res\.status === 401[\s\S]{0,80}로그인이 필요합니다/.test(html) && /res\.status === 403[\s\S]{0,80}이용 권한이 없습니다/.test(html), SCREEN[n] + ' 상태 코드별 문구');
  }
  for (const f of ['generate_literature_content', 'validate_digest', 'validate_science', 'validate_artist_notes']) {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', f + '.js'), 'utf8');
    assert.ok(src.includes("'data', 'content'"), f);
    assert.equal(/'public',\s*'(literature|digest|science|artist_notes)_db\.json'/.test(src), false, f + ' 에 옛 public 경로');
  }
});
