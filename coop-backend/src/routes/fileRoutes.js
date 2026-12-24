const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const express = require('express');
const { authenticate } = require('../middlewares/auth');
const {
  getObject,
  isSeaweedConfigured,
  mimeFromFilename,
  setDownloadHeaders,
  validateSafeObjectKey,
} = require('../utils/seaweedStorage');

const router = express.Router();
const uploadsDir = path.resolve(__dirname, '..', '..', 'uploads');
const PRIVATE_LEGACY_FOLDERS = new Set(['acceptance', 'supervision', 'relocations', 'payments']);

const isPrivateKey = (key) => key.startsWith('private/');
const isPrivateLegacy = (rel) => PRIVATE_LEGACY_FOLDERS.has(rel.split('/')[0]);

const streamLocalFile = (req, res, { relPath, filename, disposition, isPrivate }) => {
  const fullPath = path.resolve(uploadsDir, relPath);
  if (!fullPath.startsWith(uploadsDir + path.sep)) {
    return res.status(400).json({ success: false, message: 'เส้นทางไฟล์ไม่ถูกต้อง' });
  }
  let stat;
  try {
    stat = fs.statSync(fullPath);
    if (!stat.isFile()) return res.status(404).json({ success: false, message: 'ไม่พบไฟล์ที่ต้องการ' });
  } catch {
    return res.status(404).json({ success: false, message: 'ไม่พบไฟล์ที่ต้องการ' });
  }

  const mimeType = mimeFromFilename(filename || fullPath);
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [startRaw, endRaw] = range.replace('bytes=', '').split('-');
    const start = startRaw ? Number(startRaw) : 0;
    const end = endRaw ? Math.min(Number(endRaw), stat.size - 1) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
      res.setHeader('Content-Range', `bytes */${stat.size}`);
      return res.status(416).end();
    }
    res.status(206);
    setDownloadHeaders(res, {
      filename: filename || path.basename(fullPath),
      mimeType,
      disposition,
      fileSize: end - start + 1,
      isPrivate,
      contentRange: `bytes ${start}-${end}/${stat.size}`,
    });
    return fs.createReadStream(fullPath, { start, end }).pipe(res);
  }

  setDownloadHeaders(res, {
    filename: filename || path.basename(fullPath),
    mimeType,
    disposition,
    fileSize: stat.size,
    isPrivate,
  });
  return fs.createReadStream(fullPath).pipe(res);
};

/**
 * GET /api/files/download?key=<seaweed_object_key_or_legacy_uploads_path>&name=<original_filename>&disposition=inline|attachment
 * - Default disposition: `attachment` (forces download on iOS Safari & Android Chrome)
 * - `inline`: preview PDF/image inside browser
 * - Supports HTTP Range requests for iOS/iPadOS Safari PDF streaming
 * - Enforces session authentication for private objects & legacy private folders
 */
router.get('/download', async (req, res) => {
  const rawKey = typeof req.query.key === 'string' ? req.query.key : '';
  const filename = typeof req.query.name === 'string' && req.query.name.trim() ? req.query.name.trim() : undefined;
  const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';

  const normalizedLegacy = rawKey.trim().replace(/^\/?(?:coop\/api\/|api\/)?uploads\/+/, '');
  const isLegacy = rawKey.trim().startsWith('/uploads/') || rawKey.trim().startsWith('uploads/') || rawKey.trim().includes('/api/uploads/');

  if (isLegacy) {
    const safeRel = validateSafeObjectKey(normalizedLegacy);
    if (!safeRel) return res.status(400).json({ success: false, message: 'เส้นทางไฟล์ไม่ถูกต้อง' });
    const priv = isPrivateLegacy(safeRel);
    if (priv) {
      return authenticate(req, res, () => streamLocalFile(req, res, { relPath: safeRel, filename, disposition, isPrivate: true }));
    }
    return streamLocalFile(req, res, { relPath: safeRel, filename, disposition, isPrivate: false });
  }

  const safeKey = validateSafeObjectKey(rawKey);
  if (!safeKey) return res.status(400).json({ success: false, message: 'รหัสไฟล์ไม่ถูกต้อง' });

  const serveSeaweed = async () => {
    if (!isSeaweedConfigured()) {
      return res.status(503).json({ success: false, message: 'พื้นที่จัดเก็บ SeaweedFS ยังไม่ได้ตั้งค่า' });
    }
    try {
      const upstream = await getObject({ key: safeKey, range: req.headers.range });
      if (upstream.status === 404) return res.status(404).json({ success: false, message: 'ไม่พบไฟล์ในพื้นที่จัดเก็บ' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(502).json({ success: false, message: 'ไม่สามารถดึงไฟล์จากพื้นที่จัดเก็บได้' });
      }
      if (upstream.status === 206) res.status(206);
      setDownloadHeaders(res, {
        filename: filename || path.basename(safeKey),
        mimeType: upstream.headers.get('content-type') || mimeFromFilename(filename || safeKey),
        disposition,
        fileSize: upstream.headers.get('content-length') || undefined,
        contentRange: upstream.headers.get('content-range') || undefined,
        isPrivate: isPrivateKey(safeKey),
      });
      if (upstream.body) {
        Readable.fromWeb(upstream.body).pipe(res);
        return undefined;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      return res.end(buf);
    } catch (error) {
      console.error('[fileRoutes] SeaweedFS read error:', error.message);
      return res.status(502).json({ success: false, message: 'เชื่อมต่อพื้นที่จัดเก็บไฟล์ไม่สำเร็จ' });
    }
  };

  if (isPrivateKey(safeKey)) {
    return authenticate(req, res, serveSeaweed);
  }
  return serveSeaweed();
});

module.exports = router;
