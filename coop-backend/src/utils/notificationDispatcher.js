const { getUserPreferences, getPreferencesByEmail } = require('./notificationPreferenceService');
const { pushLineMessages, buildLineFlexNotification, isLineConfigured } = require('./lineService');

/**
 * ตัวกลางส่งการแจ้งเตือนหลายช่องทาง (Notification Dispatcher)
 * - ตรวจสิทธิ์การรับแจ้งเตือนจาก user_notification_preferences
 * - email_enabled === true -> ส่งผ่าน Email
 * - line_enabled === true && line_user_id -> ส่งผ่าน LINE Messaging API (Flex Message)
 * - ปิดทั้งคู่ -> ข้ามอย่างเงียบๆ และ log เฉพาะสถานะทั่วไป (ไม่ log ข้อมูลส่วนตัว/token)
 */
const dispatchWithPreferences = async ({
  prefs,
  toEmail,
  sendEmailFn,
  emailPayload,
  linePayload,
}) => {
  const emailEnabled = prefs?.email_enabled !== false;
  const lineEnabled = Boolean(prefs?.line_enabled && prefs?.line_user_id);

  if (!emailEnabled && !lineEnabled) {
    console.log('[Dispatcher] ข้ามการส่งแจ้งเตือน (ผู้ใช้ปิดทั้ง Email และ LINE)');
    return { success: true, skipped: true, reason: 'all_channels_disabled', email: null, line: null };
  }

  let emailResult = null;
  let lineResult = null;

  if (emailEnabled && toEmail && typeof sendEmailFn === 'function' && emailPayload) {
    try {
      emailResult = await sendEmailFn({ to: toEmail, ...emailPayload });
    } catch (err) {
      console.warn('[Dispatcher] ส่งผ่าน Email ไม่สำเร็จ:', err.message);
      emailResult = { success: false, reason: 'email_error', error: err.message };
    }
  }

  if (lineEnabled && linePayload) {
    if (!isLineConfigured()) {
      lineResult = { success: false, simulated: true, reason: 'line_not_configured' };
    } else {
      try {
        const messageObj = linePayload.type === 'text'
          ? { type: 'text', text: String(linePayload.text || linePayload.title || '') }
          : buildLineFlexNotification(linePayload);
        lineResult = await pushLineMessages(prefs.line_user_id, [messageObj]);
      } catch (err) {
        console.warn('[Dispatcher] ส่งผ่าน LINE ไม่สำเร็จ:', err.message);
        lineResult = { success: false, reason: 'line_error', error: err.message };
      }
    }
  }

  return {
    success: Boolean(emailResult?.success || lineResult?.success),
    simulated: Boolean(emailResult?.simulated && (!lineEnabled || lineResult?.simulated)),
    messageId: emailResult?.messageId,
    via: emailResult?.via,
    email: emailResult,
    line: lineResult,
  };
};

const dispatchToUserId = async ({ userId, toEmail, sendEmailFn, emailPayload, linePayload }) => {
  const prefs = await getUserPreferences(userId);
  return dispatchWithPreferences({ prefs, toEmail, sendEmailFn, emailPayload, linePayload });
};

const dispatchByRecipientEmail = async ({ toEmail, sendEmailFn, emailPayload, linePayload }) => {
  const prefs = await getPreferencesByEmail(toEmail);
  return dispatchWithPreferences({ prefs, toEmail, sendEmailFn, emailPayload, linePayload });
};

module.exports = {
  dispatchWithPreferences,
  dispatchToUserId,
  dispatchByRecipientEmail,
};
