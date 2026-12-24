import { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  TextField,
  MenuItem,
  Button,
  Input,
  Autocomplete,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Box,
  Typography,
} from '@mui/material';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { User, Building2, UserCheck, Briefcase, Search, ArrowLeft, Upload, FileCheck, Info, Menu, X, MapPin, Users, CalendarDays, CheckCircle2, GraduationCap, ArrowRight, Send, Check, ChevronDown, Clock } from 'lucide-react';
import StudentPageHeader from '../../components/student/StudentPageHeader';
import { LoadingBlock, ErrorRetry } from '../../components/common/AsyncStates';
import api from '../../api/axios';

// ขั้นตอนของฟอร์มคำร้อง (Wizard) — แต่ละขั้นแสดงเฉพาะหมวดของตัวเอง
const WIZARD_STEPS = [
  { key: 'student', label: 'ข้อมูลนักศึกษา' },
  { key: 'company', label: 'สถานประกอบการ' },
  { key: 'training', label: 'รายละเอียดการฝึก' },
  { key: 'confirm', label: 'ตรวจสอบและยืนยัน' },
];

const TERM_LABELS = { term1: 'ภาคการศึกษาที่ 1', term2: 'ภาคการศึกษาที่ 2', summer: 'ภาคฤดูร้อน' };

// ที่อยู่แยกส่วน -> ข้อความบรรทัดเดียวสำหรับหน้าสรุป
const formatAddress = (a) => [
  a.house && `เลขที่ ${a.house}`, a.moo && `หมู่ ${a.moo}`, a.soi && `ซอย ${a.soi}`, a.road && `ถนน${a.road}`,
  a.tambon && `ต.${a.tambon}`, a.amphur && `อ.${a.amphur}`, a.province && `จ.${a.province}`, a.postal,
].filter(Boolean).join(' ') || '-';

const SummaryGroup = ({ icon, title, children }) => {
  const GroupIcon = icon;
  return (
    <section className="rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface)] p-4 sm:p-5">
      <div className="flex items-center gap-2.5 pb-3 mb-3 border-b border-[var(--coop-border)]">
        <div className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
          <GroupIcon className="w-4 h-4" aria-hidden="true" />
        </div>
        <h3 className="m-0 text-sm sm:text-base font-bold text-[var(--coop-text)]">{title}</h3>
      </div>
      <dl className="wiz-summary-grid">{children}</dl>
    </section>
  );
};

const SummaryItem = ({ label, value, wide = false, pre = false }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <dt>{label}</dt>
    <dd className={pre ? 'whitespace-pre-wrap' : ''}>{value ? value : '-'}</dd>
  </div>
);

// ประเภทการฝึก — นักศึกษาต้องเลือกก่อนกรอกฟอร์ม (เก็บใน requests.details.internshipType)
const INTERNSHIP_TYPES = [
  {
    value: 'internship',
    title: 'การฝึกงานทั่วไป',
    subtitle: 'Internship / Practicum',
    description: 'ปฏิบัติงานช่วงปิดภาคเรียนฤดูร้อน (2–3 เดือน / 200–300 ชั่วโมง) เน้นเรียนรู้วิธีการทำงานและวัฒนธรรมองค์กรจริง ไม่มีข้อกำหนดทำโครงงานวิจัย',
    badge: 'ฝึกงานทั่วไป',
    badgeClass: 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]',
    Icon: Briefcase,
  },
  {
    value: 'cwie',
    comingSoon: true,
    title: 'สหกิจศึกษา (CWIE)',
    subtitle: 'Cooperative Education',
    description: 'ปฏิบัติงานเต็มเวลาตลอด 1 ภาคเรียน (16 สัปดาห์ขึ้นไป) เสมือนพนักงานประจำจริง บังคับจัดทำโครงงาน (Project) นวัตกรรมหรือแก้ปัญหาให้องค์กร',
    badge: 'สหกิจศึกษา',
    badgeClass: 'bg-purple-900/10 text-[var(--coop-primary)] border border-amber-400/40',
    Icon: GraduationCap,
  },
];
import './NewRequestPage.css';
import './Dashboard/DashboardPage.css'; // Import dashboard styles
import ModernButton from '../../components/ModernButton';
import StatusBadge from '../../components/StatusBadge';
import { isStudentEditableStatus } from './Dashboard/MyRequestsPage';
import { getEffectiveInternshipStatus } from '../../utils/internshipStatus';
import {
  getProvinces,
  getAmphoes,
  getDistricts,
  getZipcode
} from '../../utils/thaiAddress';
const compressImage = (file, maxWidth = 1200, maxHeight = 1200, quality = 0.75) =>
  new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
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

        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('ไม่สามารถโหลดไฟล์รูปภาพได้'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

const calculateStudentYear = (studentId) => {
  if (!studentId || typeof studentId !== 'string') return '';
  const cleanId = studentId.trim();
  if (cleanId.length < 2) return '';
  const entryYearDigits = parseInt(cleanId.slice(0, 2), 10);
  if (Number.isNaN(entryYearDigits)) return '';

  const entryYearFull = 2500 + entryYearDigits;
  const currentThaiYear = new Date().getFullYear() + 543;
  const calculatedYear = (currentThaiYear - entryYearFull) + 1;

  if (calculatedYear > 0) {
    return String(calculatedYear);
  }
  return '';
};

const NewRequestPage = () => {
  const DIGIT_ONLY_FIELDS = new Set(['studentId', 'homePostal', 'companyPostal']);
  const MAX_DIGIT_LENGTH_FIELDS = {
    homePostal: 5,
    companyPostal: 5,
  };
  const departmentOptions = [
    'สาขาวิชาวิทยาการคอมพิวเตอร์',
    'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล',
    'สาขาวิชาสาธารณสุขชุมชน',
    'สาขาวิชาวิทยาศาสตร์การกีฬา',
    'สาขาวิชาเทคโนโลยีการเกษตร',
    'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร',
    'สาขาวิชาอาชีวอนามัยและความปลอดภัย',
    'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์',
    'สาขาวิชาวิศวกรรมโลจิสติกส์',
    'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม',
    'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ',
    'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม'
  ];
  const navigate = useNavigate();
  const { id } = useParams();
  // ขั้นตอนหน้า: 'select' = เลือกประเภทการฝึกก่อน, 'form' = กรอกฟอร์ม (โหมดแก้ไขเข้าฟอร์มทันที)
  const [step, setStep] = useState(id ? 'form' : 'select');
  const [internshipType, setInternshipType] = useState(null);
  // Wizard: ขั้นปัจจุบัน และขั้นสูงสุดที่ผ่านการตรวจแล้ว (ข้ามไปขั้นที่ยังไม่เคยผ่านไม่ได้)
  const [wizardStep, setWizardStep] = useState(1);
  const [maxStep, setMaxStep] = useState(1);
  const formRef = useRef(null);
  // สถานะโหลดข้อมูลตั้งต้น (คำร้องเดิมตอนแก้ไข / ตรวจสิทธิ์ยื่นซ้ำตอนยื่นใหม่) และการส่งคำร้อง
  const [initLoading, setInitLoading] = useState(true);
  const [initError, setInitError] = useState(false);
  const [initNonce, setInitNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const retryInit = () => {
    setInitError(false);
    setInitLoading(true);
    setInitNonce((n) => n + 1);
  };
  const goToStep = (n) => {
    setWizardStep(n);
    setMaxStep((m) => Math.max(m, n));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const goBack = () => {
    setWizardStep((n) => Math.max(1, n - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // ตรวจเฉพาะช่องที่แสดงอยู่ในขั้นปัจจุบันก่อนไปขั้นถัดไป
  const goNext = () => {
    if (formRef.current && !formRef.current.reportValidity()) return;
    goToStep(Math.min(WIZARD_STEPS.length, wizardStep + 1));
  };
  // ปุ่มยืนยันในขั้นสุดท้าย: ตรวจฟอร์ม -> ถามยืนยันอีกครั้ง -> ส่งจริง
  // (ห้ามใช้ปุ่ม type="submit" สลับกับปุ่ม "ถัดไป": React ใช้ปุ่มเดิมซ้ำ เมื่อ type เปลี่ยนกลางคลิกฟอร์มจะถูกส่งทันที)
  const confirmAndSubmit = async () => {
    if (submitting || initLoading) return;
    if (formRef.current && !formRef.current.reportValidity()) return;
    const ok = await window.showMuiConfirm(
      id
        ? 'คุณต้องการบันทึกการแก้ไขคำร้องนี้ใช่หรือไม่?'
        : 'เมื่อยื่นคำร้องแล้ว ระบบจะส่งให้อาจารย์ที่ปรึกษาพิจารณา และบัญชีหนึ่งยื่นคำร้องได้เพียง 1 รายการ กรุณาตรวจสอบข้อมูลให้ถูกต้องก่อนยืนยัน',
      {
        title: id ? 'ยืนยันการบันทึกการแก้ไข' : 'ยืนยันการยื่นคำร้อง',
        confirmText: id ? 'บันทึกการแก้ไข' : 'ยืนยันการยื่นคำร้อง',
        cancelText: 'กลับไปตรวจสอบ',
        tone: 'primary',
      }
    );
    if (ok) handleSubmit({ preventDefault: () => {} });
  };
  const [hasExistingRequest, setHasExistingRequest] = useState(false);
  const [existingActiveRequest, setExistingActiveRequest] = useState(null);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [existingStatus, setExistingStatus] = useState('');
  const _alertShown = useRef(false);
  const [useManualAddress, _setUseManualAddress] = useState(false);
  const [useManualCompanyAddress, _setUseManualCompanyAddress] = useState(false);
  const [companyPickerOpen, setCompanyPickerOpen] = useState(false);
  const [recommendedCompanies, setRecommendedCompanies] = useState([]);
  const [recommendedLoading, setRecommendedLoading] = useState(false);
  const [recommendedError, setRecommendedError] = useState('');
  const [companySearch, setCompanySearch] = useState('');
  const previousOverflow = useRef({ body: null, html: null });
  const [focusedCompany, setFocusedCompany] = useState(null);
  
  useEffect(() => {
    // Check if user is logged in
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return;
    }
    const user = JSON.parse(userStr);
    const controller = new AbortController();
    const { signal } = controller;

    if (id) {
      // Edit mode: fetch existing request data
      api.get(`/requests/${id}`, { signal }).then(res => {
        const reqData = res.data.data;
        if (reqData) {
          const status = reqData.status || '';
          const effectiveStatus = getEffectiveInternshipStatus(reqData) || status;
          setExistingStatus(effectiveStatus);
          const editable = isStudentEditableStatus(effectiveStatus);
          setIsReadOnly(!editable);

          const details = reqData.details || {};
          const studentInfo = details.student_info || {};
          const companyAddress = details.companyAddress || {};

          const targetStudentId = studentInfo.studentId || reqData.studentId || '';
          const targetStudentYear = studentInfo.year || calculateStudentYear(targetStudentId) || '';

          setInternshipType(details.internshipType || 'internship');
          setFormData(prev => ({
            ...prev,
            studentTitle: studentInfo.title || '',
            studentName: studentInfo.name || reqData.studentName || '',
            studentEmail: studentInfo.email || '',
            studentId: targetStudentId,
            studentYear: targetStudentYear,
            lastSemesterGrade: studentInfo.lastSemesterGrade || '',
            studentMajor: studentInfo.major || reqData.department || '',
            homeHouse: studentInfo.address?.house || '',
            homeMoo: studentInfo.address?.moo || '',
            homeSoi: studentInfo.address?.soi || '',
            homeRoad: studentInfo.address?.road || '',
            homeTambon: studentInfo.address?.tambon || '',
            homeAmphur: studentInfo.address?.amphur || '',
            homeProvince: studentInfo.address?.province || '',
            homePostal: studentInfo.address?.postal || '',
            studentPhone: studentInfo.phone || '',
            
            companyName: details.companyName || reqData.company || '',
            companyHouse: companyAddress.house || '',
            companyMoo: companyAddress.moo || '',
            companySoi: companyAddress.soi || '',
            companyRoad: companyAddress.road || '',
            companyTambon: companyAddress.tambon || '',
            companyAmphur: companyAddress.amphur || '',
            companyProvince: companyAddress.province || '',
            companyPostal: companyAddress.postal || '',
            address: companyAddress.detail || '',
            
            supervisor: details.contactPerson || '',
            supervisorPosition: details.contactPosition || '',
            supervisorEmail: details.contactEmail || '',
            supervisorPhone: details.contactPhone || '',
            position: reqData.position || details.position || '',
            internshipTerm: details.internshipTerm || '',
            jobDescription: details.description || '',
            skills: details.skills || ''
          }));

          if (details.studentPhoto && details.studentPhoto.dataUrl) {
            // Reconstruct a File object-like state for display
            fetch(details.studentPhoto.dataUrl)
              .then(r => r.blob())
              .then(blob => {
                const file = new File([blob], details.studentPhoto.name || 'photo.jpg', { type: blob.type });
                setStudentPhoto(file);
              });
          }
        }
      }).catch(err => {
        if (signal.aborted || err.code === 'ERR_CANCELED') return;
        console.error('Failed to load existing request:', err);
        alert('ไม่สามารถโหลดข้อมูลคำร้องเดิมได้');
        navigate('/dashboard/my-requests');
      }).finally(() => {
        if (!signal.aborted) setInitLoading(false);
      });
    } else {
      // New mode: Prefill student-related fields if available from the logged-in user
      const targetStudentId = user.student_code || user.studentId || user.username || '';
      const calculatedYear = calculateStudentYear(targetStudentId);

      setFormData(prev => ({
        ...prev,
        studentName: user.full_name || user.name || prev.studentName,
        studentEmail: (user.email && !user.email.includes('@student.sskru.ac.th'))
          ? user.email
          : (targetStudentId ? `stu${targetStudentId}@sskru.ac.th` : prev.studentEmail),
        studentId: targetStudentId || prev.studentId,
        studentYear: prev.studentYear || calculatedYear,
        studentMajor: user.major || prev.studentMajor,
        studentPhone: user.phone || prev.studentPhone
      }));

      // รอบปฏิทินฝึกงานที่แอดมินประกาศ — แสดงช่วงวันให้นักศึกษาเห็นตอนเลือกเทอม
      api.get('/internship-rounds/active', { signal })
        .then(res => setInternshipRounds(res.data?.data || []))
        .catch(() => {});

      // Check for existing active request via API only in NEW mode
      const studentId = targetStudentId;
      api.get(`/requests?studentId=${studentId}`, { signal }).then(res => {
        const REJECTED_STATUSES = ['ไม่อนุมัติ (อาจารย์)', 'ไม่อนุมัติ (Admin)', 'ปฏิเสธ'];
        const activeRequest = (res.data.data || []).find(req => !REJECTED_STATUSES.includes(req.status));
        if (activeRequest) {
          setExistingActiveRequest(activeRequest);
          setHasExistingRequest(true);
        }
      }).catch(err => {
        if (signal.aborted || err.code === 'ERR_CANCELED') return;
        console.error('Failed to check existing requests:', err);
        setInitError(true); // ตรวจสิทธิ์ยื่นซ้ำไม่ได้ ห้ามปล่อยให้ยื่นต่อ
      }).finally(() => {
        if (!signal.aborted) setInitLoading(false);
      });
    }

    return () => controller.abort();
  }, [navigate, id, initNonce]);



  const [formData, setFormData] = useState({
    companyName: '',
    position: '',
    address: '',
    supervisor: '',
    supervisorEmail: '',
    supervisorPhone: '',
    supervisorPosition: '',
    internshipTerm: '',

    // Company address fields
    companyHouse: '',
    companyMoo: '',
    companySoi: '',
    companyRoad: '',
    companyProvince: '',
    companyAmphur: '',
    companyTambon: '',
    companyPostal: '',

    // Student personal fields
    studentTitle: '',
    studentName: '',
    studentEmail: '',
    studentId: '',
    studentYear: '',
    lastSemesterGrade: '',
    studentMajor: '',
    homeHouse: '',
    homeMoo: '',
    homeSoi: '',
    homeRoad: '',
    homeTambon: '',
    homeAmphur: '',
    homeProvince: '',
    homePostal: '',
    studentPhone: '',

    jobDescription: '',
    skills: ''
  });

  const [internshipRounds, setInternshipRounds] = useState([]);

  // รอบปฏิทินที่ตรงกับเทอมที่นักศึกษาเลือกอยู่ตอนนี้
  const selectedRound = useMemo(() => {
    const sem = { term1: '1', term2: '2', summer: 'summer' }[formData.internshipTerm];
    if (!sem) return null;
    return internshipRounds.find((r) => String(r.semester) === sem) || null;
  }, [formData.internshipTerm, internshipRounds]);

  const formatRoundDate = (d) => {
    try {
      return new Date(d).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      return String(d).slice(0, 10);
    }
  };

  const provinceOptions = useMemo(() => getProvinces(), []);

  const homeAmphurOptions = useMemo(() => {
    return getAmphoes(formData.homeProvince);
  }, [formData.homeProvince]);

  const homeTambonOptions = useMemo(() => {
    return getDistricts(formData.homeProvince, formData.homeAmphur);
  }, [formData.homeProvince, formData.homeAmphur]);

  const companyAmphurOptions = useMemo(() => {
    return getAmphoes(formData.companyProvince);
  }, [formData.companyProvince]);

  const companyTambonOptions = useMemo(() => {
    return getDistricts(formData.companyProvince, formData.companyAmphur);
  }, [formData.companyProvince, formData.companyAmphur]);



  const [studentPhoto, setStudentPhoto] = useState(null);

  const sanitizeGradeInput = (value) => {
    let normalized = String(value || '').replace(/[^\d.]/g, '');
    if (!normalized) return '';

    if (normalized.startsWith('.')) {
      normalized = `0${normalized}`;
    }

    const parts = normalized.split('.');
    const integerPartRaw = parts[0] || '';
    const decimalPartRaw = parts.slice(1).join('');

    let integerPart = integerPartRaw.replace(/^0+(\d)/, '$1');
    if (integerPart === '') integerPart = '0';

    const integerNumber = Number(integerPart);
    if (!Number.isNaN(integerNumber) && integerNumber > 4) {
      integerPart = '4';
    }

    const decimalPart = decimalPartRaw.slice(0, 2);
    return normalized.includes('.') ? `${integerPart}.${decimalPart}` : integerPart;
  };


  const handleChange = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (DIGIT_ONLY_FIELDS.has(name)) {
      nextValue = value.replace(/\D/g, '');

      if (MAX_DIGIT_LENGTH_FIELDS[name]) {
        nextValue = nextValue.slice(0, MAX_DIGIT_LENGTH_FIELDS[name]);
      }
    }

    if (name === 'lastSemesterGrade') {
      nextValue = sanitizeGradeInput(value);
    }

    setFormData({
      ...formData,
      [name]: nextValue
    });
  };

  const handleProvinceChange = (value) => {
    const selectedValue = value || '';
    setFormData((prev) => ({
      ...prev,
      homeProvince: selectedValue,
      homeAmphur: '',
      homeTambon: '',
      homePostal: ''
    }));
  };

  const handleAmphureChange = (value) => {
    const selectedValue = value || '';
    setFormData((prev) => ({
      ...prev,
      homeAmphur: selectedValue,
      homeTambon: '',
      homePostal: ''
    }));
  };

  const handleTambonChange = (value) => {
    const selectedValue = value || '';
    const zip = getZipcode(formData.homeProvince, formData.homeAmphur, selectedValue);
    setFormData((prev) => ({
      ...prev,
      homeTambon: selectedValue,
      homePostal: zip || prev.homePostal
    }));
  };

  const handleCompanyProvinceChange = (value) => {
    const selectedValue = value || '';
    setFormData((prev) => ({
      ...prev,
      companyProvince: selectedValue,
      companyAmphur: '',
      companyTambon: '',
      companyPostal: ''
    }));
  };

  const handleCompanyAmphureChange = (value) => {
    const selectedValue = value || '';
    setFormData((prev) => ({
      ...prev,
      companyAmphur: selectedValue,
      companyTambon: '',
      companyPostal: ''
    }));
  };

  const handleCompanyTambonChange = (value) => {
    const selectedValue = value || '';
    const zip = getZipcode(formData.companyProvince, formData.companyAmphur, selectedValue);
    setFormData((prev) => ({
      ...prev,
      companyTambon: selectedValue,
      companyPostal: zip || prev.companyPostal
    }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      setStudentPhoto(null);
      return;
    }
    
    // Limit to 20MB
    if (file.size > 20 * 1024 * 1024) {
      alert('ไฟล์มีขนาดใหญ่เกินไป กรุณาอัพโหลดไฟล์ขนาดไม่เกิน 20MB');
      e.target.value = null;
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      alert('กรุณาอัพโหลดไฟล์รูปภาพ (JPG, PNG) หรือ PDF เท่านั้น');
      e.target.value = null;
      return;
    }
    setStudentPhoto(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isReadOnly) {
      alert('คำร้องนี้ได้รับการอนุมัติแล้ว อยู่ในโหมดอ่านอย่างเดียว');
      return;
    }
    if (hasExistingRequest && !id) return;
    if (submitting) return;

    const studentPhoneDigits = String(formData.studentPhone || '').replace(/\D/g, '');
    if (formData.studentPhone && (studentPhoneDigits.length < 9 || studentPhoneDigits.length > 15)) {
      alert('กรุณากรอกเบอร์โทรศัพท์นักศึกษาให้ถูกต้อง (9-15 หลัก)');
      return;
    }
    const supervisorPhoneDigits = String(formData.supervisorPhone || '').replace(/\D/g, '');
    if (formData.supervisorPhone && (supervisorPhoneDigits.length < 9 || supervisorPhoneDigits.length > 15)) {
      alert('กรุณากรอกเบอร์โทรหัวหน้าหน่วยงานให้ถูกต้อง (9-15 หลัก)');
      return;
    }

    setSubmitting(true);
    try {
      const user = JSON.parse(localStorage.getItem('user'));
      let photoData = null;
      if (studentPhoto) {
        photoData = await compressImage(studentPhoto, 1200, 1200, 0.75);
      }

      const details = {
        student_info: {
          title: formData.studentTitle,
          name: formData.studentName,
          email: formData.studentEmail,
          studentId: formData.studentId,
          year: formData.studentYear,
          lastSemesterGrade: formData.lastSemesterGrade,
          major: formData.studentMajor,
          address: {
            house: formData.homeHouse,
            moo: formData.homeMoo,
            soi: formData.homeSoi,
            road: formData.homeRoad,
            tambon: formData.homeTambon,
            amphur: formData.homeAmphur,
            province: formData.homeProvince,
            postal: formData.homePostal
          },
          phone: formData.studentPhone
        },
        companyAddress: {
          house: formData.companyHouse,
          moo: formData.companyMoo,
          soi: formData.companySoi,
          road: formData.companyRoad,
          tambon: formData.companyTambon,
          amphur: formData.companyAmphur,
          province: formData.companyProvince,
          postal: formData.companyPostal,
          detail: formData.address,
        },
        contactPerson: formData.supervisor,
        contactPosition: formData.supervisorPosition,
        contactEmail: formData.supervisorEmail,
        contactPhone: formData.supervisorPhone,
        internshipTerm: formData.internshipTerm,
        internshipType: internshipType || 'internship',
        description: formData.jobDescription,
        skills: formData.skills,
        studentPhoto: photoData ? { name: studentPhoto.name, dataUrl: photoData } : null
      };

      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const formattedDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

      let newStatus = 'รออาจารย์ที่ปรึกษาอนุมัติ';
      if (id && existingStatus && !['ไม่อนุมัติ (อาจารย์)', 'ไม่อนุมัติ (Admin)', 'ปฏิเสธ'].includes(existingStatus)) {
        newStatus = existingStatus;
      }

      const requestPayload = {
        studentId: formData.studentId || user.student_code || user.username || 'N/A',
        studentName: formData.studentName || user.full_name || user.name || 'Student',
        department: formData.studentMajor || user.major || '',
        company: formData.companyName,
        position: formData.position,
        submittedDate: formattedDate,
        status: newStatus,
        details,
      };

      if (id) {
        await api.put(`/requests/${id}`, requestPayload);
      } else {
        await api.post('/requests', requestPayload);
      }

      // Update avatar in localStorage if photo is an image
      if (studentPhoto && studentPhoto.type.startsWith('image/') && photoData) {
        try {
          const latestUser = { ...user, avatar: photoData };
          localStorage.setItem('user', JSON.stringify(latestUser));
        } catch (err) {
          console.error("Failed to update user avatar", err);
        }
      }

      if (id) {
        alert('แก้ไขคำร้องและบันทึกการเปลี่ยนแปลงสำเร็จ!');
      } else {
        alert('ยื่นคำร้องสำเร็จ! รอการอนุมัติจากอาจารย์ที่ปรึกษา');
      }
      navigate('/dashboard/my-requests');
    } catch (error) {
      console.error('Error submitting request:', error);
      alert('เกิดข้อผิดพลาดในการยื่นคำร้อง: ' + (error.response?.data?.message || error.message));
    } finally {
      setSubmitting(false);
    }
  };

  // แยกที่อยู่ไทยจากข้อความยาวก้อนเดียว → house/moo/tambon/amphur/province/postal/detail
  const parseThaiAddressText = (rawText) => {
    const result = { house: '', moo: '', soi: '', road: '', tambon: '', amphur: '', province: '', postal: '', detail: '' };
    let rest = ` ${String(rawText || '').replace(/\s+/g, ' ').trim()} `;
    if (rest.trim() === '') return result;

    const cut = (re) => {
      const m = rest.match(re);
      if (!m) return '';
      rest = rest.replace(m[0], ' ');
      return (m[1] || '').trim();
    };

    result.postal = cut(/\s(\d{5})(?=\s|$)/) || cut(/(\d{5})(?=\s*$)/);
    result.moo = cut(/(?:หมู่(?:ที่)?|หมู่บ้าน|ม\.)\s*(\d{1,3})/);
    result.tambon = cut(/(?:ตำบล|ต\.|แขวง)\s*([ก-๙A-Za-z]+)/);
    result.amphur = cut(/(?:อำเภอ|อ\.|เขต)\s*([ก-๙A-Za-z]+)/);
    result.road = cut(/(?:ถนน|ถ\.)\s*([ก-๙A-Za-z0-9.-]+)/);
    result.soi = cut(/(?:ซอย|ตรอก|ซ\.)\s*([ก-๙A-Za-z0-9.-]+(?:\s*\d+)?)/);

    // จังหวัด: เทียบชื่อจริงจากฐานข้อมูลก่อน (แม่นสุด) แล้วค่อย fallback รูปแบบ "จ./จังหวัด"
    const provinces = getProvinces();
    const foundProvince = provinces.find((p) => p && rest.includes(p));
    if (foundProvince) {
      result.province = foundProvince;
      rest = rest.replace(foundProvince, ' ');
    } else {
      result.province = cut(/(?:จังหวัด|จ\.)\s*([ก-๙A-Za-z]+)/);
    }

    // ล้าง marker ที่เหลือ + คำนำ "เลขที่"
    rest = rest.replace(/(?:จังหวัด|จ\.|เลขที่)\s*/g, ' ').replace(/\s+/g, ' ').trim();

    // เลขที่/อาคาร = token แรกที่ขึ้นต้นด้วยตัวเลข (เช่น 123, 99/9) ส่วนที่เหลือคือรายละเอียดเพิ่มเติม (ซอย/ถนน/ตึก/ชั้น)
    const parts = rest.split(' ').filter(Boolean);
    if (parts.length > 0 && /^\d/.test(parts[0])) {
      result.house = parts[0];
      result.detail = parts.slice(1).join(' ');
    } else {
      result.detail = rest;
    }
    return result;
  };

  const normalizeCompanyAddress = (rawAddress) => {
    if (!rawAddress) return { detail: '', fullText: '' };
    if (typeof rawAddress === 'string') {
      const parsed = parseThaiAddressText(rawAddress);
      return { ...parsed, fullText: rawAddress };
    }
    if (typeof rawAddress === 'object') {
      const formatted = {
        house: rawAddress.house || rawAddress.no || '',
        moo: rawAddress.moo || rawAddress.village || '',
        soi: rawAddress.soi || '',
        road: rawAddress.road || '',
        tambon: rawAddress.tambon || rawAddress.subdistrict || '',
        amphur: rawAddress.amphur || rawAddress.district || '',
        province: rawAddress.province || rawAddress.city || '',
        postal: rawAddress.postal || rawAddress.zip || '',
        detail: rawAddress.detail || rawAddress.description || '',
      };
      const fullText = [
        formatted.house,
        formatted.moo && `หมู่ ${formatted.moo}`,
        formatted.soi && (/^(ซอย|ตรอก|ซ\.)/.test(formatted.soi) ? formatted.soi : `ซ.${formatted.soi}`),
        formatted.road && (/^ถนน|^ถ\./.test(formatted.road) ? formatted.road : `ถ.${formatted.road}`),
        formatted.tambon && `ต.${formatted.tambon}`,
        formatted.amphur && `อ.${formatted.amphur}`,
        formatted.province && `จ.${formatted.province}`,
        formatted.postal && `รหัส ${formatted.postal}`,
        formatted.detail,
      ]
        .filter(Boolean)
        .join(' ');
      return { ...formatted, fullText };
    }
    return { detail: '', fullText: '' };
  };

  const loadRecommendedCompanies = async () => {
    setRecommendedLoading(true);
    setRecommendedError('');
    try {
      const res = await api.get('/public/companies');
      setRecommendedCompanies(res.data.data || []);
    } catch {
      setRecommendedError('ไม่สามารถโหลดข้อมูลสถานประกอบการแนะนำได้');
    } finally {
      setRecommendedLoading(false);
    }
  };

  const handleOpenCompanyPicker = () => {
    setCompanyPickerOpen(true);
    if (!recommendedCompanies.length && !recommendedLoading) {
      loadRecommendedCompanies();
    }
  };

  const handleCloseCompanyPicker = () => {
    setCompanyPickerOpen(false);
    setCompanySearch('');
    setFocusedCompany(null);
  };

  const filteredRecommendedCompanies = useMemo(() => {
    const keyword = companySearch.trim().toLowerCase();
    if (!keyword) return recommendedCompanies;
    return recommendedCompanies.filter((company) => {
      const fields = [company.name, company.businessType, company.address, company.contactPerson]
        .filter(Boolean)
        .map((value) => String(value).toLowerCase());
      return fields.some((field) => field.includes(keyword));
    });
  }, [companySearch, recommendedCompanies]);

  const applyRecommendedCompany = (company) => {
    if (!company) return;
    const normalized = normalizeCompanyAddress(company.address);
    const prov = normalized.province || company.province || '';
    const amph = normalized.amphur || '';
    const tamb = normalized.tambon || '';
    const post = normalized.postal || getZipcode(prov, amph, tamb) || '';

    setFormData((prev) => ({
      ...prev,
      companyName: company.name || prev.companyName,
      companyHouse: normalized.house ?? '',
      companyMoo: normalized.moo ?? '',
      companySoi: normalized.soi ?? '',
      companyRoad: normalized.road ?? '',
      companyTambon: tamb,
      companyAmphur: amph,
      companyProvince: prov,
      companyPostal: post,
      // ช่อง "รายละเอียดที่อยู่เพิ่มเติม" เก็บเฉพาะส่วนที่แยกไม่ได้ (ซอย/ถนน/ตึก/ชั้น) — ห้ามเทข้อความที่อยู่ทั้งก้อนลงช่องนี้
      address: normalized.detail || '',
      supervisor: company.contactPerson || company.contact_person || '',
      supervisorPosition: company.contactPosition || company.contact_position || prev.supervisorPosition || '',
      supervisorPhone: company.phone || company.contactPhone || company.contact_phone || '',
      supervisorEmail: company.email || company.contactEmail || company.contact_email || prev.supervisorEmail || '',
    }));
    handleCloseCompanyPicker();
  };

  useEffect(() => {
    if (companyPickerOpen) {
      previousOverflow.current = {
        body: document.body.style.overflow,
        html: document.documentElement.style.overflow,
      };
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else if (previousOverflow.current.body !== null || previousOverflow.current.html !== null) {
      document.body.style.overflow = previousOverflow.current.body ?? '';
      document.documentElement.style.overflow = previousOverflow.current.html ?? '';
      previousOverflow.current = { body: null, html: null };
    }

    return () => {
      document.body.style.overflow = previousOverflow.current.body ?? '';
      document.documentElement.style.overflow = previousOverflow.current.html ?? '';
      previousOverflow.current = { body: null, html: null };
    };
  }, [companyPickerOpen]);

  return (
    <>

      <main className="dashboard-main bg-[var(--coop-surface-nested)] min-h-dvh">
        <div className="w-full max-w-7xl mx-auto">
        <div className="unified-card w-full">
          <StudentPageHeader
            icon={FileCheck}
            title={id ? (isReadOnly ? 'รายละเอียดคำร้องฝึกงาน (โหมดอ่านอย่างเดียว)' : 'แก้ไขคำร้องฝึกงานวิชาชีพ') : 'ยื่นคำร้องฝึกงานวิชาชีพ'}
            subtitle={id ? (isReadOnly ? 'คำร้องนี้ได้รับการอนุมัติแล้ว อยู่ในโหมดอ่านอย่างเดียว' : 'แก้ไขข้อมูลและบันทึกการเปลี่ยนแปลงคำร้อง') : 'กรุณากรอกข้อมูลให้ครบถ้วนและถูกต้อง'}
          />

          {/* Read Only Mode Banner */}
          {isReadOnly && (
            <Box
              sx={{
                mb: 3,
                p: 2.5,
                borderRadius: '16px',
                bgcolor: 'var(--coop-surface-nested)',
                border: '1px solid var(--coop-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <StatusBadge status={existingStatus} />
                <Typography variant="body2" sx={{ color: 'var(--coop-text-secondary)', fontWeight: 600 }}>
                  คำร้องนี้ได้รับการอนุมัติหรืออยู่ระหว่างดำเนินการฝึกงานแล้ว จึงอยู่ในโหมดอ่านอย่างเดียว (View Only) ไม่สามารถแก้ไขข้อมูลได้
                </Typography>
              </Box>
              <Button
                variant="outlined"
                size="small"
                onClick={() => navigate('/dashboard')}
                sx={{ borderColor: 'var(--coop-border)', color: 'var(--coop-text)', borderRadius: '10px' }}
              >
                กลับไปหน้าแดชบอร์ด
              </Button>
            </Box>
          )}

          {/* Modal for existing request */}
          {hasExistingRequest && !id && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm"
              style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 9999,
                padding: '16px',
              }}
            >
              <div
                className="max-w-md w-full bg-[var(--coop-modal-bg)] rounded-[28px] border border-[var(--coop-border)] shadow-[var(--coop-shadow-lg)] p-7 text-center relative"
                style={{
                  animation: 'modalSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                {/* 2. ไอคอนแจ้งเตือนด้านบน */}
                <div
                  className="w-14 h-14 bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)] rounded-2xl flex items-center justify-center mx-auto mb-4"
                >
                  <ExclamationTriangleIcon style={{ width: 28, height: 28 }} className="w-7 h-7" />
                </div>

                <h3 className="text-xl sm:text-2xl font-extrabold text-[var(--coop-text)] mb-2 leading-tight">
                  {existingActiveRequest && isStudentEditableStatus(existingActiveRequest.status)
                    ? 'มีคำร้องที่อยู่ระหว่างการตรวจสอบ'
                    : 'ไม่สามารถยื่นคำร้องใหม่ได้'}
                </h3>

                <p className="text-sm text-[var(--coop-muted)] leading-relaxed max-w-sm mx-auto mb-6">
                  {existingActiveRequest && isStudentEditableStatus(existingActiveRequest.status) ? (
                    <>
                      คุณมีคำร้องสถานะ &quot;{existingActiveRequest.status}&quot; ที่ยังไม่ได้รับการอนุมัติ <br />
                      คุณสามารถแก้ไขข้อมูลคำร้องนี้ได้โดยตรง หรือดูสถานะในระบบ
                    </>
                  ) : (
                    <>
                      คุณมีคำร้องที่ได้รับการอนุมัติหรืออยู่ระหว่างดำเนินการแล้ว <br />
                      ระบบจำกัดการยื่นคำร้อง 1 รายการต่อ 1 บัญชีเท่านั้น
                    </>
                  )}
                </p>

                {/* 3. การจัดเรียงและโทนสีของปุ่มกด (Button Layout) */}
                <div className="flex flex-col gap-2.5 w-full">
                  {/* ปุ่มหลัก: ดูสถานะคำร้อง */}
                  <button
                    type="button"
                    onClick={() => navigate('/dashboard/my-requests')}
                    className="w-full bg-violet-600 hover:bg-violet-700 text-white font-semibold py-2.5 px-4 rounded-xl shadow-xs transition flex items-center justify-center cursor-pointer border-none outline-none"
                    style={{ backgroundColor: '#7c3aed', color: '#ffffff', border: 'none' }}
                  >
                    ดูสถานะคำร้อง
                  </button>

                  {/* ปุ่มรอง: แก้ไขคำร้องนี้ */}
                  {existingActiveRequest && isStudentEditableStatus(existingActiveRequest.status) && (
                    <button
                      type="button"
                      onClick={() => navigate(`/dashboard/edit-request/${existingActiveRequest.id}`)}
                      className="w-full bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-surface-hover)] text-[var(--coop-primary)] font-semibold py-2.5 px-4 rounded-xl border border-[var(--coop-primary-soft-border)] transition flex items-center justify-center cursor-pointer outline-none"
                    >
                      แก้ไขคำร้องนี้
                    </button>
                  )}

                  {/* ปุ่มทางเลือก: กลับหน้าหลัก */}
                  <button
                    type="button"
                    onClick={() => navigate('/dashboard')}
                    className="w-full border border-[var(--coop-border)] text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] font-medium py-2.5 px-4 rounded-xl transition flex items-center justify-center cursor-pointer outline-none bg-[var(--coop-surface)]"
                  >
                    กลับหน้าหลัก
                  </button>
                </div>
              </div>
            </div>
          )}
          
          {/* การ์ดสีขาวมาตรฐานครอบ Stepper / การ์ดเลือกประเภท / ฟอร์ม */}
          <div className="w-full bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-sm p-4 sm:p-6 md:p-8">
          {initLoading ? (
            <LoadingBlock rows={4} variant="list" label="กำลังโหลดข้อมูลคำร้อง..." />
          ) : initError ? (
            <ErrorRetry message="ตรวจสอบสิทธิ์การยื่นคำร้องไม่สำเร็จ" onRetry={retryInit} />
          ) : step === 'select' && !hasExistingRequest ? (
            <section className="type-select" aria-labelledby="type-select-title">
              {/* แถบขั้นตอน */}
              <div className="type-steps" aria-label="ขั้นตอนการยื่นคำร้อง">
                <span className="type-step is-current"><span className="type-step-dot">1</span><span className="type-step-label">เลือกประเภท</span></span>
                <span className="type-step-line" aria-hidden="true" />
                <span className="type-step"><span className="type-step-dot">2</span><span className="type-step-label">กรอกข้อมูล</span></span>
                <span className="type-step-line" aria-hidden="true" />
                <span className="type-step"><span className="type-step-dot">3</span><span className="type-step-label">ส่งคำร้อง</span></span>
              </div>

              <div className="type-head">
                <h2 id="type-select-title" className="type-title">เลือกประเภทการฝึก</h2>
                <p className="type-sub">เลือกรูปแบบการฝึกก่อนกรอกคำร้อง ระบบจะจัดขั้นตอนและเอกสารให้ตรงกับประเภทที่เลือก</p>
              </div>

              <div className="type-grid" role="radiogroup" aria-label="ประเภทการฝึก">
                {INTERNSHIP_TYPES.map((t) => {
                  const selected = internshipType === t.value;
                  const TypeIcon = t.Icon;
                  if (t.comingSoon) {
                    // สหกิจศึกษา: ยังเปิดใช้งานไม่ได้ — แสดงแบบจางและไม่รับการคลิก พร้อม tooltip เมื่อชี้เมาส์
                    return (
                      <span key={t.value} className="relative group block">
                        <span className="pointer-events-none absolute -top-11 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-all duration-200 z-30">
                          <span className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#5b2e9e] bg-[#231142] px-3 py-1.5 text-xs font-medium text-white shadow-xl">
                            <Clock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                            <span>จะเปิดใช้งานเร็วๆ นี้ อยู่ในช่วงพัฒนา</span>
                          </span>
                          <span className="mx-auto -mt-1 block h-2 w-2 rotate-45 border-b border-r border-[#5b2e9e] bg-[#231142]" />
                        </span>
                        <span
                          role="radio"
                          aria-checked="false"
                          aria-disabled="true"
                          title="จะเปิดใช้งานเร็วๆ นี้ อยู่ในช่วงพัฒนา"
                          className="type-card is-disabled opacity-60 cursor-not-allowed bg-[var(--coop-surface-nested)] border-[var(--coop-border)] select-none"
                        >
                          <span className="type-card-top">
                            <span className="type-card-icon"><TypeIcon className="w-5 h-5" aria-hidden="true" /></span>
                            <span className="type-radio !border-[var(--coop-border)] !bg-[var(--coop-surface-nested)]" aria-hidden="true" />
                          </span>
                          <span className="type-badge bg-[var(--coop-surface-nested)] text-[var(--coop-muted)] border border-[var(--coop-border)]">{t.badge}</span>
                          <span className="type-card-title">{t.title}</span>
                          <span className="type-card-en">{t.subtitle}</span>
                          <span className="type-card-desc">{t.description}</span>
                          <span className="type-card-foot text-[var(--coop-muted)]">อยู่ระหว่างการพัฒนา</span>
                        </span>
                      </span>
                    );
                  }
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setInternshipType(t.value)}
                      className={`type-card ${selected ? 'is-selected' : ''}`}
                    >
                      <span className="type-card-top">
                        <span className="type-card-icon"><TypeIcon className="w-5 h-5" aria-hidden="true" /></span>
                        <span className={`type-radio ${selected ? 'is-on' : ''}`} aria-hidden="true">
                          {selected && <CheckCircle2 className="w-4 h-4" />}
                        </span>
                      </span>
                      <span className={`type-badge ${t.badgeClass}`}>{t.badge}</span>
                      <span className="type-card-title">{t.title}</span>
                      <span className="type-card-en">{t.subtitle}</span>
                      <span className="type-card-desc">{t.description}</span>
                      <span className="type-card-foot">
                        {selected ? 'เลือกแล้ว' : 'แตะเพื่อเลือก'}
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="type-actions">
                <p className="type-hint">
                  {internshipType ? 'พร้อมดำเนินการต่อ' : 'กรุณาเลือกประเภทการฝึกก่อนดำเนินการต่อ'}
                </p>
                <button
                  type="button"
                  disabled={!internshipType || INTERNSHIP_TYPES.some((x) => x.value === internshipType && x.comingSoon)}
                  onClick={() => { setStep('form'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="type-continue"
                >
                  ดำเนินการต่อ
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </section>
          ) : (
          <>
          {/* ประเภทการฝึก: Dropdown เปลี่ยนค่าได้ทันที */}
          {internshipType && (
            <div className="w-full mb-6">
              <label htmlFor="internshipTypeSelect" className="block text-xs font-bold text-[var(--coop-text-secondary)] mb-1.5">
                ประเภทการฝึกประสบการณ์วิชาชีพ
              </label>
              <div className="relative">
                <select
                  id="internshipTypeSelect"
                  value={internshipType}
                  onChange={(e) => setInternshipType(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full h-11 pl-4 pr-9 text-xs sm:text-sm font-medium text-[var(--coop-text)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl appearance-none focus:outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-600/10 transition-all cursor-pointer shadow-sm disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <option value="internship">การฝึกงานทั่วไป (300 ชม.)</option>
                  <option value="cwie" disabled>สหกิจศึกษา CWIE (เร็วๆ นี้)</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-[var(--coop-muted)]">
                  <ChevronDown className="w-4 h-4 text-[var(--coop-primary)]" aria-hidden="true" />
                </div>
              </div>
            </div>
          )}
          <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="w-full flex flex-col gap-8 request-form">
            <nav className="wiz-steps" aria-label="ขั้นตอนการกรอกคำร้อง">
              {WIZARD_STEPS.map((st, idx) => {
                const n = idx + 1;
                const state = n === wizardStep ? 'is-current' : n < wizardStep ? 'is-done' : 'is-todo';
                return (
                  <Fragment key={st.key}>
                    {idx > 0 && <span className={`wiz-line ${n <= wizardStep ? 'is-done' : ''}`} aria-hidden="true" />}
                    <button
                      type="button"
                      className={`wiz-step ${state}`}
                      onClick={() => goToStep(n)}
                      disabled={n > maxStep}
                      aria-current={n === wizardStep ? 'step' : undefined}
                    >
                      <span className="wiz-dot">{n < wizardStep ? <Check className="w-4 h-4" aria-hidden="true" /> : n}</span>
                      <span className="wiz-label">{st.label}</span>
                    </button>
                  </Fragment>
                );
              })}
            </nav>
            <div className="wiz-mobile-banner">ขั้นตอนที่ {wizardStep} จาก {WIZARD_STEPS.length}: {WIZARD_STEPS[wizardStep - 1].label}</div>
            <fieldset disabled={isReadOnly} style={{ border: 'none', padding: 0, margin: 0 }} className="flex flex-col gap-8 space-y-8">
              
              {wizardStep === 1 && (
                <>
              {/* Section 1: ข้อมูลส่วนตัวนักศึกษา */}
              <div className="flex flex-col gap-5">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--coop-border)]">
                  <div className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--coop-text)] m-0">ข้อมูลส่วนตัวนักศึกษา</h2>
                </div>

                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="studentTitle" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">คำนำหน้า</label>
                      <TextField select fullWidth id="studentTitle" name="studentTitle" value={formData.studentTitle} onChange={handleChange} size="small">
                        <MenuItem value="">-- เลือก --</MenuItem>
                        <MenuItem value="นาย">นาย</MenuItem>
                        <MenuItem value="นาง">นาง</MenuItem>
                        <MenuItem value="นางสาว">นางสาว</MenuItem>
                      </TextField>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="studentName" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ชื่อ-นามสกุล</label>
                      <TextField fullWidth size="small" type="text" id="studentName" name="studentName" value={formData.studentName} onChange={handleChange} placeholder="ชื่อ-นามสกุล" disabled={true} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="studentId" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">รหัสนักศึกษา</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="studentId"
                        name="studentId"
                        value={formData.studentId}
                        onChange={handleChange}
                        placeholder="รหัสนักศึกษา"
                        inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 13 }}
                        disabled={true}
                      />
                    </div>
                    <div>
                      <label htmlFor="studentYear" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ปีการศึกษา/ชั้นปี</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="studentYear"
                        name="studentYear"
                        value={formData.studentYear}
                        onChange={handleChange}
                        placeholder="ชั้นปี เช่น 4"
                        inputProps={{ maxLength: 10 }}
                        disabled={true}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="lastSemesterGrade" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">เกรดเฉลี่ยเทอมล่าสุด</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="lastSemesterGrade"
                        name="lastSemesterGrade"
                        value={formData.lastSemesterGrade}
                        onChange={handleChange}
                        placeholder="เช่น 3.50"
                        inputProps={{ inputMode: 'decimal', pattern: '^([0-3](\\.[0-9]{0,2})?|4(\\.0{0,2})?)?$' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="studentMajor" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">สาขา</label>
                      <TextField select fullWidth size="small" id="studentMajor" name="studentMajor" value={formData.studentMajor} onChange={handleChange} disabled={true}>
                        <MenuItem value="">เลือกสาขา</MenuItem>
                        {departmentOptions.map((dept) => (
                          <MenuItem key={dept} value={dept}>{dept}</MenuItem>
                        ))}
                      </TextField>
                    </div>
                  </div>

                  {/* Home Address (ที่อยู่ตามบัตรประชาชน) */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ที่อยู่ตามบัตรประชาชน</label>
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        <TextField fullWidth size="small" type="text" id="homeHouse" name="homeHouse" value={formData.homeHouse} onChange={handleChange} placeholder="บ้านเลขที่" />
                        <TextField fullWidth size="small" type="text" id="homeMoo" name="homeMoo" value={formData.homeMoo} onChange={handleChange} placeholder="หมู่" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        <TextField fullWidth size="small" type="text" id="homeSoi" name="homeSoi" value={formData.homeSoi} onChange={handleChange} placeholder="ซอย / ตรอก (เช่น ซอยสุขุมวิท 21)" />
                        <TextField fullWidth size="small" type="text" id="homeRoad" name="homeRoad" value={formData.homeRoad} onChange={handleChange} placeholder="ถนน (เช่น ถนนอุบล ถนนวิภาวดีรังสิต)" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {useManualAddress ? (
                          <>
                            <TextField fullWidth size="small" type="text" id="homeProvince" name="homeProvince" value={formData.homeProvince} onChange={handleChange} placeholder="จังหวัด" />
                            <TextField fullWidth size="small" type="text" id="homeAmphur" name="homeAmphur" value={formData.homeAmphur} onChange={handleChange} placeholder="อำเภอ" />
                          </>
                        ) : (
                          <>
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={provinceOptions}
                              value={formData.homeProvince || null}
                              onChange={(_, value) => handleProvinceChange(value)}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder="เลือกหรือพิมพ์จังหวัด"
                                />
                              )}
                            />
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={homeAmphurOptions}
                              value={formData.homeAmphur || null}
                              onChange={(_, value) => handleAmphureChange(value)}
                              disabled={!formData.homeProvince}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder={formData.homeProvince === 'กรุงเทพมหานคร' ? 'เลือกหรือพิมพ์เขต' : 'เลือกหรือพิมพ์อำเภอ'}
                                />
                              )}
                            />
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {useManualAddress ? (
                          <>
                            <TextField fullWidth size="small" type="text" id="homeTambon" name="homeTambon" value={formData.homeTambon} onChange={handleChange} placeholder="ตำบล" />
                            <TextField
                              fullWidth
                              size="small"
                              type="text"
                              id="homePostal"
                              name="homePostal"
                              value={formData.homePostal}
                              onChange={handleChange}
                              placeholder="รหัสไปรษณีย์"
                              inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 5 }}
                            />
                          </>
                        ) : (
                          <>
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={homeTambonOptions.map((t) => t.district)}
                              value={formData.homeTambon || null}
                              onChange={(_, value) => handleTambonChange(value)}
                              disabled={!formData.homeAmphur}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder={formData.homeProvince === 'กรุงเทพมหานคร' ? 'เลือกหรือพิมพ์แขวง' : 'เลือกหรือพิมพ์ตำบล'}
                                />
                              )}
                            />
                            <TextField
                              fullWidth
                              size="small"
                              type="text"
                              id="homePostal"
                              name="homePostal"
                              value={formData.homePostal}
                              onChange={handleChange}
                              placeholder="รหัสไปรษณีย์"
                              InputProps={{ readOnly: true }}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="studentPhone" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">เบอร์โทรศัพท์</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="studentPhone"
                        name="studentPhone"
                        value={formData.studentPhone}
                        onChange={handleChange}
                        placeholder="เช่น 094xxxxxxx หรือ 02-345-6789"
                        inputProps={{ inputMode: 'tel', maxLength: 20 }}
                      />
                    </div>
                    <div>
                      <label htmlFor="studentEmail" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">อีเมลล์</label>
                      <TextField fullWidth size="small" type="email" id="studentEmail" name="studentEmail" value={formData.studentEmail} onChange={handleChange} placeholder="student@university.ac.th" />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="studentPhoto" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">อัพโหลดรูปถ่ายนักศึกษา (JPG/PNG หรือ PDF)</label>
                    <div className="relative rounded-xl border border-dashed border-[var(--coop-border)] bg-[var(--coop-surface-nested)] hover:bg-[var(--coop-primary-soft)] hover:border-[var(--coop-primary-soft-border)] transition py-6 px-4 flex flex-col items-center justify-center text-center cursor-pointer">
                      <input
                        type="file"
                        id="studentPhoto"
                        name="studentPhoto"
                        accept="image/png, image/jpeg, application/pdf"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      />
                      <div className="flex items-center gap-2 text-xs font-medium text-[var(--coop-text-secondary)]">
                        <Upload className="w-4 h-4 text-[var(--coop-primary)]" />
                        <span>คลิกเพื่อเลือกไฟล์รูปถ่าย</span>
                      </div>
                      <span className="text-[11px] text-[var(--coop-muted)] mt-1">รองรับไฟล์ PNG, JPG หรือ PDF (ไม่เกิน 5MB)</span>
                    </div>
                    {studentPhoto && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] px-2.5 py-1.5 rounded-lg border border-[var(--coop-primary-soft-border)]">
                        <FileCheck className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">ไฟล์ที่เลือก: {studentPhoto.name}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

                </>
              )}

              {wizardStep === 2 && (
                <>
              {/* Section 2: ข้อมูลสถานประกอบการ */}
              <div className="flex flex-col gap-5 pt-2">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--coop-border)] flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-[var(--coop-text)] m-0">ข้อมูลสถานประกอบการ</h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCompanyPicker}
                    disabled={hasExistingRequest}
                    className="rec-trigger px-3.5 py-2 rounded-xl font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Search className="w-3.5 h-3.5" />
                    เลือกจากรายการแนะนำ
                  </button>
                </div>
                
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="companyName" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ชื่อบริษัท/องค์กร *</label>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={recommendedCompanies}
                        getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                        filterOptions={(options, state) => {
                          const keyword = state.inputValue.trim().toLowerCase();
                          const filtered = keyword
                            ? options.filter((c) => [c.name, c.businessType, c.province, c.positions]
                                .some((f) => f && String(f).toLowerCase().includes(keyword)))
                            : options;
                          // ไม่เจอในระบบ → เสนอ "ใช้ชื่อนี้ (เพิ่มใหม่)"
                          if (keyword && !options.some((c) => String(c.name).trim() === state.inputValue.trim())) {
                            filtered.push({ id: '__new__', name: state.inputValue.trim(), isNew: true });
                          }
                          return filtered;
                        }}
                        inputValue={formData.companyName}
                        onInputChange={(e, value, reason) => {
                          if (reason === 'input' || reason === 'clear') {
                            setFormData((prev) => ({ ...prev, companyName: value }));
                          }
                        }}
                        onChange={(e, option) => {
                          if (option && typeof option === 'object' && !option.isNew) {
                            applyRecommendedCompany(option);
                          }
                        }}
                        onOpen={() => {
                          if (!recommendedCompanies.length && !recommendedLoading) loadRecommendedCompanies();
                        }}
                        loading={recommendedLoading}
                        disabled={hasExistingRequest}
                        renderOption={(props, option) => (
                          <li {...props} key={option.id}>
                            {option.isNew ? (
                              <span className="text-[var(--coop-primary)] font-semibold text-sm">ใช้ชื่อนี้ (เพิ่มใหม่): {option.name}</span>
                            ) : (
                              <div className="flex flex-col">
                                <span className="text-sm font-semibold text-[var(--coop-text)]">{option.name}</span>
                                <span className="text-xs text-[var(--coop-muted)]">
                                  {[option.businessType, option.province].filter(Boolean).join(' • ')}
                                </span>
                              </div>
                            )}
                          </li>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            id="companyName"
                            name="companyName"
                            placeholder="พิมพ์ชื่อบริษัทเพื่อค้นหา เช่น บริษัท ABC จำกัด"
                            required
                          />
                        )}
                      />
                    </div>

                    <div>
                      <label htmlFor="position" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ตำแหน่งที่ฝึกงาน *</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="position"
                        name="position"
                        value={formData.position}
                        onChange={handleChange}
                        placeholder="เช่น Web Developer"
                        required
                      />
                    </div>
                  </div>

                  {/* Company Address Fields */}
                  <div className="space-y-2">
                    <label htmlFor="companyAddress" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ที่อยู่สถานประกอบการ *</label>
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        <TextField fullWidth size="small" type="text" id="companyHouse" name="companyHouse" value={formData.companyHouse} onChange={handleChange} placeholder="เลขที่ตั้ง / อาคาร" required />
                        <TextField fullWidth size="small" type="text" id="companyMoo" name="companyMoo" value={formData.companyMoo} onChange={handleChange} placeholder="หมู่" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        <TextField fullWidth size="small" type="text" id="companySoi" name="companySoi" value={formData.companySoi} onChange={handleChange} placeholder="ซอย / ตรอก (เช่น ซอยสุขุมวิท 21)" />
                        <TextField fullWidth size="small" type="text" id="companyRoad" name="companyRoad" value={formData.companyRoad} onChange={handleChange} placeholder="ถนน (เช่น ถนนอุบล ถนนวิภาวดีรังสิต)" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {useManualCompanyAddress ? (
                          <>
                            <TextField fullWidth size="small" type="text" id="companyProvince" name="companyProvince" value={formData.companyProvince} onChange={handleChange} placeholder="จังหวัด" required />
                            <TextField fullWidth size="small" type="text" id="companyAmphur" name="companyAmphur" value={formData.companyAmphur} onChange={handleChange} placeholder="อำเภอ" required />
                          </>
                        ) : (
                          <>
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={provinceOptions}
                              value={formData.companyProvince || null}
                              onChange={(_, value) => handleCompanyProvinceChange(value)}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder="เลือกหรือพิมพ์จังหวัด"
                                  required
                                />
                              )}
                            />
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={companyAmphurOptions}
                              value={formData.companyAmphur || null}
                              onChange={(_, value) => handleCompanyAmphureChange(value)}
                              disabled={!formData.companyProvince}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder={formData.companyProvince === 'กรุงเทพมหานคร' ? 'เลือกหรือพิมพ์เขต' : 'เลือกหรือพิมพ์อำเภอ'}
                                  required
                                />
                              )}
                            />
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                        {useManualCompanyAddress ? (
                          <>
                            <TextField fullWidth size="small" type="text" id="companyTambon" name="companyTambon" value={formData.companyTambon} onChange={handleChange} placeholder="ตำบล" required />
                            <TextField
                              fullWidth
                              size="small"
                              type="text"
                              id="companyPostal"
                              name="companyPostal"
                              value={formData.companyPostal}
                              onChange={handleChange}
                              placeholder="รหัสไปรษณีย์"
                              inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 5 }}
                              required
                            />
                          </>
                        ) : (
                          <>
                            <Autocomplete
                              fullWidth
                              size="small"
                              options={companyTambonOptions.map((t) => t.district)}
                              value={formData.companyTambon || null}
                              onChange={(_, value) => handleCompanyTambonChange(value)}
                              disabled={!formData.companyAmphur}
                              autoHighlight
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  placeholder={formData.companyProvince === 'กรุงเทพมหานคร' ? 'เลือกหรือพิมพ์แขวง' : 'เลือกหรือพิมพ์ตำบล'}
                                  required
                                />
                              )}
                            />
                            <TextField
                              fullWidth
                              size="small"
                              type="text"
                              id="companyPostal"
                              name="companyPostal"
                              value={formData.companyPostal}
                              onChange={handleChange}
                              placeholder="รหัสไปรษณีย์"
                              InputProps={{ readOnly: true }}
                              required
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="address" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">รายละเอียดที่อยู่เพิ่มเติม</label>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      id="address"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      placeholder="รายละเอียดเพิ่มเติม (เช่น ชื่ออาคาร, ชั้น, จุดสังเกต)"
                      rows={2}
                    />
                  </div>

                  <div>
                    <label htmlFor="internshipTerm" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ภาคการศึกษาที่ประสงค์ฝึกงาน</label>
                    <TextField
                      fullWidth
                      size="small"
                      select
                      id="internshipTerm"
                      name="internshipTerm"
                      value={formData.internshipTerm}
                      onChange={handleChange}
                    >
                      <MenuItem value="">-- เลือกภาคการศึกษา (ถ้ามี) --</MenuItem>
                      <MenuItem value="term1">ภาคการศึกษาที่ 1</MenuItem>
                      <MenuItem value="term2">ภาคการศึกษาที่ 2</MenuItem>
                      <MenuItem value="summer">ภาคฤดูร้อน</MenuItem>
                    </TextField>
                    {selectedRound && (
                      <div className="mt-2.5 p-3.5 bg-[var(--coop-success-bg)] rounded-xl border border-[var(--coop-success-border)] text-xs text-[var(--coop-success)] flex items-start gap-2">
                        <CalendarDays className="w-4 h-4 text-[var(--coop-success)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{selectedRound.title}:</strong> ฝึกงาน {formatRoundDate(selectedRound.startDate)} - {formatRoundDate(selectedRound.endDate)}
                          {selectedRound.note && <span className="block mt-0.5 text-[var(--coop-success)]">{selectedRound.note}</span>}
                        </span>
                      </div>
                    )}
                    <div className="mt-2.5 p-3.5 bg-[var(--coop-primary-soft)] rounded-xl border border-[var(--coop-primary-soft-border)] text-xs text-[var(--coop-primary)] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[var(--coop-primary)] shrink-0 mt-0.5" />
                      <span><strong>ช่วงฝึกงาน:</strong> ผู้ดูแลระบบ (Admin) จะเป็นผู้กดกำหนดวันฝึกงานจริง (วันเริ่ม - วันสิ้นสุด) หลังตรวจสอบคำร้อง</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: ข้อมูลหัวหน้าหน่วยงาน/ผู้ดูแล */}
              <div className="flex flex-col gap-5 pt-2">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--coop-border)]">
                  <div className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--coop-text)] m-0">ข้อมูลหัวหน้าหน่วยงาน / ผู้ดูแล</h2>
                </div>

                <div className="space-y-5">
                  <div>
                    <label htmlFor="supervisor" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ชื่อ-นามสกุล *</label>
                    <TextField
                      fullWidth
                      size="small"
                      type="text"
                      id="supervisor"
                      name="supervisor"
                      value={formData.supervisor}
                      onChange={handleChange}
                      placeholder="ชื่อ-นามสกุล ผู้ดูแลหรือหัวหน้าฝ่าย"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label htmlFor="supervisorPosition" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ตำแหน่ง</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="text"
                        id="supervisorPosition"
                        name="supervisorPosition"
                        value={formData.supervisorPosition}
                        onChange={handleChange}
                        placeholder="ตำแหน่งหัวหน้าหน่วยงาน"
                      />
                    </div>

                    <div>
                      <label htmlFor="supervisorEmail" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">อีเมลหัวหน้าหน่วยงาน</label>
                      <TextField
                        fullWidth
                        size="small"
                        type="email"
                        id="supervisorEmail"
                        name="supervisorEmail"
                        value={formData.supervisorEmail}
                        onChange={handleChange}
                        placeholder="supervisor@company.com"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="supervisorPhone" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">เบอร์โทรหัวหน้าหน่วยงาน</label>
                    <TextField
                      fullWidth
                      size="small"
                      type="text"
                      id="supervisorPhone"
                      name="supervisorPhone"
                      value={formData.supervisorPhone}
                      onChange={handleChange}
                      placeholder="เช่น 0812345678 หรือ 02-345-6789"
                      inputProps={{ inputMode: 'tel', maxLength: 20 }}
                    />
                  </div>
                </div>
              </div>

                </>
              )}

              {wizardStep === 3 && (
                <>
              {/* Section 4: รายละเอียดงานที่ฝึก */}
              <div className="flex flex-col gap-5 pt-2">
                <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--coop-border)]">
                  <div className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                    <Briefcase className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--coop-text)] m-0">รายละเอียดงานที่ฝึก</h2>
                </div>
                
                <div className="space-y-5">
                  <div>
                    <label htmlFor="jobDescription" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">รายละเอียดงาน *</label>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      id="jobDescription"
                      name="jobDescription"
                      value={formData.jobDescription}
                      onChange={handleChange}
                      placeholder="อธิบายลักษณะงานที่จะทำระหว่างฝึกงาน"
                      rows={4}
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="skills" className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">ทักษะที่คาดว่าจะได้รับ *</label>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      id="skills"
                      name="skills"
                      value={formData.skills}
                      onChange={handleChange}
                      placeholder="เช่น React, Node.js, Database Design"
                      rows={3}
                      required
                    />
                  </div>
                </div>
              </div>
                </>
              )}

              {wizardStep === 4 && (
                <div className="wiz-summary gap-6">
                  <div>
                    <h2 className="text-base font-bold text-[var(--coop-text)] m-0">ตรวจสอบข้อมูลก่อนยื่นคำร้อง</h2>
                    <p className="text-xs text-[var(--coop-muted)] mt-1 mb-0">ตรวจสอบข้อมูลทั้งหมดให้ถูกต้อง หากต้องการแก้ไขให้กดย้อนกลับ ข้อมูลที่กรอกไว้จะไม่หาย</p>
                  </div>

                  <SummaryGroup icon={GraduationCap} title="ประเภทการฝึก">
                    <SummaryItem label="ประเภทการฝึกประสบการณ์วิชาชีพ" value={(INTERNSHIP_TYPES.find((t) => t.value === (internshipType || 'internship')) || {}).title} />
                  </SummaryGroup>

                  <SummaryGroup icon={User} title="ข้อมูลนักศึกษา">
                    <SummaryItem label="ชื่อ-นามสกุล" value={`${formData.studentTitle || ''}${formData.studentName || ''}`.trim()} />
                    <SummaryItem label="รหัสนักศึกษา" value={formData.studentId} />
                    <SummaryItem label="ปีการศึกษา / ชั้นปี" value={formData.studentYear} />
                    <SummaryItem label="เกรดเฉลี่ยสะสม" value={formData.lastSemesterGrade} />
                    <SummaryItem label="สาขา" value={formData.studentMajor} />
                    <SummaryItem label="เบอร์โทรศัพท์" value={formData.studentPhone} />
                    <SummaryItem label="อีเมล" value={formData.studentEmail} />
                    <SummaryItem label="รูปถ่าย" value={studentPhoto ? studentPhoto.name : ''} />
                    <SummaryItem wide label="ที่อยู่ปัจจุบัน" value={formatAddress({
                      house: formData.homeHouse, moo: formData.homeMoo, soi: formData.homeSoi, road: formData.homeRoad,
                      tambon: formData.homeTambon, amphur: formData.homeAmphur, province: formData.homeProvince, postal: formData.homePostal,
                    })} />
                  </SummaryGroup>

                  <SummaryGroup icon={Building2} title="ข้อมูลสถานประกอบการและผู้ประสานงาน">
                    <SummaryItem label="สถานประกอบการ" value={formData.companyName} />
                    <SummaryItem label="ตำแหน่งที่ฝึก" value={formData.position} />
                    <SummaryItem label="ภาคการศึกษาที่ฝึก" value={TERM_LABELS[formData.internshipTerm]} />
                    <SummaryItem wide label="ที่อยู่สถานประกอบการ" value={[formData.address, formatAddress({
                      house: formData.companyHouse, moo: formData.companyMoo, soi: formData.companySoi, road: formData.companyRoad,
                      tambon: formData.companyTambon, amphur: formData.companyAmphur, province: formData.companyProvince, postal: formData.companyPostal,
                    })].filter((v) => v && v !== '-').join(' ')} />
                    <SummaryItem label="ผู้ประสานงาน" value={formData.supervisor} />
                    <SummaryItem label="ตำแหน่งผู้ประสานงาน" value={formData.supervisorPosition} />
                    <SummaryItem label="อีเมลผู้ประสานงาน" value={formData.supervisorEmail} />
                    <SummaryItem label="เบอร์โทรผู้ประสานงาน" value={formData.supervisorPhone} />
                  </SummaryGroup>

                  <SummaryGroup icon={Briefcase} title="รายละเอียดงานและทักษะ">
                    <SummaryItem wide pre label="รายละเอียดงาน" value={formData.jobDescription} />
                    <SummaryItem wide pre label="ทักษะที่คาดว่าจะได้รับ" value={formData.skills} />
                  </SummaryGroup>
                </div>
              )}

            </fieldset>

            {/* Bottom Actions: ย้อนกลับ / ถัดไป / ยืนยันและส่งคำร้อง */}
            <div className="wiz-actions">
              {wizardStep === 1 ? (
                <Link to="/dashboard" className="wiz-btn wiz-btn-secondary no-underline">
                  {isReadOnly ? 'กลับหน้าแดชบอร์ด' : 'ยกเลิก'}
                </Link>
              ) : (
                <button type="button" onClick={goBack} className="wiz-btn wiz-btn-secondary">
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  ย้อนกลับ
                </button>
              )}
              {isReadOnly ? (
                <div className="wiz-readonly">โหมดอ่านอย่างเดียว (อนุมัติแล้ว)</div>
              ) : wizardStep < WIZARD_STEPS.length ? (
                <button key="wiz-next" type="button" onClick={goNext} disabled={submitting} className="wiz-btn wiz-btn-primary">
                  ถัดไป
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button key="wiz-confirm" type="button" onClick={confirmAndSubmit} disabled={submitting} className="wiz-btn wiz-btn-success">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  {submitting ? 'กำลังดำเนินการ...' : (id ? 'บันทึกการแก้ไขคำร้อง' : 'ยืนยันการยื่นคำร้อง')}
                </button>
              )}
            </div>
          </form>
          </>
          )}
          </div>
        </div>
        </div>
      </main>

      {companyPickerOpen && createPortal(
        <div
          className="rec-backdrop fixed inset-0 z-[100] flex items-center justify-center p-4"
          onClick={handleCloseCompanyPicker}
        >
          <div
            className="rec-modal w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="rec-modal-head flex items-center justify-between gap-3 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="rec-modal-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="rec-modal-title text-lg font-bold m-0">เลือกสถานประกอบการแนะนำ</h3>
                  <p className="rec-modal-sub text-xs mt-0.5 m-0">เลือกจากรายชื่อที่รุ่นพี่เคยฝึกงานเพื่อกรอกข้อมูลอัตโนมัติ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseCompanyPicker}
                className="rec-modal-close p-2 rounded-full transition cursor-pointer border-none"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {recommendedLoading ? (
                <div className="flex justify-center py-14">
                  <div className="w-9 h-9 rounded-full border-4 border-[var(--coop-primary-soft-border)] border-t-purple-600 animate-spin" />
                </div>
              ) : recommendedError ? (
                <div className="rounded-2xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] px-4 py-6 text-center text-sm font-medium text-[var(--coop-danger)]">
                  {recommendedError}
                </div>
              ) : recommendedCompanies.length === 0 ? (
                <div className="text-center py-10">
                  <div className="w-16 h-16 rounded-2xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center text-purple-400 mb-3 mx-auto">
                    <Search className="w-7 h-7" />
                  </div>
                  <h4 className="text-base font-semibold text-[var(--coop-text)] m-0">ยังไม่มีข้อมูลสถานประกอบการแนะนำในขณะนี้</h4>
                  <p className="text-sm text-[var(--coop-muted)] mt-1 max-w-sm mx-auto leading-relaxed m-0">
                    คุณสามารถกรอกชื่อและที่อยู่ของสถานประกอบการได้โดยตรงในแบบฟอร์มด้านล่าง
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseCompanyPicker();
                      setTimeout(() => document.getElementById('companyName')?.focus(), 50);
                    }}
                    className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-sm font-medium py-2.5 px-5 rounded-xl shadow-md shadow-purple-500/20 hover:opacity-95 transition mt-5 cursor-pointer border-none"
                  >
                    กรอกข้อมูลบริษัทเอง
                  </button>
                </div>
              ) : (
                <>
                  {/* Search */}
                  <div className="relative mb-4">
                    <Search className="w-4 h-4 text-purple-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={companySearch}
                      onChange={(e) => setCompanySearch(e.target.value)}
                      placeholder="ค้นหาบริษัท / ประเภทธุรกิจ / ผู้ติดต่อ..."
                      className="rec-search w-full rounded-xl pl-11 pr-4 py-2.5 text-sm transition focus:outline-none"
                    />
                  </div>

                  {/* Company Cards */}
                  <div className="flex flex-col gap-2.5">
                    {filteredRecommendedCompanies.map((company, idx) => (
                      <div
                        key={`${company.name}-${idx}`}
                        onClick={() => applyRecommendedCompany(company)}
                        className="rec-card p-4 rounded-2xl transition cursor-pointer flex justify-between items-center group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="rec-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--coop-text)] group-hover:text-[var(--coop-primary)] transition-colors truncate">
                              {company.name}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--coop-muted)] mt-0.5">
                              {company.province && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3" /> {company.province}
                                </span>
                              )}
                              {company.businessType && <span className="truncate">• {company.businessType}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 ml-3">
                          {company.studentCount > 0 && (
                            <span className="inline-flex items-center gap-1 bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] px-2.5 py-1 rounded-full text-[10px] font-bold">
                              <Users className="w-3 h-3" /> {company.studentCount} คน
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setFocusedCompany(company); }}
                            className="text-[11px] font-semibold text-[var(--coop-muted)] hover:text-[var(--coop-primary)] bg-transparent border-none cursor-pointer transition-colors px-1"
                          >
                            รายละเอียด
                          </button>
                        </div>
                      </div>
                    ))}
                    {filteredRecommendedCompanies.length === 0 && (
                      <div className="text-center py-8 text-sm text-[var(--coop-muted)]">
                        ไม่พบข้อมูลตามคำค้นหา
                      </div>
                    )}
                  </div>

                  {/* Focused Company Detail */}
                  {focusedCompany && (
                    <div className="mt-4 rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-4">
                      <h4 className="m-0 text-sm font-bold text-[var(--coop-text)]">{focusedCompany.name}</h4>
                      <p className="m-0 mt-1.5 text-xs text-[var(--coop-muted)]">
                        ประเภทธุรกิจ: {focusedCompany.businessType || 'ไม่ระบุ'}
                      </p>
                      {focusedCompany.address && (
                        <p className="m-0 mt-1 text-xs text-[var(--coop-muted)]">
                          ที่อยู่: {typeof focusedCompany.address === 'string' ? focusedCompany.address : JSON.stringify(focusedCompany.address)}
                        </p>
                      )}
                      {focusedCompany.contactPerson && (
                        <p className="m-0 mt-1 text-xs text-[var(--coop-muted)]">
                          ผู้ประสานงาน: {focusedCompany.contactPerson}
                        </p>
                      )}
                      {(focusedCompany.phone || focusedCompany.contactPhone) && (
                        <p className="m-0 mt-1 text-xs text-[var(--coop-muted)]">
                          เบอร์โทรศัพท์: {focusedCompany.phone || focusedCompany.contactPhone}
                        </p>
                      )}
                      {(focusedCompany.email || focusedCompany.contactEmail) && (
                        <p className="m-0 mt-1 text-xs text-[var(--coop-muted)] break-all">
                          อีเมลติดต่อ: {focusedCompany.email || focusedCompany.contactEmail}
                        </p>
                      )}
                      <div className="mt-3 flex gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => applyRecommendedCompany(focusedCompany)}
                          className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-semibold py-2 px-4 rounded-xl shadow-sm hover:opacity-95 transition cursor-pointer border-none"
                        >
                          ใช้ข้อมูลบริษัทนี้
                        </button>
                        <button
                          type="button"
                          onClick={() => setFocusedCompany(null)}
                          className="text-xs font-medium text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] px-3 py-2 rounded-xl hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-transparent border-none"
                        >
                          ปิดรายละเอียด
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="rec-modal-foot p-4 flex justify-end">
              <button
                type="button"
                onClick={handleCloseCompanyPicker}
                className="rec-btn-close px-5 py-2 text-sm font-semibold rounded-xl transition cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default NewRequestPage;
