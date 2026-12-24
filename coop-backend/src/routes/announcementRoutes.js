const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorize, sessionAccountId } = require('../middlewares/auth');
const { requireNumericId } = require('../utils/helpers');

/**
 * ข่าวและประกาศ (อ่านเนื้อหาจาก student_app.news_events ซึ่งสร้างและจัดการในระบบฐานข้อมูลนักศึกษาที่เดียว)
 * ส่วนการปักหมุด ลำดับการแสดง และซ่อนจากหน้าแรกของ coop แยกเก็บใน coop.news_display เพื่อไม่กระทบฝั่ง profile
 */
const PROFILE_WEB_URL = (process.env.PROFILE_PUBLIC_URL || 'http://127.0.0.1:3000/student-profile').replace(/\/+$/, '');
const NEWS = `SELECT n.id, n.title, n.summary, n.content, n.category, n.image_url, n.gallery, n.attachments, n.external_url, n.cta_label,
    n.is_pinned AS profile_is_pinned,
    coalesce(d.coop_is_pinned, false) AS is_pinned,
    coalesce(d.coop_is_pinned, false) AS coop_is_pinned,
    coalesce(d.coop_sort_order, 0) AS coop_sort_order,
    coalesce(d.coop_hidden_on_home, false) AS coop_hidden_on_home,
    n.event_date, n.end_date, n.start_time, n.end_time, n.location, coalesce(n.publish_at, n.created_at) AS published_at, n.updated_at,
    coalesce(n.author_name, nullif(concat_ws(' ', u.first_name, u.last_name), '')) AS author
  FROM student_app.visible_news($1, 'coop') n
  LEFT JOIN coop.news_display d ON d.news_id = n.id
  LEFT JOIN student_app.users u ON u.id = n.created_by`;

const NEWS_ORDER = 'ORDER BY coalesce(d.coop_is_pinned, false) DESC, coalesce(d.coop_sort_order, 0) ASC, published_at DESC, n.id DESC';

// ไฟล์ของข่าวเก็บที่ profile-backend ในฐานข้อมูลเป็น path จึงต้องต่อที่อยู่ของ profile ก่อนส่งออก
const absolute = (url) => (url && /^\/(?!\/)/.test(url) ? PROFILE_WEB_URL + url : url);
const downloadUrl = ({ url, name }) => {
  const key = /^\/api\/files\/download\?key=([^&]+)$/.exec(url)?.[1] || (url.startsWith('/uploads/news/') ? encodeURIComponent(url) : null);
  return key ? `${PROFILE_WEB_URL}/api/files/download?key=${key}&name=${encodeURIComponent(name)}` : absolute(url);
};
const present = ({ image_url, ...row }) => ({
  ...row,
  cover_image: absolute(image_url),
  gallery: row.gallery.map((file) => ({ ...file, url: absolute(file.url) })),
  attachments: row.attachments.map((file) => ({ ...file, url: absolute(file.url), download_url: downloadUrl(file) })),
});

router.param('id', requireNumericId);

// GET /api/public/announcements — เรียง coop_is_pinned DESC, coop_sort_order ASC, publish_at DESC
// รองรับ ?home=1 เพื่อซ่อนข่าวที่ตั้งค่า coop_hidden_on_home = true
router.get('/public/announcements', async (req, res) => {
  try {
    const onlyHome = req.query.home === '1' || req.query.home === 'true';
    const whereClause = onlyHome ? 'WHERE NOT coalesce(d.coop_hidden_on_home, false)' : '';
    const [rows] = await pool.query(`${NEWS} ${whereClause} ${NEWS_ORDER} LIMIT 200`, [await sessionAccountId(req)]);
    res.json({ success: true, data: rows.map(({ content, ...row }) => present(row)) });
  } catch (error) {
    console.error('[News]', error.message);
    res.status(500).json({ success: false, message: 'โหลดข่าวไม่สำเร็จ' });
  }
});

// GET /api/public/announcements/:id
router.get('/public/announcements/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(`${NEWS} WHERE n.id = $2`, [await sessionAccountId(req), req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    res.json({ success: true, data: present(rows[0]) });
  } catch (error) {
    console.error('[News]', error.message);
    res.status(500).json({ success: false, message: 'โหลดข่าวไม่สำเร็จ' });
  }
});

// PATCH /api/announcements/coop-order (Admin only) — บันทึกลำดับการแสดงผลในหน้า coop แบบ transaction
router.patch('/announcements/coop-order', authenticate, authorize('admin'), async (req, res) => {
  const rawIds = Array.isArray(req.body?.ids)
    ? req.body.ids
    : (Array.isArray(req.body?.items) ? req.body.items.map((x) => x?.id) : null);

  if (!rawIds || rawIds.length === 0) {
    return res.status(400).json({ success: false, message: 'กรุณาส่งรายการรหัสข่าวที่ต้องการจัดลำดับ' });
  }

  const ids = rawIds.map((v) => Number(v));
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    return res.status(400).json({ success: false, message: 'รหัสข่าวไม่ถูกต้อง' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < ids.length; i += 1) {
      await conn.query(
        `INSERT INTO coop.news_display (news_id, coop_sort_order, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (news_id) DO UPDATE
           SET coop_sort_order = EXCLUDED.coop_sort_order,
               updated_at = now()`,
        [ids[i], i + 1]
      );
    }
    await conn.commit();
    res.json({ success: true, message: 'บันทึกลำดับข่าวเรียบร้อยแล้ว' });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[News Order]', error.message);
    res.status(500).json({ success: false, message: 'บันทึกลำดับข่าวไม่สำเร็จ' });
  } finally {
    conn.release();
  }
});

// PATCH /api/announcements/:id/coop-display (Admin only) — สลับ coop_is_pinned / coop_hidden_on_home
router.patch('/announcements/:id/coop-display', authenticate, authorize('admin'), async (req, res) => {
  const newsId = Number(req.params.id);
  const hasPinned = req.body?.coop_is_pinned !== undefined;
  const hasHidden = req.body?.coop_hidden_on_home !== undefined;

  if (!hasPinned && !hasHidden) {
    return res.status(400).json({ success: false, message: 'กรุณาระบุ coop_is_pinned หรือ coop_hidden_on_home' });
  }

  try {
    const [exists] = await pool.query(`SELECT id FROM student_app.news_events WHERE id = $1`, [newsId]);
    if (!exists[0]) {
      return res.status(404).json({ success: false, message: 'ไม่พบข่าวนี้' });
    }

    const [current] = await pool.query(`SELECT coop_is_pinned, coop_hidden_on_home, coop_sort_order FROM coop.news_display WHERE news_id = $1`, [newsId]);
    const nextPinned = hasPinned ? Boolean(req.body.coop_is_pinned) : Boolean(current[0]?.coop_is_pinned);
    const nextHidden = hasHidden ? Boolean(req.body.coop_hidden_on_home) : Boolean(current[0]?.coop_hidden_on_home);

    const [saved] = await pool.query(
      `INSERT INTO coop.news_display (news_id, coop_is_pinned, coop_hidden_on_home, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (news_id) DO UPDATE
         SET coop_is_pinned = EXCLUDED.coop_is_pinned,
             coop_hidden_on_home = EXCLUDED.coop_hidden_on_home,
             updated_at = now()
       RETURNING news_id, coop_is_pinned, coop_sort_order, coop_hidden_on_home`,
      [newsId, nextPinned, nextHidden]
    );

    res.json({ success: true, data: saved[0] });
  } catch (error) {
    console.error('[News Display]', error.message);
    res.status(500).json({ success: false, message: 'อัปเดตการแสดงผลข่าวไม่สำเร็จ' });
  }
});

module.exports = router;
