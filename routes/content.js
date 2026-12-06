// 작업B-008: 문학 나침반·한입 독서·과학·작가 노트 콘텐츠 JSON(data/content/)을 로그인·권한 뒤에서 내보낸다(이전에는 public/ 아래라 URL 로 누구나 열렸다).
// - 로그인·승인은 requireAuth 가 매번 확인한다. perm_* 열은 화면 규칙과 같이 "명시적 false 일 때만" 403(checkPermission). 작가 노트는 권한 열이 없어 requireAuth 만.
// - 응답은 파일 원문 그대로(application/json), Cache-Control: private, no-store. 라우트는 일부러 줄마다 하나씩 쓴다(도면 생성기가 router.get 줄로 찾는다).
'use strict';
const express = require('express');
const { requireAuth, checkPermission } = require('../middleware/auth');
const { readContent } = require('../lib/content_files');

const router = express.Router();

const DENIED = { ok: false, error: '이용 권한이 없습니다.' };
const CONTENT_ERROR = { ok: false, error: '콘텐츠를 불러오지 못했습니다.' };

const needPerm = perm => async (req, res, next) => {
  const allowed = await checkPermission(req.user.id, perm);
  if (!allowed) return res.status(403).json(DENIED);
  next();
};

function send(name) {
  return (req, res) => {
    let raw;
    try { raw = readContent(name); } catch (e) { console.error('content error:', name, e && e.message); return res.status(500).json(CONTENT_ERROR); }
    res.setHeader('Cache-Control', 'private, no-store');
    res.type('application/json').send(raw);
  };
}

router.get('/api/content/literature_db', requireAuth, needPerm('perm_literature_compass'), send('literature_db'));
router.get('/api/content/digest_db', requireAuth, needPerm('perm_digest_reading'), send('digest_db'));
router.get('/api/content/science_db', requireAuth, needPerm('perm_science_reading'), send('science_db'));
router.get('/api/content/artist_notes_db', requireAuth, send('artist_notes_db'));

module.exports = router;
