const {
  sendEmail,
  sendViaSmtp,
  getEmailProvider,
  isSmtpConfigured,
  isGmailConfigured,
  buildCompanyEvaluationRequestHtml,
} = require('./mailer');

// ลิงก์มี token ของผู้ประเมิน จึงห้ามเขียนลง log
const withoutToken = (url) => String(url || '').replace(/\?.*$/, '?token=***');

/**
 * ส่งลิงก์แบบประเมินให้ผู้ประเมินฝั่งสถานประกอบการ
 *
 * ลำดับช่องทางส่ง: ตาม EMAIL_PROVIDER (แนะนำ smtp) → auto (SMTP ก่อน, fallback Gmail OAuth2) → simulated log
 * คืนค่า { success, simulated, ... }
 *  - simulated = true หมายถึง "ยังไม่ได้ส่งอีเมลจริง" (ไม่ได้ตั้งค่าช่องทางใดเลย)
 *    ผู้เรียกต้องตรวจ flag นี้ก่อนแจ้งผู้ใช้ว่าส่งอีเมลแล้ว
 */
const sendCompanyEvaluationEmail = async ({ to, studentName, studentId, companyName, advisorName, startDate, endDate, evaluationUrl, evalUrl }) => {
  const url = evaluationUrl || evalUrl;
  const provider = getEmailProvider() || 'auto';
  console.log('[EmailService] sendCompanyEvaluationEmail called →', JSON.stringify({
    to, studentName, studentId, companyName, advisorName, startDate, endDate, evaluationUrl: withoutToken(url),
    provider, smtpConfigured: isSmtpConfigured(), gmailConfigured: isGmailConfigured(),
  }));

  if (!to || !String(to).trim()) {
    console.warn('[EmailService] ไม่มีอีเมลผู้รับ จึงไม่ส่งแบบประเมิน');
    return { success: false, simulated: false, reason: 'missing_recipient' };
  }

  const subject = `[LASC] ขอความอนุเคราะห์ประเมินผลการฝึกงานของ ${studentName || 'นักศึกษา'}`;
  const html = buildCompanyEvaluationRequestHtml({ studentName, studentId, companyName, startDate, endDate, evalUrl: url });

  // 1) กรณีกำหนด EMAIL_PROVIDER=smtp หรือ auto และตั้งค่า SMTP ไว้ → ใช้ SMTP โดยไม่เรียก Gmail API
  if (provider === 'smtp' || (provider === 'auto' && isSmtpConfigured())) {
    const result = await sendViaSmtp({ to, subject, htmlContent: html });
    return { ...result, to, evalUrl: url };
  }

  // 2) Gmail API OAuth2 (เฉพาะเมื่อเลือก gmail_api หรือ auto โดยไม่ได้ตั้งค่า SMTP)
  if (isGmailConfigured()) {
    const result = await sendEmail({ to, subject, htmlContent: html });
    if (result.success) {
      console.log(`[EmailService] ส่งแบบประเมินถึง ${to} แล้วผ่าน Gmail OAuth2 (MessageId: ${result.messageId})`);
      return { success: true, simulated: false, via: 'gmail', messageId: result.messageId, to, evalUrl: url };
    }
    if (isSmtpConfigured()) {
      console.warn(`[EmailService] ส่งผ่าน Gmail OAuth2 ไม่สำเร็จ (${result.error || result.reason}) — ลอง fallback SMTP`);
      const smtpResult = await sendViaSmtp({ to, subject, htmlContent: html });
      return { ...smtpResult, to, evalUrl: url };
    }
    return { ...result, to, evalUrl: url };
  }

  // 3) ยังไม่ได้ตั้งค่าช่องทางส่ง — log ลิงก์ไว้ให้ใช้งานระหว่างพัฒนา แต่ต้องไม่รายงานว่าส่งแล้ว
  console.log('================================================================');
  console.log('[EmailService] ยังไม่ได้ตั้งค่า SMTP/Gmail — ไม่ได้ส่งอีเมลจริง');
  console.log(`ผู้รับ: ${to}`);
  console.log(`หัวข้อ: ${subject}`);
  console.log(`ลิงก์แบบประเมิน: ${withoutToken(url)} (คัดลอกลิงก์เต็มได้จากหน้าคำร้องของผู้ดูแลระบบ)`);
  console.log('================================================================');

  return { success: false, simulated: true, reason: 'mail_not_configured', to, evalUrl: url };
};

// alias เดิม — คงไว้เพื่อความเข้ากันได้กับ caller เก่า
const sendEvaluationEmail = ({ to, studentName, companyName, evalUrl }) =>
  sendCompanyEvaluationEmail({ to, studentName, companyName, evaluationUrl: evalUrl });

module.exports = {
  sendCompanyEvaluationEmail,
  sendEvaluationEmail,
  isSmtpConfigured,
};
