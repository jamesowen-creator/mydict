// 작업B-008: 읽기 전용 콘텐츠 JSON 4개(문학 나침반·한입 독서·과학·작가 노트)를 정적 폴더(public/) 밖에서 읽는다.
// 경로는 아래 고정 표로만 만들고 요청 값으로 조립하지 않는다. 한 번 읽어 검증(JSON.parse)한 원문을 모듈에 보관한다(파일은 바이트 그대로 내보낸다).
// 실패하면 보관하지 않고 던진다(다음 요청에서 다시 시도). lib/speakloop_content.js 와 같은 방식.
'use strict';
const fs = require('fs');
const path = require('path');

const CONTENT_DIR = path.join(__dirname, '..', 'data', 'content');
const FILES = {
  literature_db: path.join(CONTENT_DIR, 'literature_db.json'),
  digest_db: path.join(CONTENT_DIR, 'digest_db.json'),
  science_db: path.join(CONTENT_DIR, 'science_db.json'),
  artist_notes_db: path.join(CONTENT_DIR, 'artist_notes_db.json'),
};

const cache = new Map();   // 이름 → 파일 원문(문자열)
function readContent(name) {
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) throw new Error('알 수 없는 콘텐츠: ' + name);
  if (cache.has(name)) return cache.get(name);
  const raw = fs.readFileSync(FILES[name], 'utf8');
  JSON.parse(raw);   // 깨진 파일이면 여기서 던진다
  cache.set(name, raw);
  return raw;
}

module.exports = { CONTENT_DIR, FILES, readContent };
