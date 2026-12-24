import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, Button } from '@mui/material';
import { ChartBarIcon } from '@heroicons/react/24/outline';
import { ArrowLeft } from 'lucide-react';
import api from '../../../api/axios';
import './RequestDetailsPage.css';
import InternshipRequestDetailView from '../../../components/InternshipRequestDetailView';

const StudentDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [userRole, setUserRole] = useState('');
  const [request, setRequest] = useState(null);
  const [relocations, setRelocations] = useState([]);
  const [evaluation, setEvaluation] = useState(null);
  const [advisorEvaluation, setAdvisorEvaluation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [imageModal, setImageModal] = useState(false);

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return;
    }
    const userObj = JSON.parse(userStr);
    setUserRole(String(userObj.role || '').toLowerCase());

    const loadData = async () => {
      try {
        let reqData = null;

        // 1. Search requests by exact student ID or request ID
        try {
          const listRes = await api.get('/requests');
          const allReqs = listRes.data.data || [];
          reqData = allReqs.find((r) => 
            String(r.studentId) === String(id) || 
            String(r.id) === String(id) ||
            String(r.student_code) === String(id)
          ) || null;
        } catch (_) {
        }

        // 2. Search user baseline profile for exact student ID
        let userBaseline = null;
        try {
          const usersRes = await api.get('/users');
          const users = usersRes.data.data || [];
          userBaseline = users.find((item) => 
            String(item.student_code) === String(id) || 
            String(item.username) === String(id) || 
            String(item.studentId) === String(id)
          ) || null;
        } catch (_) {
        }

        if (reqData) {
          if (typeof reqData.details === 'string') {
            try {
              reqData.details = JSON.parse(reqData.details);
            } catch (e) {
              reqData.details = {};
            }
          }
          if (userBaseline) {
            reqData.studentName = reqData.studentName || (userBaseline.title ? `${userBaseline.title} ` : '') + (userBaseline.full_name || userBaseline.name || '');
            reqData.department = reqData.department || userBaseline.major || userBaseline.department || '';
          }
          setRequest(reqData);

          // Fetch company and advisor evaluation if available
          if (reqData.id && reqData.id !== '-') {
            try {
              const [evalRes, advisorEvalRes, relocRes] = await Promise.all([
                api.get(`/evaluations/request/${reqData.id}`).catch(() => ({ data: { data: null } })),
                api.get(`/advisor-evaluations/request/${reqData.id}`).catch(() => ({ data: { data: null } })),
                api.get('/relocations').catch(() => ({ data: { data: [] } }))
              ]);
              if (evalRes.data && evalRes.data.data) {
                setEvaluation(evalRes.data.data);
              }
              if (advisorEvalRes.data && advisorEvalRes.data.data) {
                setAdvisorEvaluation(advisorEvalRes.data.data);
              }
              // ประวัติย้ายสถานที่ของคำร้องนี้ — เรียงเก่า→ใหม่ เพื่อหา placement ล่าสุด
              const relocs = (relocRes.data?.data || [])
                .filter((r) => String(r.internship_request_id) === String(reqData.id))
                .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
              setRelocations(relocs);
            } catch (_) {}
          }
        } else if (userBaseline) {
          // Student exists but has NOT submitted any request yet
          setRequest({
            id: '-',
            submittedDate: null,
            status: 'ยังไม่ได้ยื่นคำร้อง',
            studentId: userBaseline.student_code || userBaseline.username || id,
            studentName: (userBaseline.title ? `${userBaseline.title} ` : '') + (userBaseline.full_name || userBaseline.name || '-'),
            department: userBaseline.major || userBaseline.department || '-',
            company: '-',
            position: '-',
            details: {
              student_info: {
                phone: userBaseline.phone || '-',
                email: userBaseline.email || '-',
                lastSemesterGrade: userBaseline.lastSemesterGrade || '-',
                address: userBaseline.address || null,
              },
              companyName: '-',
              position: '-',
              description: '-',
              skills: '-',
              contactPerson: '-',
              contactPhone: '-',
              contactEmail: '-',
            }
          });
        } else {
          setRequest(null);
        }
      } catch (err) {
        console.error('Failed to load data:', err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [id, navigate]);

  const getStatusBadge = (status) => {
    const statusStyles = {
      'ยังไม่ได้ยื่นคำร้อง': { bg: 'var(--coop-surface-nested)', color: 'var(--coop-muted)' },
      'รออาจารย์ที่ปรึกษาอนุมัติ': { bg: 'var(--coop-warning-bg)', color: 'var(--coop-warning)' },
      'รอผู้ดูแลระบบตรวจสอบ': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)' },
      'รอสถานประกอบการตอบรับ': { bg: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' },
      'สถานประกอบการตอบรับแล้ว (รอผู้ดูแลระบบกำหนดวัน)': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'COMPANY_ACCEPTED': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'รอแอดมินออกใบส่งตัว': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'ตอบรับแล้ว': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'รออาจารย์อนุมัติเริ่มฝึกงาน': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'รอแอดมินอนุมัติเริ่มฝึกงาน': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'อนุมัติแล้ว': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'ออกฝึกงาน': { bg: 'var(--coop-info-bg)', color: 'var(--coop-info)' },
      'ประเมินเสร็จแล้ว': { bg: 'var(--coop-primary-soft)', color: 'var(--coop-primary)' },
      'ฝึกงานเสร็จแล้ว': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ไม่อนุมัติ (อาจารย์)': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ไม่อนุมัติ (Admin)': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ปฏิเสธ': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' }
    };
    const style = statusStyles[status] || { bg: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' };
    return { ...style, label: style.label || status || 'ยังไม่ได้ยื่นคำร้อง' };
  };


  if (loading) {
    return (
      <div className="request-details-container">
        <p>กำลังโหลดข้อมูล...</p>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="request-details-container">
        <div className="details-card">
          <h2>ไม่พบข้อมูลนักศึกษารหัส: {id}</h2>
          <Button variant="outlined" startIcon={<ArrowLeft size={16} />} sx={{ mt: 2 }} onClick={() => navigate(-1)}>
            ย้อนกลับ
          </Button>
        </div>
      </div>
    );
  }

  const details = request.details || {};

  const statusInfo = getStatusBadge(request.status);

  return (
    <div className="request-details-container">
      <div className="details-card">
        <header className="details-header" style={{ position: 'relative', minHeight: '140px', paddingRight: details.studentPhoto?.dataUrl ? '130px' : '20px' }}>
          <div>
            <h2>รายละเอียดคำร้องฝึกงาน</h2>
            <p style={{ color: 'var(--coop-muted)', marginTop: '5px' }}>
              {request.id && request.id !== '-' ? `เลขที่คำร้อง: ${request.id}` : 'ยังไม่มีเลขที่คำร้อง'}{' '}
              {request.submittedDate ? `(ยื่นเมื่อ: ${new Date(request.submittedDate).toLocaleDateString('th-TH')})` : ''}
            </p>
            <span className="status-badge-lg" style={{ backgroundColor: statusInfo.bg, color: statusInfo.color, marginTop: '10px', display: 'inline-block' }}>
              {statusInfo.label}
            </span>
          </div>
          {details.studentPhoto?.dataUrl && (
            <div 
              style={{ position: 'absolute', top: '20px', right: '20px', cursor: 'pointer' }} 
              onClick={() => setImageModal(true)}
              title="คลิกเพื่อดูรูปขยาย"
            >
              <img 
                src={details.studentPhoto.dataUrl} 
                alt="รูปนักศึกษา" 
                style={{ width: '100px', height: '120px', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--coop-border)', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }} 
              />
            </div>
          )}
        </header>

        <InternshipRequestDetailView
          request={request}
          relocations={relocations}
        />

        {request.supervisionAppointment && (
          <section className="detail-section">
            <h3 style={{ color: 'var(--coop-info)' }}>กำหนดการนิเทศ (โดยอาจารย์ที่ปรึกษา)</h3>
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">วันที่นิเทศ</span>
                <span className="detail-value" style={{ fontWeight: 'bold' }}>{request.supervisionAppointment.date ? new Date(request.supervisionAppointment.date).toLocaleDateString('th-TH') : '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">รูปแบบ</span>
                <span className="detail-value">{request.supervisionAppointment.mode || '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">สถานะการประเมิน</span>
                <span className="detail-value" style={{ 
                  fontWeight: 'bold', 
                  color: (request.supervisionReport || request.hasAdvisorEval) ? 'var(--coop-success)' : 'var(--coop-warning)' 
                }}>
                  {(request.supervisionReport || request.hasAdvisorEval) ? 'นิเทศและประเมินเรียบร้อยแล้ว' : 'รอนิเทศงาน'}
                </span>
              </div>
              {request.supervisionAppointment.note && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">หมายเหตุ</span>
                  <span className="detail-value">{request.supervisionAppointment.note}</span>
                </div>
              )}
            </div>
          </section>
        )}

        {evaluation && (userRole === 'admin' || userRole === 'advisor') && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-surface-nested)', borderRadius: '12px', border: '1px solid var(--coop-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
               <h3 style={{ color: 'var(--coop-text)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
                 <span style={{display: 'flex', alignItems: 'center', gap: '8px'}}><ChartBarIcon style={{width: 20, height: 20}}/> ผลการประเมินจากสถานประกอบการ</span>
               </h3>
            </div>
            
            {(() => {
              let score = 0;
              let answered = 0;
              for (let i = 1; i <= 20; i++) {
                if (evaluation[`q${i}`] !== null && evaluation[`q${i}`] !== undefined) {
                   score += parseInt(evaluation[`q${i}`]);
                   answered++;
                }
              }
              const maxScore = answered * 5;
              const percent = maxScore > 0 ? ((score / maxScore) * 100).toFixed(2) : 0;
              let gradeColor = '#10b981';
              if (percent < 50) gradeColor = '#ef4444';
              else if (percent < 70) gradeColor = '#f59e0b';
              else if (percent < 80) gradeColor = '#3b82f6';

              return (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'flex-end' }}>
                    <span style={{ fontWeight: '600', color: 'var(--coop-text-secondary)', fontSize: '1rem' }}>คะแนนรวม (Automated Grading)</span>
                    <span style={{ fontWeight: '800', color: gradeColor, fontSize: '1.5rem' }}>{score} <span style={{ fontSize: '1rem', color: 'var(--coop-muted)' }}>/ {maxScore}</span> ({percent}%)</span>
                  </div>
                  <div style={{ height: '12px', backgroundColor: 'var(--coop-divider)', borderRadius: '6px', overflow: 'hidden' }}>
                     <div style={{ height: '100%', width: `${percent}%`, backgroundColor: gradeColor, transition: 'width 1s ease-in-out' }}></div>
                  </div>
                </div>
              );
            })()}
            
            <div className="detail-grid" style={{ gridTemplateColumns: '1fr', gap: '16px' }}>
               <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>จุดเด่นของนักศึกษา</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{evaluation.strengths || '-'}</span>
               </div>
               <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ข้อควรปรับปรุง</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{evaluation.improvements || '-'}</span>
               </div>
               <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                 <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                    <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ความสนใจรับเข้าทำงานต่อ</span>
                    <span className="detail-value" style={{ display: 'block', fontWeight: '700', color: evaluation.hireFuture === 'รับ' ? '#10b981' : (evaluation.hireFuture === 'ไม่รับ' ? '#ef4444' : '#f59e0b') }}>
                       {evaluation.hireFuture || '-'}
                    </span>
                 </div>
                 <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                    <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ภาพรวมคุณภาพ</span>
                    <span className="detail-value" style={{ display: 'block', fontWeight: '600', color: 'var(--coop-text)' }}>{evaluation.overallScore || '-'}</span>
                 </div>
               </div>
            </div>
          </section>
        )}

        {advisorEvaluation && (userRole === 'admin' || userRole === 'advisor') && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-success-bg)', borderRadius: '12px', border: '1px solid var(--coop-success-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ color: 'var(--coop-success)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ChartBarIcon style={{ width: 20, height: 20 }} /> ผลการนิเทศและประเมิน (โดยอาจารย์ที่ปรึกษา)
                </span>
              </h3>
              <span style={{ fontSize: '0.85rem', color: 'var(--coop-success)', fontWeight: 600, backgroundColor: 'var(--coop-surface)', border: '1px solid var(--coop-success-border)', padding: '4px 12px', borderRadius: '999px' }}>
                ผู้ประเมิน: {advisorEvaluation.advisorName || 'อาจารย์ที่ปรึกษา'}
              </span>
            </div>

            {(() => {
              let cScore = 0, cCount = 0;
              let sScore = 0, sCount = 0;
              for (let i = 1; i <= 17; i++) {
                const val = parseInt(advisorEvaluation[`c${i}`]);
                if (!isNaN(val)) { cScore += val; cCount++; }
              }
              for (let i = 1; i <= 20; i++) {
                const val = parseInt(advisorEvaluation[`s${i}`]);
                if (!isNaN(val)) { sScore += val; sCount++; }
              }

              const totalScore = cScore + sScore;
              const maxTotal = (cCount * 5) + (sCount * 5);
              const percent = maxTotal > 0 ? ((totalScore / maxTotal) * 100).toFixed(2) : 0;

              let gradeColor = '#10b981';
              if (percent < 50) gradeColor = '#ef4444';
              else if (percent < 70) gradeColor = '#f59e0b';
              else if (percent < 80) gradeColor = '#3b82f6';

              return (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'flex-end' }}>
                    <span style={{ fontWeight: '600', color: 'var(--coop-success)', fontSize: '1rem' }}>คะแนนรวมการนิเทศงาน (Advisor Supervision Grading)</span>
                    <span style={{ fontWeight: '800', color: gradeColor, fontSize: '1.5rem' }}>
                      {totalScore} <span style={{ fontSize: '1rem', color: 'var(--coop-muted)' }}>/ {maxTotal}</span> ({percent}%)
                    </span>
                  </div>
                  <div style={{ height: '12px', backgroundColor: 'var(--coop-divider)', borderRadius: '6px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${percent}%`, backgroundColor: gradeColor, transition: 'width 1s ease-in-out' }}></div>
                  </div>
                </div>
              );
            })()}

            <div className="detail-grid" style={{ gridTemplateColumns: '1fr', gap: '16px' }}>
              {advisorEvaluation.companyComments && (
              <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-success-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-success)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ความคิดเห็นต่อสถานประกอบการ</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{advisorEvaluation.companyComments}</span>
                </div>
              )}
              {advisorEvaluation.studentComments && (
                <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-success-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-success)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ข้อเสนอแนะต่อนักศึกษา</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{advisorEvaluation.studentComments}</span>
                </div>
              )}
            </div>
          </section>
        )}

        {Boolean(evaluation || request?.hasCompanyEval) && userRole === 'student' && (
          <section className="detail-section">
            <h3 style={{ color: 'var(--coop-success)' }}>การประเมินผลจากสถานประกอบการ</h3>
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">สถานประกอบการ</span>
                <span className="detail-value" style={{ fontWeight: 'bold' }}>{request.company || evaluation?.evaluatorName || '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">ผู้ประเมิน</span>
                <span className="detail-value">{evaluation?.evaluatorName ? `${evaluation.evaluatorName} (${evaluation.evaluatorPosition || 'ตัวแทนบริษัท'})` : 'ตัวแทนสถานประกอบการ'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">สถานะการประเมิน</span>
                <span className="detail-value" style={{ fontWeight: 'bold', color: 'var(--coop-success)' }}>
                  ประเมินเสร็จแล้ว
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Image Modal */}
        <Dialog 
          open={imageModal} 
          onClose={() => setImageModal(false)} 
          maxWidth="md"
          disableScrollLock={true}
          PaperProps={{ sx: { borderRadius: 3, p: 0.5, overflow: 'hidden' } }}
        >
          <DialogContent style={{ padding: '16px', backgroundColor: 'var(--coop-surface-nested)', textAlign: 'center' }}>
            {details.studentPhoto?.dataUrl && (
              <img 
                src={details.studentPhoto.dataUrl} 
                alt="รูปนักศึกษา (Full)" 
                style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain', borderRadius: '8px', boxShadow: '0 4px 20px rgba(0,0,0,0.15)' }} 
              />
            )}
          </DialogContent>
        </Dialog>

        <footer className="actions-footer">
          <Button variant="outlined" className="btn-back" startIcon={<ArrowLeft size={16} />} onClick={() => navigate(-1)}>
            ย้อนกลับ
          </Button>
        </footer>
      </div>
    </div>
  );
};

export default StudentDetailsPage;
