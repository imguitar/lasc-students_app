const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { ANNOUNCEMENTS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { requireNumericId } = require('../utils/helpers');

router.param('id', requireNumericId);

// GET /api/public/announcements (no auth — for HomePage)
router.get('/public/announcements', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM ${ANNOUNCEMENTS} a WHERE is_active ORDER BY is_pinned DESC, created_at DESC LIMIT 20`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/public/announcements/:id (no auth — single announcement detail)
router.get('/public/announcements/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${ANNOUNCEMENTS} a WHERE id = $1 AND is_active`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/announcements (admin — all announcements)
router.get('/announcements', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${ANNOUNCEMENTS} a ORDER BY is_pinned DESC, created_at DESC`);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/announcements (admin — create)
router.post('/announcements', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { title, content, category, coverImage, is_pinned, is_active, link_url } = req.body;
    if (!title || !content) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุหัวข้อและเนื้อหา' });
    }
    const author = req.user?.name || req.user?.username || 'Admin';
    const [[result]] = await pool.query(
      `INSERT INTO coop.announcements (title, content, category, cover_image, link_url, is_pinned, is_active, author) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [title, content, category || 'ทั่วไป', coverImage || null, (link_url && String(link_url).trim()) || null, is_pinned ? 1 : 0, is_active !== undefined ? (is_active ? 1 : 0) : 1, author]
    );
    const [created] = await pool.query(`SELECT * FROM ${ANNOUNCEMENTS} a WHERE id = $1`, [result.id]);
    res.status(201).json({ success: true, message: 'สร้างข่าวประชาสัมพันธ์สำเร็จ', data: created[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/announcements/:id (admin — update)
router.put('/announcements/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { title, content, category, coverImage, is_pinned, is_active, link_url } = req.body;
    await pool.query(
      `UPDATE coop.announcements SET updated_at = now(), title = $1, content = $2, category = $3, cover_image = $4, link_url = $5, is_pinned = $6, is_active = $7 WHERE id = $8`,
      [title, content, category || 'ทั่วไป', coverImage || null, link_url !== undefined ? ((link_url && String(link_url).trim()) || null) : null, is_pinned ? 1 : 0, is_active !== undefined ? (is_active ? 1 : 0) : 1, req.params.id]
    );
    const [updated] = await pool.query(`SELECT * FROM ${ANNOUNCEMENTS} a WHERE id = $1`, [req.params.id]);
    if (!updated[0]) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    res.json({ success: true, message: 'อัปเดตข่าวสำเร็จ', data: updated[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/announcements/:id/pin (admin — toggle pin)
router.patch('/announcements/:id/pin', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT is_pinned FROM coop.announcements WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    const newStatus = rows[0].is_pinned ? 0 : 1;
    await pool.query(`UPDATE coop.announcements SET updated_at = now(), is_pinned = $1 WHERE id = $2`, [newStatus, req.params.id]);
    res.json({ success: true, message: newStatus ? 'ปักหมุดข่าวแล้ว' : 'เลิกปักหมุดแล้ว', is_pinned: newStatus });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/announcements/:id (admin — delete)
router.delete('/announcements/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [, result] = await pool.query(`DELETE FROM coop.announcements WHERE id = $1`, [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    res.json({ success: true, message: 'ลบข่าวสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/announcements/:id/toggle (admin — toggle active)
router.patch('/announcements/:id/toggle', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT is_active FROM coop.announcements WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข่าว' });
    const newStatus = rows[0].is_active ? 0 : 1;
    await pool.query(`UPDATE coop.announcements SET updated_at = now(), is_active = $1 WHERE id = $2`, [newStatus, req.params.id]);
    res.json({ success: true, message: newStatus ? 'เปิดแสดงข่าวแล้ว' : 'ซ่อนข่าวแล้ว', is_active: newStatus });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
