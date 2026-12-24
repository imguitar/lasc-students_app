import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Chip, Paper, Typography } from '@mui/material';
import { CheckCircleIcon, ClockIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Check, Info, Receipt, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import StudentPageHeader from '../../../components/student/StudentPageHeader';
import api from '../../../api/axios';
import './DashboardPage.css';
import './PaymentProofPage.css';

const MAX_FILE_BYTES = 20 * 1024 * 1024;

const formatFileSize = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const compressImage = (file, maxWidth = 1920, maxHeight = 1920, quality = 0.85) =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mimeType, quality));
      };
      img.onerror = () => reject(new Error('ไม่สามารถโหลดไฟล์รูปภาพได้'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

const GUIDELINES = [
  'ไฟล์รูปภาพ JPG หรือ PNG ขนาดไม่เกิน 20MB',
  'เห็นจำนวนเงิน วันที่และเวลาที่โอนชัดเจน',
  'ภาพไม่เบลอและไม่ตัดขอบเอกสาร',
  'หลังส่งหลักฐาน เจ้าหน้าที่จะตรวจสอบและแจ้งผลที่หน้านี้',
  'หากถูกปฏิเสธ สามารถแนบหลักฐานใหม่ได้ทันที',
];

const PaymentProofPage = () => {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activePayment, setActivePayment] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null); // 'pending', 'approved', 'rejected', null
  const [fileError, setFileError] = useState('');
  const [uploadError, setUploadError] = useState(false);

  const fetchPaymentStatus = (studentId, mounted) => {
    api.get(`/payments?studentId=${studentId}`)
      .then((res) => {
        if (!mounted) return;
        const payments = res.data.data || [];
        const latest = payments[payments.length - 1];
        if (latest) {
          setActivePayment(latest);
          setPaymentStatus(latest.status || 'pending');
        }
      })
      .catch((err) => console.error('Failed to fetch payment status:', err));
  };

  useEffect(() => {
    let mounted = true;
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const user = JSON.parse(userStr);
      const studentId = user.student_code || user.studentId || user.username;
      if (studentId) fetchPaymentStatus(studentId, mounted);
    } else {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
    }
    return () => { mounted = false; };
  }, [navigate]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const applySelectedFile = (selectedFile) => {
    if (!selectedFile) return;
    if (!/^image\/(jpeg|jpg|png)$/i.test(selectedFile.type)) {
      setFileError('รองรับเฉพาะไฟล์รูปภาพ JPG หรือ PNG เท่านั้น');
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setFileError('ไฟล์มีขนาดใหญ่เกินไป กรุณาอัปโหลดไฟล์ขนาดไม่เกิน 20MB');
      return;
    }
    setFileError('');
    setUploadError(false);
    setFile(selectedFile);
    setPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) applySelectedFile(selectedFile);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) applySelectedFile(dropped);
  };

  const handleRemoveFile = () => {
    setFile(null);
    setPreviewUrl(null);
    setFileError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || uploading) return;

    setUploading(true);
    setUploadError(false);
    try {
      const slipDataUrl = await compressImage(file);
      const userStr = localStorage.getItem('user');
      const user = userStr ? JSON.parse(userStr) : {};
      const studentId = user.student_code || user.studentId || user.username || '65xxxxx';

      const res = await api.post('/payments', {
        studentId,
        studentName: user.full_name || user.name || 'นักศึกษา',
        date: new Date().toISOString().split('T')[0],
        department: user.department || user.major || 'ไม่ระบุ',
        slipDataUrl,
        slipFileName: file.name,
      });

      const newPayment = res.data.data || { status: 'pending', date: new Date().toISOString().split('T')[0] };
      setActivePayment(newPayment);
      setPaymentStatus('pending');
      handleRemoveFile();
    } catch (error) {
      console.error('Upload Error:', error.response?.data || error.message);
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <main className="dashboard-main">
      <div className="w-full max-w-7xl mx-auto">
        <div className="unified-card">
          <StudentPageHeader
            icon={Receipt}
            title="หลักฐานการชำระค่าธรรมเนียมออกฝึก"
            subtitle="อัพโหลดใบเสร็จหรือสลิปการโอนเงินเพื่อยืนยัน"
          />
          <div className="unified-card-body">
            <div className="content-wrapper">
              {/* Approved State */}
              {paymentStatus === 'approved' && (
                <Paper
                  elevation={0}
                  sx={{
                    p: { xs: 2.5, sm: 3 },
                    borderRadius: 3,
                    bgcolor: 'var(--coop-success-bg)',
                    border: '1px solid var(--coop-success-border)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 2,
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2.5,
                      bgcolor: '#16a34a',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircleIcon style={{ width: 24, height: 24 }} />
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'var(--coop-success)', lineHeight: 1.2 }}>
                        อนุมัติหลักฐานการชำระเงินแล้ว
                      </Typography>
                      <Chip
                        label="อนุมัติแล้ว"
                        size="small"
                        sx={{ bgcolor: '#166534', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', height: 22 }}
                      />
                    </Box>
                    <Typography variant="body2" sx={{ color: 'var(--coop-text-secondary)', mb: 1.5, lineHeight: 1.5 }}>
                      เจ้าหน้าที่ได้ทำการตรวจสอบและอนุมัติหลักฐานการชำระค่าธรรมเนียมออกฝึกของคุณเรียบร้อยแล้ว
                    </Typography>
                    {activePayment?.date && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.75,
                          bgcolor: 'var(--coop-surface)',
                          p: '4px 12px',
                          borderRadius: 2,
                          border: '1px solid var(--coop-success-border)',
                        }}
                      >
                        <Typography variant="caption" sx={{ color: 'var(--coop-success)', fontWeight: 700 }}>
                          วันที่ยืนยัน: {activePayment.date}
                        </Typography>
                      </Box>
                    )}
                  </Box>
                </Paper>
              )}

              {/* Pending State */}
              {paymentStatus === 'pending' && (
                <Paper
                  elevation={0}
                  sx={{
                    p: { xs: 2.5, sm: 3 },
                    borderRadius: 3,
                    bgcolor: 'var(--coop-warning-bg)',
                    border: '1px solid var(--coop-warning-border)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 2,
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 2.5,
                      bgcolor: '#d97706',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <ClockIcon style={{ width: 24, height: 24 }} />
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'var(--coop-warning)', lineHeight: 1.2 }}>
                        ส่งหลักฐานเรียบร้อยแล้ว (รอการตรวจสอบ)
                      </Typography>
                      <Chip
                        label="รอตรวจสอบ"
                        size="small"
                        sx={{ bgcolor: '#b45309', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', height: 22 }}
                      />
                    </Box>
                    <Typography variant="body2" sx={{ color: 'var(--coop-text-secondary)', mb: 1.5, lineHeight: 1.5 }}>
                      ระบบได้รับหลักฐานการชำระเงินของคุณแล้ว ขณะนี้อยู่ระหว่างรอเจ้าหน้าที่ตรวจสอบความถูกต้อง
                    </Typography>
                    {activePayment?.date && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.75,
                          bgcolor: 'var(--coop-surface)',
                          p: '4px 12px',
                          borderRadius: 2,
                          border: '1px solid var(--coop-warning-border)',
                        }}
                      >
                        <Typography variant="caption" sx={{ color: 'var(--coop-warning)', fontWeight: 700 }}>
                          วันที่ส่งหลักฐาน: {activePayment.date}
                        </Typography>
                      </Box>
                    )}
                  </Box>
                </Paper>
              )}

              {/* Form State (No payment submitted yet OR payment rejected) */}
              {(paymentStatus === null || paymentStatus === 'rejected') && (
                <div className="space-y-4">
                  {paymentStatus === 'rejected' && (
                    <Alert
                      severity="error"
                      icon={<ExclamationTriangleIcon style={{ width: 22, height: 22 }} />}
                      sx={{ borderRadius: 2.5 }}
                    >
                      <strong>หลักฐานชำระเงินถูกปฏิเสธ:</strong> กรุณาแนบไฟล์สลิปหรือใบเสร็จรับเงินใหม่อีกครั้ง
                    </Alert>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left Card: Upload */}
                    <section className="lg:col-span-7 xl:col-span-8 min-w-0 payment-panel-card" aria-labelledby="upload-receipt-heading">
                      <div className="mb-5">
                        <h2 id="upload-receipt-heading" className="m-0 text-lg font-bold text-[var(--coop-text)]">
                          อัพโหลดใบเสร็จ
                        </h2>
                        <p className="m-0 mt-1 text-sm text-[var(--coop-text-secondary)]">
                          แนบสลิปการโอนเงินหรือใบเสร็จรับเงินเพื่อให้เจ้าหน้าที่ตรวจสอบ
                        </p>
                      </div>

                      <form onSubmit={handleUpload} className="upload-form">
                        <input
                          ref={inputRef}
                          type="file"
                          accept="image/jpeg,image/png"
                          onChange={handleFileChange}
                          className="sr-only"
                          aria-label="เลือกไฟล์รูปภาพหลักฐานการชำระเงิน"
                        />

                        {previewUrl && file ? (
                          <div className="payment-preview-card">
                            <div className="payment-preview-image-wrap">
                              <img src={previewUrl} alt={`ตัวอย่างไฟล์ ${file.name}`} className="payment-preview-image" />
                            </div>
                            <div className="payment-preview-footer">
                              <div className="min-w-0 flex-1">
                                <p className="m-0 text-sm font-semibold text-[var(--coop-text)] truncate">{file.name}</p>
                                <p className="m-0 mt-0.5 text-xs text-[var(--coop-muted)]">{formatFileSize(file.size)}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  className="payment-action-btn"
                                  onClick={() => inputRef.current?.click()}
                                  disabled={uploading}
                                >
                                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                                  <span>เปลี่ยนรูป</span>
                                </button>
                                <button
                                  type="button"
                                  className="payment-action-btn is-danger"
                                  onClick={handleRemoveFile}
                                  disabled={uploading}
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  <span>ลบรูป</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div
                            role="button"
                            tabIndex={0}
                            className={`payment-dropzone${isDragging ? ' is-dragging' : ''}`}
                            onClick={() => inputRef.current?.click()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                inputRef.current?.click();
                              }
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                          >
                            <div className="payment-dropzone-icon" aria-hidden="true">
                              <UploadCloud className="w-7 h-7" strokeWidth={1.9} />
                            </div>
                            <p className="m-0 mt-3 text-sm sm:text-base font-semibold text-[var(--coop-text)]">
                              คลิกเพื่อเลือกรูปภาพ{' '}
                              <span className="font-normal text-[var(--coop-text-secondary)]">(หรือลากไฟล์มาวาง)</span>
                            </p>
                            <p className="m-0 mt-1 text-xs text-[var(--coop-muted)]">
                              รองรับไฟล์ JPG, PNG ขนาดไม่เกิน 20MB
                            </p>
                          </div>
                        )}

                        {fileError && (
                          <Alert severity="warning" sx={{ mt: 2, borderRadius: 2 }}>
                            {fileError}
                          </Alert>
                        )}

                        {uploadError && (
                          <Alert severity="error" sx={{ mt: 2, borderRadius: 2 }}>
                            เกิดข้อผิดพลาดในการอัพโหลด กรุณาลองใหม่อีกครั้ง
                          </Alert>
                        )}

                        <button
                          type="submit"
                          className="payment-submit-btn"
                          disabled={!file || uploading}
                        >
                          {uploading ? 'กำลังอัพโหลด...' : 'ยืนยันการส่งหลักฐาน'}
                        </button>
                      </form>
                    </section>

                    {/* Right Card: Guidelines */}
                    <aside className="lg:col-span-5 xl:col-span-4 min-w-0 payment-panel-card" aria-labelledby="upload-guidelines-heading">
                      <div className="flex items-center gap-2.5 pb-4 border-b border-solid border-[var(--coop-divider)]">
                        <span className="payment-guide-icon" aria-hidden="true">
                          <Info className="w-4 h-4" />
                        </span>
                        <h3 id="upload-guidelines-heading" className="m-0 text-sm sm:text-base font-bold text-[var(--coop-text)]">
                          คำแนะนำการแนบหลักฐาน
                        </h3>
                      </div>
                      <ul className="m-0 mt-4 p-0 list-none flex flex-col gap-3">
                        {GUIDELINES.map((item) => (
                          <li key={item} className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--coop-text-secondary)] leading-relaxed">
                            <span className="payment-guide-check" aria-hidden="true">
                              <Check className="w-3 h-3" strokeWidth={2.8} />
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </aside>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};

export default PaymentProofPage;
