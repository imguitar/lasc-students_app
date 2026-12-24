const crypto = require('crypto');

const LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push';
const LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';

const getLineAccessToken = () => String(process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
const getLineChannelSecret = () => String(process.env.LINE_CHANNEL_SECRET || '').trim();
const getLineAddFriendUrl = () => String(process.env.LINE_OA_ADD_FRIEND_URL || '').trim();

const isLineConfigured = () => Boolean(getLineAccessToken());

/**
 * ตรวจสอบลายเซ็น x-line-signature จาก LINE Webhook ด้วย HMAC-SHA256
 */
const verifyLineSignature = (rawBody, signature) => {
  const secret = getLineChannelSecret();
  if (!secret || !signature || !rawBody) return false;
  try {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('base64');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
};

/**
 * ส่งข้อความไปยัง LINE Messaging API (push หรือ reply)
 * ห้าม log LINE_CHANNEL_ACCESS_TOKEN หรือข้อมูลลับใดๆ
 */
const postLineApi = async (url, body) => {
  const token = getLineAccessToken();
  if (!token) {
    return { success: false, simulated: true, reason: 'line_not_configured' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      let errMessage = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (errData?.message) errMessage = errData.message;
      } catch {
        // ignore non-json error body
      }
      console.warn('[LINE] ส่งข้อความไม่สำเร็จ:', res.status, errMessage);
      return { success: false, simulated: false, status: res.status, reason: 'line_api_error', error: errMessage };
    }

    return { success: true, simulated: false };
  } catch (err) {
    const reason = err.name === 'AbortError' ? 'line_timeout' : 'line_network_error';
    console.warn('[LINE] เชื่อมต่อ LINE Messaging API ไม่สำเร็จ:', reason);
    return { success: false, simulated: false, reason, error: err.message };
  } finally {
    clearTimeout(timeout);
  }
};

const pushLineMessages = async (to, messages) => {
  if (!to || !Array.isArray(messages) || messages.length === 0) {
    return { success: false, reason: 'invalid_payload' };
  }
  return postLineApi(LINE_PUSH_URL, { to, messages });
};

const replyLineMessages = async (replyToken, messages) => {
  if (!replyToken || !Array.isArray(messages) || messages.length === 0) {
    return { success: false, reason: 'invalid_payload' };
  }
  return postLineApi(LINE_REPLY_URL, { replyToken, messages });
};

const sendLineText = async (to, text) =>
  pushLineMessages(to, [{ type: 'text', text: String(text || '') }]);

/**
 * สร้าง LINE Flex Message มาตรฐานโทน Clean Violet (#7C3AED)
 */
const buildLineFlexNotification = ({
  title = 'แจ้งเตือนระบบฝึกงาน LASC',
  statusLabel,
  message,
  details = [],
  actionUrl,
  actionLabel = 'เปิดดูในระบบ',
}) => {
  const detailContents = (details || [])
    .filter((d) => d && d.label && d.value)
    .slice(0, 6)
    .map((d) => ({
      type: 'box',
      layout: 'baseline',
      spacing: 'sm',
      contents: [
        { type: 'text', text: String(d.label), color: '#64748B', size: 'xs', flex: 2, wrap: true },
        { type: 'text', text: String(d.value), color: '#1E293B', size: 'xs', weight: 'bold', flex: 3, wrap: true },
      ],
    }));

  const bodyContents = [
    ...(statusLabel
      ? [{
          type: 'box',
          layout: 'vertical',
          backgroundColor: '#EDE9FE',
          cornerRadius: '8px',
          paddingAll: '8px',
          margin: 'none',
          contents: [
            { type: 'text', text: String(statusLabel), color: '#6D28D9', size: 'xs', weight: 'bold', wrap: true },
          ],
        }]
      : []),
    ...(message
      ? [{
          type: 'text',
          text: String(message),
          size: 'sm',
          color: '#334155',
          wrap: true,
          margin: statusLabel ? 'md' : 'none',
        }]
      : []),
    ...(detailContents.length > 0
      ? [{
          type: 'box',
          layout: 'vertical',
          margin: 'md',
          spacing: 'xs',
          backgroundColor: '#F8FAFC',
          cornerRadius: '8px',
          paddingAll: '10px',
          contents: detailContents,
        }]
      : []),
  ];

  const bubble = {
    type: 'bubble',
    size: 'kilo',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#7C3AED',
      paddingAll: '14px',
      contents: [
        { type: 'text', text: 'LASC SSKRU Co-op', color: '#DDD6FE', size: 'xxs', weight: 'bold' },
        { type: 'text', text: String(title), color: '#FFFFFF', size: 'md', weight: 'bold', wrap: true, margin: 'xs' },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      paddingAll: '14px',
      contents: bodyContents.length > 0
        ? bodyContents
        : [{ type: 'text', text: String(title), size: 'sm', color: '#334155', wrap: true }],
    },
    ...(actionUrl
      ? {
          footer: {
            type: 'box',
            layout: 'vertical',
            paddingAll: '12px',
            contents: [
              {
                type: 'button',
                style: 'primary',
                color: '#7C3AED',
                height: 'sm',
                action: {
                  type: 'uri',
                  label: String(actionLabel).slice(0, 40),
                  uri: String(actionUrl),
                },
              },
            ],
          },
        }
      : {}),
  };

  return {
    type: 'flex',
    altText: `${title}${statusLabel ? ` — ${statusLabel}` : ''}`.slice(0, 400),
    contents: bubble,
  };
};

module.exports = {
  isLineConfigured,
  getLineChannelSecret,
  getLineAddFriendUrl,
  verifyLineSignature,
  pushLineMessages,
  replyLineMessages,
  sendLineText,
  buildLineFlexNotification,
};
