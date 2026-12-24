const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { toFrontendUser, USER_SELECT_SQL } = require('../utils/helpers');
const { getJwtSecret } = require('../config/jwt');
const { ensurePreferencesTable } = require('../utils/notificationPreferenceService');

const issueUserJwt = (user) =>
  jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

const getCoopPublicBase = () => {
  let base = (process.env.COOP_PUBLIC_URL || process.env.FRONTEND_URL || 'http://localhost:5173/coop').replace(/\/+$/, '');
  if (!base.endsWith('/coop')) base += '/coop';
  return base;
};

// ---------------------------------------------------------------
// LINE Login OAuth2 (เฉพาะบัญชีที่ผูก line_user_id ไว้แล้วเท่านั้น)
// ---------------------------------------------------------------
const pendingLineStates = new Map(); // state -> { expiresAt, next }
const pendingLineTickets = new Map(); // ticket -> { userId, expiresAt, next }

const purgeExpired = (map) => {
  const now = Date.now();
  for (const [k, v] of map) {
    if (!v || v.expiresAt <= now) map.delete(k);
  }
};

const getLineLoginConfig = () => ({
  channelId: String(process.env.LINE_LOGIN_CHANNEL_ID || '').trim(),
  channelSecret: String(process.env.LINE_LOGIN_CHANNEL_SECRET || '').trim(),
  callbackUrl: String(process.env.LINE_LOGIN_CALLBACK_URL || '').trim(),
});

// ---------------------------------------------------------------
// SSO จากระบบฐานข้อมูลนักศึกษา (profile)
// ผู้ใช้ล็อกอินที่ระบบ profile แล้วได้ตั๋วอายุสั้นมาแลกเป็น token ของระบบนี้
// ตั๋วใช้ได้ครั้งเดียว กัน replay ด้วยการจำ jti ที่ใช้ไปแล้วจนกว่าจะหมดอายุ
// ---------------------------------------------------------------
const SSO_TICKET_PURPOSE = 'coop-sso';
const usedTicketIds = new Map(); // jti -> เวลาหมดอายุ (ms)

const rememberTicketId = (jti, expSeconds) => {
  const now = Date.now();
  for (const [id, expiresAt] of usedTicketIds) {
    if (expiresAt <= now) usedTicketIds.delete(id);
  }
  usedTicketIds.set(jti, expSeconds ? expSeconds * 1000 : now + 120000);
};

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'กรุณากรอก username และ password' });
    }

    const [rows] = await pool.query(
      `${USER_SELECT_SQL} WHERE u.username = ? OR u.email = ? GROUP BY u.id`,
      [email, email]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ success: false, message: 'ไม่พบผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'บัญชีถูกระงับการใช้งาน' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'ไม่พบผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง' });
    }

    const token = issueUserJwt(user);

    res.json({ success: true, message: 'เข้าสู่ระบบสำเร็จ', token, user: toFrontendUser(user) });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = ? GROUP BY u.id`, [req.user.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้' });
    res.json({ success: true, user: toFrontendUser(rows[0]) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/auth/sso — แลกตั๋วจากระบบ profile เป็น token ของระบบศูนย์ฝึก
router.post('/sso', async (req, res) => {
  try {
    const secret = process.env.SSO_SHARED_SECRET;
    if (!secret) {
      return res.status(503).json({ success: false, message: 'ยังไม่ได้ตั้งค่า SSO_SHARED_SECRET' });
    }

    const { ticket } = req.body;
    if (!ticket) {
      return res.status(400).json({ success: false, message: 'ไม่พบตั๋วเข้าใช้งาน' });
    }

    let payload;
    try {
      payload = jwt.verify(ticket, secret);
    } catch (err) {
      return res.status(401).json({ success: false, message: 'ตั๋วไม่ถูกต้องหรือหมดอายุแล้ว' });
    }

    if (payload.purpose !== SSO_TICKET_PURPOSE) {
      return res.status(401).json({ success: false, message: 'ตั๋วนี้ไม่ได้ออกมาเพื่อเข้าระบบศูนย์ฝึก' });
    }
    if (!payload.jti || usedTicketIds.has(payload.jti)) {
      return res.status(401).json({ success: false, message: 'ตั๋วนี้ถูกใช้ไปแล้ว กรุณาเลือกเมนูใหม่อีกครั้ง' });
    }

    // อ่านผู้ใช้จากฐานข้อมูลร่วม ไม่เชื่อ role ที่ติดมากับตั๋ว
    const [rows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = ? GROUP BY u.id`, [payload.userId]);
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้งานในระบบศูนย์ฝึก' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'บัญชีถูกระงับการใช้งาน' });
    }

    rememberTicketId(payload.jti, payload.exp);

    const token = issueUserJwt(user);

    res.json({ success: true, message: 'เข้าสู่ระบบศูนย์ฝึกสำเร็จ', token, user: toFrontendUser(user) });
  } catch (error) {
    console.error('SSO error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/auth/line — เริ่มต้น LINE Login OAuth2 (สร้าง state ป้องกัน CSRF แล้ว redirect)
router.get('/line', (req, res) => {
  const frontendBase = getCoopPublicBase();
  const { channelId, channelSecret, callbackUrl } = getLineLoginConfig();

  if (!channelId || !channelSecret || !callbackUrl) {
    return res.redirect(`${frontendBase}/login?error=line_not_configured`);
  }

  purgeExpired(pendingLineStates);
  const state = crypto.randomBytes(24).toString('hex');
  const nextPath = typeof req.query.next === 'string' && req.query.next.startsWith('/') ? req.query.next : '';
  pendingLineStates.set(state, { expiresAt: Date.now() + 10 * 60 * 1000, next: nextPath });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: channelId,
    redirect_uri: callbackUrl,
    state,
    scope: 'profile openid',
  });

  return res.redirect(`https://access.line.me/oauth2/v2.1/authorize?${params.toString()}`);
});

// GET /api/auth/line/callback — รับ code & state จาก LINE, ตรวจสอบบัญชีที่ผูกไว้, ออก ticket ชั่วคราว
router.get('/line/callback', async (req, res) => {
  const frontendBase = getCoopPublicBase();

  try {
    if (req.query.error) {
      return res.redirect(`${frontendBase}/login?error=line_auth_cancelled`);
    }

    const code = String(req.query.code || '').trim();
    const state = String(req.query.state || '').trim();

    purgeExpired(pendingLineStates);
    const stateEntry = state ? pendingLineStates.get(state) : null;
    if (state) pendingLineStates.delete(state);

    if (!code || !stateEntry || stateEntry.expiresAt <= Date.now()) {
      return res.redirect(`${frontendBase}/login?error=line_invalid_state`);
    }

    const { channelId, channelSecret, callbackUrl } = getLineLoginConfig();
    if (!channelId || !channelSecret || !callbackUrl) {
      return res.redirect(`${frontendBase}/login?error=line_not_configured`);
    }

    // แลก authorization code เป็น token ฝั่ง backend (ไม่ log secret หรือ token)
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let tokenData;
    try {
      const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: callbackUrl,
          client_id: channelId,
          client_secret: channelSecret,
        }).toString(),
        signal: controller.signal,
      });
      if (!tokenRes.ok) {
        return res.redirect(`${frontendBase}/login?error=line_auth_failed`);
      }
      tokenData = await tokenRes.json();
    } finally {
      clearTimeout(timeout);
    }

    // ดึง LINE userId ผ่าน verify id_token หรือ profile API
    let lineUserId = null;
    if (tokenData?.id_token) {
      const verifyRes = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          id_token: tokenData.id_token,
          client_id: channelId,
        }).toString(),
      });
      if (verifyRes.ok) {
        const verified = await verifyRes.json();
        lineUserId = verified?.sub || null;
      }
    }

    if (!lineUserId && tokenData?.access_token) {
      const profileRes = await fetch('https://api.line.me/v2/profile', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (profileRes.ok) {
        const profile = await profileRes.json();
        lineUserId = profile?.userId || null;
      }
    }

    if (!lineUserId) {
      return res.redirect(`${frontendBase}/login?error=line_auth_failed`);
    }

    // อนุญาตเฉพาะบัญชีที่ผูก line_user_id ไว้แล้วเท่านั้น (ห้าม auto-register)
    await ensurePreferencesTable();
    const [prefRows] = await pool.query(
      'SELECT user_id FROM user_notification_preferences WHERE line_user_id = ? LIMIT 1',
      [lineUserId]
    );
    const linkedUserId = prefRows[0]?.user_id;
    if (!linkedUserId) {
      return res.redirect(`${frontendBase}/login?error=line_not_linked`);
    }

    const [userRows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = ? GROUP BY u.id`, [linkedUserId]);
    const user = userRows[0];
    if (!user) {
      return res.redirect(`${frontendBase}/login?error=line_not_linked`);
    }
    if (!user.isActive) {
      return res.redirect(`${frontendBase}/login?error=line_account_inactive`);
    }

    purgeExpired(pendingLineTickets);
    const ticket = crypto.randomBytes(24).toString('hex');
    pendingLineTickets.set(ticket, {
      userId: user.id,
      expiresAt: Date.now() + 60 * 1000,
      next: stateEntry.next || '',
    });

    return res.redirect(`${frontendBase}/sso-landing?line_ticket=${encodeURIComponent(ticket)}`);
  } catch (error) {
    console.error('LINE Login callback error:', error.message);
    return res.redirect(`${frontendBase}/login?error=line_auth_failed`);
  }
});

// POST /api/auth/line/exchange — แลก line_ticket อายุสั้นเป็น session JWT
router.post('/line/exchange', async (req, res) => {
  try {
    const ticket = String(req.body?.ticket || '').trim();
    purgeExpired(pendingLineTickets);
    const entry = ticket ? pendingLineTickets.get(ticket) : null;
    if (ticket) pendingLineTickets.delete(ticket);

    if (!entry || entry.expiresAt <= Date.now()) {
      return res.status(401).json({ success: false, message: 'รหัสยืนยัน LINE หมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' });
    }

    const [rows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = ? GROUP BY u.id`, [entry.userId]);
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้งานในระบบ' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'บัญชีถูกระงับการใช้งาน' });
    }

    const token = issueUserJwt(user);
    return res.json({
      success: true,
      message: 'เข้าสู่ระบบด้วย LINE สำเร็จ',
      token,
      user: toFrontendUser(user),
      next: entry.next || '',
    });
  } catch (error) {
    console.error('LINE exchange error:', error.message);
    return res.status(500).json({ success: false, message: 'ไม่สามารถเข้าสู่ระบบด้วย LINE ได้' });
  }
});

module.exports = router;
