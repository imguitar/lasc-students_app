const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SEAWEED_FILER_URL = (process.env.SEAWEED_FILER_URL || '').trim().replace(/\/+$/, '');
const SEAWEED_BUCKET_PREFIX = (process.env.SEAWEED_BUCKET_PREFIX || 'coop').trim().replace(/^\/+|\/+$/g, '') || 'coop';
const SEAWEED_TIMEOUT_MS = Number(process.env.SEAWEED_TIMEOUT_MS) || 15000;

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain; charset=utf-8',
};

const isSeaweedConfigured = () => Boolean(SEAWEED_FILER_URL && /^https?:\/\//i.test(SEAWEED_FILER_URL));

const validateSafeObjectKey = (rawKey) => {
  if (typeof rawKey !== 'string') return null;
  const key = rawKey.trim().replace(/^\/+/, '');
  if (!key || key.length > 512) return null;
  if (key.includes('\0') || key.includes('\\') || key.split('/').some((seg) => !seg || seg === '.' || seg === '..')) {
    return null;
  }
  return key;
};

const mimeFromFilename = (filename, fallback = 'application/octet-stream') => {
  const ext = path.extname(String(filename || '')).toLowerCase();
  return MIME_BY_EXT[ext] || fallback;
};

const buildObjectKey = ({ visibility = 'private', folder = 'documents', originalFilename = 'file' }) => {
  const vis = visibility === 'public' ? 'public' : 'private';
  const cleanFolder = String(folder || 'documents').replace(/[^a-z0-9_-]/gi, '') || 'documents';
  const ext = path.extname(String(originalFilename || '')).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12);
  return `${vis}/${cleanFolder}/${crypto.randomUUID()}${ext}`;
};

const filerUrlForKey = (key) => {
  const safe = validateSafeObjectKey(key);
  if (!safe) throw new Error('Invalid storage object key');
  const encodedPath = safe.split('/').map(encodeURIComponent).join('/');
  return `${SEAWEED_FILER_URL}/${encodeURIComponent(SEAWEED_BUCKET_PREFIX)}/${encodedPath}`;
};

/** Upload a buffer into SeaweedFS Filer API. Returns metadata ready to persist in DB. */
const putObject = async ({ key, buffer, contentType, originalFilename }) => {
  if (!isSeaweedConfigured()) {
    throw Object.assign(new Error('SeaweedFS is not configured (SEAWEED_FILER_URL missing)'), { code: 'STORAGE_NOT_CONFIGURED' });
  }
  const safeKey = validateSafeObjectKey(key);
  if (!safeKey) throw Object.assign(new Error('Invalid object key'), { statusCode: 400 });
  const mime = contentType || mimeFromFilename(originalFilename);
  const res = await fetch(filerUrlForKey(safeKey), {
    method: 'PUT',
    signal: AbortSignal.timeout(SEAWEED_TIMEOUT_MS),
    headers: { 'Content-Type': mime, 'Content-Length': String(buffer.length) },
    body: buffer,
  });
  if (!res.ok) {
    throw Object.assign(new Error(`SeaweedFS upload failed (${res.status})`), { statusCode: 502, code: 'STORAGE_UPLOAD_FAILED' });
  }
  return {
    storage_provider: 'seaweed',
    object_key: safeKey,
    original_filename: originalFilename || path.basename(safeKey),
    mime_type: mime,
    file_size: buffer.length,
  };
};

/** Fetch an object (optionally forwarding Range header for iOS/iPadOS Safari PDF streaming). */
const getObject = async ({ key, range }) => {
  if (!isSeaweedConfigured()) {
    throw Object.assign(new Error('SeaweedFS is not configured'), { statusCode: 503, code: 'STORAGE_NOT_CONFIGURED' });
  }
  const headers = {};
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.Range = range;
  return fetch(filerUrlForKey(key), {
    method: 'GET',
    signal: AbortSignal.timeout(SEAWEED_TIMEOUT_MS),
    headers,
  });
};

const deleteObject = async (key) => {
  if (!isSeaweedConfigured()) return false;
  const res = await fetch(filerUrlForKey(key), {
    method: 'DELETE',
    signal: AbortSignal.timeout(SEAWEED_TIMEOUT_MS),
  });
  return res.ok || res.status === 404;
};

/** RFC 5987 Content-Disposition header supporting Thai filenames on iOS Safari & Android Chrome. */
const buildContentDisposition = (filename, disposition = 'attachment') => {
  const mode = disposition === 'inline' ? 'inline' : 'attachment';
  const clean = path.basename(String(filename || 'download').replace(/[\r\n"]/g, '_')).trim() || 'download';
  const ext = path.extname(clean).replace(/[^.a-zA-Z0-9]/g, '');
  const asciiStem = path.basename(clean, path.extname(clean)).replace(/[^\x20-\x7E]/g, '_').replace(/["\\;]/g, '_').trim() || 'file';
  const asciiSafe = `${asciiStem}${ext}`;
  const utf8Encoded = encodeURIComponent(clean).replace(/['()]/g, escape).replace(/\*/g, '%2A');
  return `${mode}; filename="${asciiSafe}"; filename*=UTF-8''${utf8Encoded}`;
};

const setDownloadHeaders = (res, { filename, mimeType, disposition = 'attachment', fileSize, isPrivate = true, contentRange, acceptRanges = true }) => {
  res.setHeader('Content-Type', mimeType || mimeFromFilename(filename));
  res.setHeader('Content-Disposition', buildContentDisposition(filename, disposition));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', isPrivate ? 'private, no-store' : 'public, max-age=3600');
  if (acceptRanges) res.setHeader('Accept-Ranges', 'bytes');
  if (contentRange) res.setHeader('Content-Range', contentRange);
  if (fileSize != null && Number.isFinite(Number(fileSize))) res.setHeader('Content-Length', String(fileSize));
};

/**
 * Store a file in SeaweedFS when `SEAWEED_FILER_URL` is configured, falling back to local `/uploads`
 * with a clear warning log when not yet configured or temporarily unreachable.
 */
const storeObjectWithFallback = async ({
  visibility = 'private',
  folder,
  originalFilename,
  contentType,
  buffer,
  localDir,
  localFilename,
  legacyUrlPrefix,
}) => {
  const key = buildObjectKey({ visibility, folder, originalFilename: originalFilename || localFilename });
  if (isSeaweedConfigured()) {
    try {
      const meta = await putObject({ key, buffer, contentType, originalFilename: originalFilename || localFilename });
      return {
        ...meta,
        url: visibility === 'public'
          ? `/api/files/download?key=${encodeURIComponent(meta.object_key)}&name=${encodeURIComponent(meta.original_filename)}&disposition=inline`
          : `/api/files/download?key=${encodeURIComponent(meta.object_key)}&name=${encodeURIComponent(meta.original_filename)}&disposition=inline`,
      };
    } catch (error) {
      console.warn(`[seaweedStorage] Upload to SeaweedFS failed; falling back to ${legacyUrlPrefix}:`, error.message);
    }
  } else {
    console.warn(`[seaweedStorage] SEAWEED_FILER_URL is not configured; falling back to ${legacyUrlPrefix}`);
  }
  await fs.promises.mkdir(localDir, { recursive: true });
  const fname = localFilename || path.basename(key);
  await fs.promises.writeFile(path.join(localDir, fname), buffer);
  return {
    storage_provider: 'local',
    object_key: `${legacyUrlPrefix}/${fname}`,
    original_filename: originalFilename || fname,
    mime_type: contentType || mimeFromFilename(originalFilename || fname),
    file_size: buffer.length,
    url: `${legacyUrlPrefix}/${fname}`,
  };
};

module.exports = {
  SEAWEED_FILER_URL,
  SEAWEED_BUCKET_PREFIX,
  isSeaweedConfigured,
  validateSafeObjectKey,
  mimeFromFilename,
  buildObjectKey,
  putObject,
  getObject,
  deleteObject,
  storeObjectWithFallback,
  buildContentDisposition,
  setDownloadHeaders,
};
