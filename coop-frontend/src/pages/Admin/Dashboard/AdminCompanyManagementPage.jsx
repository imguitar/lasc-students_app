import { ModalActions, ModalCancelButton, ModalConfirmButton } from '../../../components/ModalActions';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../../api/axios';
import PageHeader from '../../../components/PageHeader';
import StatusBadge from '../../../components/StatusBadge';
import { Building2 } from 'lucide-react';
import {
  BuildingOffice2Icon,
  ArrowUpTrayIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  ArrowDownTrayIcon,
  DocumentArrowUpIcon,
  AcademicCapIcon,
} from '@heroicons/react/24/outline';
import {
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  IconButton,
  Checkbox,
  Tabs,
  Tab,
  Typography,
  Snackbar,
  Alert,
  Chip,
  Menu,
  Tooltip,
} from '@mui/material';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Eye, Info, MapPin, MoreVertical, Pencil, Plus, Trash2, UploadCloud, UserCheck } from 'lucide-react';
import './AdminDashboardPage.css';

const ALL_DEPARTMENTS = [
  'สาขาวิชาวิทยาการคอมพิวเตอร์',
  'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล',
  'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์',
  'สาขาวิชาสาธารณสุขชุมชน',
  'สาขาวิชาอาชีวอนามัยและความปลอดภัย',
  'สาขาวิชาวิทยาศาสตร์การกีฬา',
  'สาขาวิชาเทคโนโลยีการเกษตร',
  'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร',
  'สาขาวิชาวิศวกรรมโลจิสติกส์',
  'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม',
  'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ',
  'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม',
];

// Function to parse CSV text into array of objects
const parseCSV = (text) => {
  const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  // Helper to split a CSV line respecting quotes
  const splitLine = (str) => {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if (char === '"' || char === "'") {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(cur.trim().replace(/^["']|["']$/g, ''));
        cur = '';
      } else {
        cur += char;
      }
    }
    result.push(cur.trim().replace(/^["']|["']$/g, ''));
    return result;
  };

  const headers = splitLine(lines[0]);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitLine(lines[i]);
    if (values.length === 0 || (values.length === 1 && !values[0])) continue;

    const rowObj = {};
    headers.forEach((h, idx) => {
      rowObj[h] = values[idx] || '';
    });

    // Map common header variations to standard English keys
    const name = rowObj['ชื่อสถานประกอบการ'] || rowObj['ชื่อบริษัท'] || rowObj['name'] || rowObj['Company Name'] || values[0] || '';
    if (name) {
      rows.push({
        name,
        businessType: rowObj['ประเภทธุรกิจ'] || rowObj['ลักษณะงาน'] || rowObj['businessType'] || rowObj['Type'] || values[1] || '',
        address: rowObj['ที่อยู่'] || rowObj['address'] || rowObj['Address'] || values[2] || '',
        province: rowObj['จังหวัด'] || rowObj['province'] || rowObj['Province'] || values[3] || '',
        department: rowObj['สาขาวิชา'] || rowObj['สาขา'] || rowObj['department'] || rowObj['departments'] || values[4] || '',
        contactPerson: rowObj['ผู้ติดต่อ'] || rowObj['ผู้ประสานงาน'] || rowObj['contactPerson'] || rowObj['Contact'] || values[5] || '',
        phone: rowObj['เบอร์โทร'] || rowObj['เบอร์โทรศัพท์'] || rowObj['phone'] || rowObj['Phone'] || values[6] || '',
        email: rowObj['อีเมล'] || rowObj['email'] || rowObj['Email'] || values[7] || '',
        website: rowObj['เว็บไซต์'] || rowObj['website'] || rowObj['Website'] || values[8] || '',
        positions: rowObj['ตำแหน่งที่รับ'] || rowObj['ตำแหน่งที่เปิดรับ'] || rowObj['ตำแหน่งงาน'] || rowObj['positions'] || values[9] || '',
        benefits: rowObj['สวัสดิการ'] || rowObj['benefits'] || values[10] || '',
        note: rowObj['หมายเหตุ'] || rowObj['note'] || values[11] || '',
      });
    }
  }

  return rows;
};

const AdminCompanyManagementPage = () => {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [selectedProvince, setSelectedProvince] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals state
  const [importModal, setImportModal] = useState({
    open: false,
    file: null,
    fileName: '',
    parsedRows: [],
    submitting: false,
  });

  const [formModal, setFormModal] = useState({
    open: false,
    isEdit: false,
    id: null,
    form: {
      name: '',
      businessType: '',
      address: '',
      province: '',
      department: '',
      contactPerson: '',
      phone: '',
      email: '',
      website: '',
      positions: '',
      benefits: '',
      note: '',
    },
    submitting: false,
  });

  const [deleteModal, setDeleteModal] = useState({
    open: false,
    targetIds: [],
    targetNames: [],
    submitting: false,
  });

  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  const [actionMenu, setActionMenu] = useState({ anchor: null, comp: null });
  const fileInputRef = useRef(null);
  const [userRole, setUserRole] = useState('admin');
  const isAdmin = userRole === 'admin';
  const [studentsModal, setStudentsModal] = useState({ open: false, company: null, students: [], loading: false, tab: 'active' });

  const handleOpenStudentsModal = async (comp) => {
    setStudentsModal({ open: true, company: comp, students: [], loading: true, tab: 'active' });
    try {
      const res = await api.get(`/public/companies/${encodeURIComponent(comp.name)}/students`);
      setStudentsModal(prev => ({ ...prev, students: res.data.data || [], loading: false }));
    } catch (err) {
      setStudentsModal(prev => ({ ...prev, students: [], loading: false }));
    }
  };

  const fetchCompanies = async () => {
    setLoading(true);
    try {
      const res = await api.get('/public/companies');
      setCompanies(res.data.data || []);
    } catch (err) {
      console.error('Failed to load companies:', err);
      setToast({ open: true, message: 'ไม่สามารถโหลดข้อมูลสถานประกอบการได้', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user.role !== 'admin') {
        navigate(user.role === 'advisor' ? '/advisor-dashboard' : '/dashboard');
        return;
      }
      setUserRole(user.role);
    } else {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return;
    }

    fetchCompanies();
  }, [navigate]);

  // Filtered companies
  const departmentsList = useMemo(() => {
    const set = new Set(ALL_DEPARTMENTS);
    companies.forEach(c => {
      if (Array.isArray(c.departments)) {
        c.departments.forEach(d => { if (d && d.trim()) set.add(d.trim()); });
      } else if (c.department && c.department.trim()) {
        c.department.split(',').forEach(d => { if (d.trim()) set.add(d.trim()); });
      }
    });
    return Array.from(set);
  }, [companies]);

  const provincesList = useMemo(() => {
    const set = new Set();
    companies.forEach(c => {
      if (c.province && c.province.trim()) set.add(c.province.trim());
    });
    return Array.from(set).sort();
  }, [companies]);

  const filteredCompanies = useMemo(() => {
    return companies.filter(c => {
      const s = searchTerm.toLowerCase().trim();
      const matchSearch = !s || 
        c.name?.toLowerCase().includes(s) || 
        c.businessType?.toLowerCase().includes(s) || 
        c.positions?.toLowerCase().includes(s) || 
        c.address?.toLowerCase().includes(s) || 
        c.province?.toLowerCase().includes(s) ||
        c.department?.toLowerCase().includes(s);
      
      const matchProvince = selectedProvince === 'all' || c.province === selectedProvince;

      let matchDept = selectedDepartment === 'all';
      if (!matchDept) {
        if (Array.isArray(c.departments) && c.departments.includes(selectedDepartment)) {
          matchDept = true;
        } else if (c.department && c.department.includes(selectedDepartment)) {
          matchDept = true;
        }
      }

      return matchSearch && matchProvince && matchDept;
    });
  }, [companies, searchTerm, selectedProvince, selectedDepartment]);

  // Checkbox selection
  const isAllSelected = useMemo(() => {
    const officialCompanies = filteredCompanies.filter(c => c.isOfficial);
    if (officialCompanies.length === 0) return false;
    return officialCompanies.every(c => selectedIds.includes(c.id));
  }, [filteredCompanies, selectedIds]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const ids = filteredCompanies.filter(c => c.isOfficial).map(c => c.id);
      setSelectedIds(ids);
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  // CSV Template Download
  const handleDownloadSampleCSV = () => {
    const csvContent = "\uFEFF" + 
      "ชื่อสถานประกอบการ,ประเภทธุรกิจ,ที่อยู่,จังหวัด,สาขาวิชา,ผู้ติดต่อ,เบอร์โทร,อีเมล,เว็บไซต์,ตำแหน่งที่รับฝึกงาน,สวัสดิการ,หมายเหตุ\n" +
      "บริษัท ไอที โซลูชั่นส์ จำกัด,พัฒนาซอฟต์แวร์และไอที,123/45 ถ.วิภาวดีรังสิต,กรุงเทพมหานคร,สาขาวิชาวิทยาการคอมพิวเตอร์,คุณสมชาย ใจดี,02-123-4567,hr@itsolutions.co.th,https://itsolutions.co.th,Software Engineer / Web Developer,มีเบี้ยเลี้ยงรายวัน / มีโน้ตบุ๊กให้,เปิดรับตลอดทั้งปี\n" +
      "ศูนย์เทคโนโลยีศรีสะเกษ,บริการดิจิทัลและเน็ตเวิร์ก,99 หมู่ 2 ต.หนองครก,ศรีสะเกษ,สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล,คุณวิภาดา มั่นคง,045-678-901,contact@ssktech.go.th,,Network Admin / Graphic Design,มีอาหารกลางวัน,รับสมัครเทอม 2";

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ตัวอย่างไฟล์นำเข้าสถานประกอบการ_Template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Handle File Upload for CSV
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const parsed = parseCSV(text);
      if (parsed.length === 0) {
        setToast({ open: true, message: 'ไม่พบข้อมูลในไฟล์ CSV หรือรูปแบบไฟล์ไม่ถูกต้อง', severity: 'error' });
        return;
      }
      setImportModal(prev => ({
        ...prev,
        file,
        fileName: file.name,
        parsedRows: parsed
      }));
    };
    reader.readAsText(file, 'utf-8');
  };

  // Submit CSV Import
  const handleConfirmImport = async () => {
    if (importModal.parsedRows.length === 0) return;
    setImportModal(prev => ({ ...prev, submitting: true }));
    try {
      const res = await api.post('/public/companies/import', { companies: importModal.parsedRows });
      setToast({ open: true, message: res.data.message || 'นำเข้าข้อมูลสถานประกอบการสำเร็จ', severity: 'success' });
      setImportModal({ open: false, file: null, fileName: '', parsedRows: [], submitting: false });
      if (fileInputRef.current) fileInputRef.current.value = '';
      fetchCompanies();
    } catch (err) {
      console.error('Import error:', err);
      setToast({ open: true, message: err.response?.data?.message || 'เกิดข้อผิดพลาดในการนำเข้า', severity: 'error' });
      setImportModal(prev => ({ ...prev, submitting: false }));
    }
  };

  // Manual Add / Edit
  const handleOpenAdd = () => {
    setFormModal({
      open: true,
      isEdit: false,
      id: null,
      form: {
        name: '',
        businessType: '',
        address: '',
        province: '',
        department: '',
        contactPerson: '',
        phone: '',
        email: '',
        website: '',
        positions: '',
        benefits: '',
        note: '',
      },
      submitting: false,
    });
  };

  const handleOpenEdit = (comp) => {
    setFormModal({
      open: true,
      isEdit: true,
      id: comp.id,
      form: {
        name: comp.name || '',
        businessType: comp.businessType || '',
        address: comp.address || '',
        province: comp.province || '',
        department: comp.department || (Array.isArray(comp.departments) ? comp.departments.join(', ') : ''),
        contactPerson: comp.contactPerson || '',
        phone: comp.phone || '',
        email: comp.email || '',
        website: comp.website || '',
        positions: comp.positions || '',
        benefits: comp.benefits || '',
        note: comp.note || '',
      },
      submitting: false,
    });
  };

  const handleSaveForm = async () => {
    if (!formModal.form.name.trim()) {
      alert('กรุณากรอกชื่อสถานประกอบการ');
      return;
    }
    setFormModal(prev => ({ ...prev, submitting: true }));
    try {
      if (formModal.isEdit) {
        await api.put(`/public/companies/${formModal.id}`, formModal.form);
        setToast({ open: true, message: 'อัปเดตข้อมูลสถานประกอบการสำเร็จ', severity: 'success' });
      } else {
        await api.post('/public/companies', formModal.form);
        setToast({ open: true, message: 'เพิ่มสถานประกอบการเรียบร้อยแล้ว', severity: 'success' });
      }
      setFormModal(prev => ({ ...prev, open: false, submitting: false }));
      fetchCompanies();
    } catch (err) {
      console.error('Save form error:', err);
      setToast({ open: true, message: err.response?.data?.message || 'เกิดข้อผิดพลาดในการบันทึก', severity: 'error' });
      setFormModal(prev => ({ ...prev, submitting: false }));
    }
  };

  // Delete Handlers
  const handleOpenDeleteSingle = (comp) => {
    setDeleteModal({
      open: true,
      targetIds: [comp.id],
      targetNames: [comp.name],
      submitting: false,
    });
  };

  const handleOpenDeleteBatch = () => {
    const names = companies.filter(c => selectedIds.includes(c.id)).map(c => c.name);
    setDeleteModal({
      open: true,
      targetIds: selectedIds,
      targetNames: names,
      submitting: false,
    });
  };

  const handleConfirmDelete = async () => {
    if (deleteModal.targetIds.length === 0) return;
    setDeleteModal(prev => ({ ...prev, submitting: true }));
    try {
      if (deleteModal.targetIds.length === 1) {
        await api.delete(`/public/companies/${deleteModal.targetIds[0]}`);
      } else {
        await api.post('/public/companies/batch-delete', { ids: deleteModal.targetIds });
      }
      setToast({ open: true, message: 'ลบสถานประกอบการเรียบร้อยแล้ว', severity: 'success' });
      setDeleteModal({ open: false, targetIds: [], targetNames: [], submitting: false });
      setSelectedIds([]);
      fetchCompanies();
    } catch (err) {
      console.error('Delete error:', err);
      setToast({ open: true, message: err.response?.data?.message || 'เกิดข้อผิดพลาดในการลบ', severity: 'error' });
      setDeleteModal(prev => ({ ...prev, submitting: false }));
    }
  };

  return (
    <>


      <main className="admin-main">
        <PageHeader
          icon={Building2}
          title="จัดการสถานประกอบการ"
          subtitle="จัดการและนำเข้าแคตตาล็อกสถานประกอบการที่เปิดรับนักศึกษาฝึกงาน"
        />

        <div className="content-section">
          {/* Header Actions */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--coop-text)', margin: 0 }}>
                สถานประกอบการทั้งหมด ({filteredCompanies.length})
              </h2>
              <span style={{ fontSize: '0.85rem', color: 'var(--coop-muted)' }}>
                รวมสถานประกอบการทางการและสถานที่ฝึกงานจากรุ่นพี่
              </span>
            </div>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              {isAdmin && (
              <Button
                variant="outlined"
                color="secondary"
                onClick={() => setImportModal({ open: true, file: null, fileName: '', parsedRows: [], submitting: false })}
                startIcon={<UploadCloud className="w-4 h-4" />}
                sx={{ height: 40, px: 1.75, fontSize: '0.75rem', borderColor: 'var(--coop-border)' }}
              >
                Import CSV สถานประกอบการ
              </Button>
              )}

              {isAdmin && (
              <Button
                variant="contained"
                color="primary"
                onClick={handleOpenAdd}
                startIcon={<Plus className="w-4 h-4" />}
                sx={{ height: 40, px: 2, fontSize: '0.75rem' }}
              >
                เพิ่มสถานประกอบการ
              </Button>
              )}

              {isAdmin && selectedIds.length > 0 && (
                <Button
                  variant="contained"
                  color="error"
                  onClick={handleOpenDeleteBatch}
                  startIcon={<TrashIcon style={{ width: 18, height: 18 }} />}
                  sx={{
                    borderRadius: 2,
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 2,
                    py: 0.85
                  }}
                >
                  ลบที่เลือก ({selectedIds.length})
                </Button>
              )}
            </Box>
          </div>

          {/* Search & Filter Bar */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
            <TextField
              size="small"
              placeholder="ค้นหาชื่อบริษัท, ตำแหน่งงาน, หรือที่อยู่..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: <MagnifyingGlassIcon style={{ width: 18, height: 18, color: 'var(--coop-muted)', marginRight: 8 }} />
              }}
              sx={{ minWidth: { xs: '100%', sm: 260 }, flex: 1 }}
            />

            <TextField
              select
              size="small"
              label="สาขาวิชา"
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              sx={{ minWidth: 200 }}
            >
              <MenuItem value="all">ทุกสาขาวิชา ({departmentsList.length} สาขา)</MenuItem>
              {departmentsList.map(dept => (
                <MenuItem key={dept} value={dept}>{dept}</MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="จังหวัด"
              value={selectedProvince}
              onChange={(e) => setSelectedProvince(e.target.value)}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="all">ทุกจังหวัด ({provincesList.length})</MenuItem>
              {provincesList.map(prov => (
                <MenuItem key={prov} value={prov}>{prov}</MenuItem>
              ))}
            </TextField>
          </div>

          {/* Table */}
          <TableContainer component={Box} className="compact-table" sx={{ display: { xs: 'none', md: 'block' }, width: '100%', overflowX: 'hidden', border: '1px solid var(--coop-border)', borderRadius: 2, '& table': { tableLayout: 'fixed !important', width: '100% !important', minWidth: '100% !important' }, '& td': { whiteSpace: 'normal !important', verticalAlign: 'top', overflow: 'hidden', textOverflow: 'ellipsis', py: 1.75, px: 1.5 }, '& td.MuiTableCell-paddingCheckbox': { verticalAlign: 'middle', textAlign: 'center' }, '& th': { whiteSpace: 'normal !important' } }}>
            {loading ? (
              <p style={{ padding: '24px', textAlign: 'center', color: 'var(--coop-muted)' }}>กำลังโหลดข้อมูลสถานประกอบการ...</p>
            ) : (
              <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
                <TableHead>
                  <TableRow>
                    {isAdmin && (
                    <TableCell padding="checkbox" align="center" sx={{ width: 48 }}>
                      <Checkbox
                        size="small"
                        checked={isAllSelected}
                        indeterminate={selectedIds.length > 0 && !isAllSelected}
                        onChange={handleSelectAll}
                        sx={{ p: 0.5, '& svg': { width: 18, height: 18, flexShrink: 0 } }}
                      />
                    </TableCell>
                    )}
                    <TableCell sx={{ fontWeight: 800, width: '34%' }}>สถานประกอบการ / ข้อมูลธุรกิจ</TableCell>
                    <TableCell sx={{ fontWeight: 800, width: '28%' }}>สาขาวิชาที่เกี่ยวข้อง</TableCell>
                    <TableCell sx={{ fontWeight: 800, width: '30%' }}>ที่ตั้ง / จังหวัด</TableCell>
                    {isAdmin && <TableCell align="center" sx={{ fontWeight: 800, width: 64 }}>จัดการ</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredCompanies.length > 0 ? (
                    filteredCompanies.map((comp, idx) => {
                      const isChecked = selectedIds.includes(comp.id);
                      return (
                        <TableRow key={comp.id || idx} hover selected={isChecked}>
                          {isAdmin && (
                          <TableCell padding="checkbox" align="center">
                            {comp.isOfficial ? (
                              <Checkbox
                                size="small"
                                checked={isChecked}
                                onChange={() => handleToggleSelect(comp.id)}
                                sx={{ p: 0.5, '& svg': { width: 18, height: 18, flexShrink: 0 } }}
                              />
                            ) : (
                              <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>-</Typography>
                            )}
                          </TableCell>
                          )}
                          <TableCell>
                            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                              <Typography
                                variant="body2"
                                onClick={() => handleOpenStudentsModal(comp)}
                                sx={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--coop-text)', cursor: 'pointer', wordBreak: 'break-word', '&:hover': { color: 'var(--coop-primary)', textDecoration: 'underline' } }}
                              >
                                {comp.name}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'var(--coop-muted)', fontSize: '0.75rem', mt: 0.5, display: 'block' }}>
                                {comp.businessType || 'ทั่วไป'}{comp.isOfficial ? '' : ' · จากรุ่นพี่'}
                              </Typography>
                              {comp.website && (
                                <a 
                                  href={comp.website.startsWith('http') ? comp.website : `https://${comp.website}`} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  style={{ fontSize: '0.75rem', color: 'var(--coop-info)', textDecoration: 'none', display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                >
                                  {comp.website}
                                </a>
                              )}
                            </Box>
                          </TableCell>
                          <TableCell>
                            {((Array.isArray(comp.departments) && comp.departments.length > 0) || comp.department) ? (() => {
                              const deptList = (Array.isArray(comp.departments) && comp.departments.length > 0
                                ? comp.departments
                                : comp.department.split(',').map(s => s.trim())
                              ).map(d => d.replace('สาขาวิชา', ''));
                              const overflow = deptList.slice(2);
                              return (
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center', maxWidth: '100%' }}>
                                  {deptList.slice(0, 2).map((d, dIdx) => (
                                    <span
                                      key={dIdx}
                                      className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]"
                                      style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                    >
                                      {d}
                                    </span>
                                  ))}
                                  {overflow.length > 0 && (
                                    <Tooltip title={overflow.join(', ')} arrow placement="top">
                                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] font-semibold cursor-default">
                                        +{overflow.length} สาขา
                                      </span>
                                    </Tooltip>
                                  )}
                                </Box>
                              );
                            })() : (
                              <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>ทุกสาขาวิชา</Typography>
                            )}
                          </TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, color: 'var(--coop-text-secondary)' }}>
                              <MapPin className="w-3.5 h-3.5 text-[var(--coop-danger)] shrink-0 mt-0.5" />
                              <Typography variant="caption" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word', color: 'var(--coop-text-secondary)', fontSize: '0.75rem', lineHeight: 1.6 }}>
                                {comp.province || (!comp.address ? '-' : '')}
                                {comp.address && ` — ${comp.address}`}
                              </Typography>
                            </Box>
                          </TableCell>
                          {isAdmin && (
                          <TableCell align="center" sx={{ width: 64, verticalAlign: 'middle' }}>
                            {comp.isOfficial ? (
                              <IconButton
                                size="small"
                                aria-label={`จัดการ${comp.name || 'สถานประกอบการ'}`}
                                aria-haspopup="menu"
                                title="จัดการ"
                                onClick={(e) => { e.stopPropagation(); setActionMenu({ anchor: e.currentTarget, comp }); }}
                                sx={{ p: 1, borderRadius: '10px', color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text)' }, '&:active': { bgcolor: 'var(--coop-surface-hover)' } }}
                              >
                                <MoreVertical className="w-5 h-5" />
                              </IconButton>
                            ) : (
                              <Tooltip title="ระบบบันทึกอัตโนมัติ" arrow placement="left">
                                <Info className="w-5 h-5 text-[var(--coop-muted)]" style={{ margin: '0 auto' }} />
                              </Tooltip>
                            )}
                          </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={isAdmin ? 5 : 3} align="center" sx={{ py: 4, color: 'var(--coop-muted)' }}>
                        ไม่พบข้อมูลสถานประกอบการ
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </TableContainer>

          {/* มุมมองการ์ด — เฉพาะหน้าจอมือถือ (<768px) กันตารางล้นจอ */}
          <Box sx={{ display: { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: 1.5 }}>
            {loading ? (
              <Typography sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)' }}>กำลังโหลดข้อมูลสถานประกอบการ...</Typography>
            ) : filteredCompanies.length === 0 ? (
              <Typography sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)' }}>ไม่พบข้อมูลสถานประกอบการ</Typography>
            ) : filteredCompanies.map((comp, idx) => (
              <Box key={comp.id || idx} sx={{ p: 2, border: '1px solid var(--coop-border)', borderRadius: 2, bgcolor: 'var(--coop-surface-nested)' }}>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      onClick={() => handleOpenStudentsModal(comp)}
                      sx={{ fontWeight: 700, color: 'var(--coop-text)', cursor: 'pointer', wordBreak: 'break-word', '&:hover': { color: 'var(--coop-primary)' } }}
                    >
                      {comp.name}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', mt: 0.25 }}>
                      {comp.businessType || 'ทั่วไป'}{comp.isOfficial ? '' : ' · จากรุ่นพี่'}
                    </Typography>
                  </Box>
                  {isAdmin && comp.isOfficial && (
                    <IconButton
                      size="small"
                      aria-label={`จัดการ${comp.name || 'สถานประกอบการ'}`}
                      aria-haspopup="menu"
                      title="จัดการ"
                      onClick={(e) => { e.stopPropagation(); setActionMenu({ anchor: e.currentTarget, comp }); }}
                      sx={{ p: 1, flexShrink: 0, borderRadius: '10px', color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text)' }, '&:active': { bgcolor: 'var(--coop-surface-hover)' } }}
                    >
                      <MoreVertical className="w-5 h-5" />
                    </IconButton>
                  )}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1, color: 'var(--coop-muted)', fontSize: '0.75rem' }}>
                  <MapPin className="w-3.5 h-3.5 text-[var(--coop-danger)] shrink-0" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {comp.province || '-'}{comp.address ? ` — ${comp.address}` : ''}
                  </span>
                </Box>
                {comp.website && (
                  <a
                    href={comp.website.startsWith('http') ? comp.website : `https://${comp.website}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '0.72rem', color: 'var(--coop-info)', textDecoration: 'none', display: 'block', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {comp.website}
                  </a>
                )}
                {comp.positions && (
                  <Typography variant="caption" sx={{ display: 'block', mt: 0.5, fontWeight: 600, color: 'var(--coop-info)' }}>
                    ตำแหน่ง: {comp.positions}
                  </Typography>
                )}
                {((Array.isArray(comp.departments) && comp.departments.length > 0) || comp.department) && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
                    {(Array.isArray(comp.departments) && comp.departments.length > 0
                      ? comp.departments
                      : comp.department.split(',').map(s => s.trim())
                    ).map((d, dIdx) => (
                      <Chip
                        key={dIdx}
                        label={d.replace('สาขาวิชา', '')}
                        size="small"
                        sx={{ fontSize: '0.66rem', height: 20, bgcolor: 'var(--coop-surface)', color: 'var(--coop-text-secondary)', border: '1px solid var(--coop-border)', fontWeight: 500, borderRadius: '8px' }}
                      />
                    ))}
                  </Box>
                )}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 1.25, pt: 1.25, borderTop: '1px solid var(--coop-divider)' }}>
                  <Typography variant="caption" sx={{ color: 'var(--coop-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {comp.contactPerson ? `ผู้ติดต่อ: ${comp.contactPerson}` : comp.phone || comp.email || ''}
                  </Typography>
                  <Chip
                    icon={<AcademicCapIcon style={{ width: 13, height: 13 }} />}
                    label={`${comp.studentCount || 0} คน`}
                    size="small"
                    clickable
                    onClick={() => handleOpenStudentsModal(comp)}
                    sx={{ fontSize: '0.68rem', fontWeight: 700, bgcolor: (comp.studentCount || 0) > 0 ? 'var(--coop-primary-soft)' : 'var(--coop-surface-nested)', color: (comp.studentCount || 0) > 0 ? 'var(--coop-primary)' : 'var(--coop-muted)', cursor: 'pointer', flexShrink: 0 }}
                  />
                </Box>
              </Box>
            ))}
          </Box>
        </div>

        {/* เมนูจัดการสถานประกอบการ (3 จุด) */}
        <Menu
          anchorEl={actionMenu.anchor}
          open={Boolean(actionMenu.anchor)}
          onClose={() => setActionMenu({ anchor: null, comp: null })}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem onClick={() => { handleOpenStudentsModal(actionMenu.comp); setActionMenu({ anchor: null, comp: null }); }}>
            <Eye className="w-4 h-4 text-[var(--coop-muted)]" style={{ marginRight: 10 }} /> ดูรายละเอียดสถานประกอบการ
          </MenuItem>
          <MenuItem onClick={() => { handleOpenEdit(actionMenu.comp); setActionMenu({ anchor: null, comp: null }); }}>
            <Pencil className="w-4 h-4 text-[var(--coop-primary)]" style={{ marginRight: 10 }} /> แก้ไขข้อมูล
          </MenuItem>
          <MenuItem onClick={() => { handleOpenDeleteSingle(actionMenu.comp); setActionMenu({ anchor: null, comp: null }); }} sx={{ color: 'var(--coop-danger)' }}>
            <Trash2 className="w-4 h-4 text-[var(--coop-danger)]" style={{ marginRight: 10 }} /> ลบรายการ
          </MenuItem>
        </Menu>

        {/* Modal: รายชื่อนักศึกษาที่ฝึกงานในบริษัท */}
        <Dialog
          open={studentsModal.open}
          onClose={() => setStudentsModal({ open: false, company: null, students: [], loading: false })}
          maxWidth="md"
          fullWidth
          PaperProps={{ sx: { borderRadius: 3, height: 460, maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' } }}
        >
          <DialogTitle sx={{ fontWeight: 800, borderBottom: '1px solid var(--coop-border)', pb: 2, flexShrink: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <BuildingOffice2Icon style={{ width: 24, height: 24, color: 'var(--coop-primary)' }} />
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 800, color: 'var(--coop-text)', lineHeight: 1.3 }}>
                  {studentsModal.company?.name}
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>
                  นักศึกษาที่เคยฝึกงาน {studentsModal.students.length} คน
                </Typography>
              </Box>
            </Box>
          </DialogTitle>
          <DialogContent sx={{ pt: 2, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {/* แท็บ กำลังฝึกงาน / ย้ายออกแล้ว — MUI Tabs Clean Violet */}
            <Tabs
              value={studentsModal.tab}
              onChange={(_, v) => setStudentsModal(prev => ({ ...prev, tab: v }))}
              sx={{
                minHeight: 38,
                mb: 2,
                bgcolor: 'var(--coop-tab-rail)',
                border: '1px solid var(--coop-tab-rail-border)',
                borderRadius: '10px',
                p: '3px',
                display: 'inline-flex',
                '& .MuiTabs-indicator': { display: 'none' },
                '& .MuiTabs-flexContainer': { gap: '2px' },
                '& .MuiTab-root': {
                  minHeight: 32,
                  py: 0.5,
                  px: 1.75,
                  borderRadius: '8px',
                  textTransform: 'none',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'var(--coop-text-secondary)',
                  '&:hover': { bgcolor: 'rgba(168,85,247,0.12)' },
                  '&.Mui-selected': {
                    bgcolor: 'var(--coop-primary-solid)',
                    color: '#ffffff',
                    fontWeight: 600,
                    boxShadow: '0 2px 8px rgba(124,58,237,0.28)',
                  },
                },
              }}
            >
              <Tab
                value="active"
                icon={<UserCheck style={{ width: 14, height: 14 }} />}
                iconPosition="start"
                label={
                  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                    กำลังฝึกงาน
                    <Box component="span" sx={{ px: 0.75, py: '1px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, bgcolor: studentsModal.tab === 'active' ? 'rgba(255,255,255,0.22)' : 'var(--coop-tab-badge-bg)', color: studentsModal.tab === 'active' ? '#ffffff' : 'var(--coop-text-secondary)' }}>
                      {studentsModal.students.filter(s => !s.relocated).length}
                    </Box>
                  </Box>
                }
              />
              <Tab
                value="relocated"
                icon={<ArrowUpRight style={{ width: 14, height: 14 }} />}
                iconPosition="start"
                label={
                  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                    ย้ายออกแล้ว
                    <Box component="span" sx={{ px: 0.75, py: '1px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, bgcolor: studentsModal.tab === 'relocated' ? 'rgba(255,255,255,0.22)' : 'var(--coop-tab-badge-bg)', color: studentsModal.tab === 'relocated' ? '#ffffff' : 'var(--coop-text-secondary)' }}>
                      {studentsModal.students.filter(s => s.relocated).length}
                    </Box>
                  </Box>
                }
              />
            </Tabs>

            {studentsModal.loading ? (
              <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--coop-muted)' }}>กำลังโหลดรายชื่อนักศึกษา...</Box>
            ) : (() => {
              const visibleStudents = studentsModal.students.filter(s => studentsModal.tab === 'active' ? !s.relocated : s.relocated);
              return visibleStudents.length > 0 ? (
                <TableContainer component={Box} sx={{ width: '100%', flex: 1, minHeight: 0, overflowX: 'hidden', overflowY: 'auto', border: '1px solid var(--coop-border)', borderRadius: 2 }}>
                  <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 800, width: '30%' }}>นักศึกษา</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '25%' }}>สาขาวิชา</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '25%' }}>ช่วงเวลาฝึกงาน</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '20%' }}>สถานะ</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {visibleStudents.map((stu) => (
                        <TableRow key={stu.requestId} hover>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>{stu.studentName}</Typography>
                            <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>{stu.studentId}</Typography>
                            {stu.relocated && stu.relocatedTo && (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, color: 'var(--coop-muted)', fontSize: '0.75rem' }}>
                                <ArrowRight className="w-3 h-3 text-[var(--coop-primary)]" style={{ flexShrink: 0 }} />
                                <span>ย้ายไป: {stu.relocatedTo}</span>
                              </Box>
                            )}
                            {stu.is_relocated_in && stu.previous_company_name && (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, color: 'var(--coop-primary)', fontSize: '0.75rem' }}>
                                <ArrowDownLeft className="w-3 h-3" style={{ flexShrink: 0 }} />
                                <span>ย้ายมาจาก: {stu.previous_company_name}</span>
                              </Box>
                            )}
                          </TableCell>
                          <TableCell>
                            <Typography variant="caption">{String(stu.department || '-').replace('สาขาวิชา', '')}</Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="caption" sx={{ wordBreak: 'break-word' }}>
                              {stu.startDate ? new Date(stu.startDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
                              {' — '}
                              {stu.relocated
                                ? (stu.relocatedAt ? new Date(stu.relocatedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-')
                                : (stu.endDate ? new Date(stu.endDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-')}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {stu.relocated ? (
                              <Chip
                                label="ย้ายสถานที่ฝึกงานแล้ว"
                                size="small"
                                sx={{
                                  fontSize: '0.68rem', fontWeight: 700, borderRadius: '8px',
                                  bgcolor: 'var(--coop-warning-bg)', color: 'var(--coop-warning)', border: '1px solid var(--coop-warning-border)',
                                  maxWidth: '100%', '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' }
                                }}
                              />
                            ) : (
                              <StatusBadge status={stu.status} />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--coop-muted)', textAlign: 'center', border: '1px dashed var(--coop-border)', borderRadius: 2 }}>
                  {studentsModal.students.length === 0
                    ? 'ยังไม่มีนักศึกษาฝึกงานที่สถานประกอบการนี้'
                    : studentsModal.tab === 'active'
                      ? 'ไม่มีนักศึกษาที่กำลังฝึกงานอยู่ในขณะนี้'
                      : 'ไม่มีนักศึกษาที่ย้ายออกจากสถานประกอบการนี้'}
                </Box>
              );
            })()}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, flexShrink: 0 }}>
            <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
              <ModalCancelButton onClick={() => setStudentsModal({ open: false, company: null, students: [], loading: false })}>ปิด</ModalCancelButton>
            </ModalActions>
          </DialogActions>
        </Dialog>

        {/* Modal 1: CSV Import Dialog */}
        <Dialog 
          open={importModal.open} 
          onClose={() => !importModal.submitting && setImportModal(prev => ({ ...prev, open: false }))} 
          maxWidth="md" 
          fullWidth
          PaperProps={{ sx: { borderRadius: 3 } }}
        >
          <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--coop-border)', pb: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <DocumentArrowUpIcon style={{ width: 24, height: 24, color: 'var(--coop-info)' }} />
              <Typography variant="h6" sx={{ fontWeight: 800, color: 'var(--coop-text)' }}>
                นำเข้าข้อมูลสถานประกอบการผ่านไฟล์ CSV
              </Typography>
            </Box>
            <Button 
              variant="outlined" 
              size="small" 
              onClick={handleDownloadSampleCSV}
              startIcon={<ArrowDownTrayIcon style={{ width: 16, height: 16 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, borderColor: 'var(--coop-info)', color: 'var(--coop-info)' }}
            >
              ดาวน์โหลดตัวอย่างไฟล์ CSV (Template)
            </Button>
          </DialogTitle>

          <DialogContent sx={{ p: 3 }}>
            {/* Dropzone */}
            <Box
              sx={{
                border: '2px dashed var(--coop-border-strong)',
                borderRadius: 3,
                p: 4,
                textAlign: 'center',
                bgcolor: 'var(--coop-surface-nested)',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                '&:hover': { borderColor: 'var(--coop-info)', bgcolor: 'var(--coop-info-bg)' },
                mb: 3
              }}
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                accept=".csv" 
                style={{ display: 'none' }} 
                onChange={handleFileChange} 
              />
              <ArrowUpTrayIcon style={{ width: 44, height: 44, color: 'var(--coop-info)', margin: '0 auto 12px auto' }} />
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: 'var(--coop-text)' }}>
                {importModal.fileName ? `เลือกไฟล์แล้ว: ${importModal.fileName}` : 'คลิกเพื่อเลือกไฟล์ CSV หรือลากไฟล์มาวางที่นี่'}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', mt: 0.5 }}>
                รองรับไฟล์นามสกุล .csv (เข้ารหัส UTF-8)
              </Typography>
            </Box>

            {/* Preview Table */}
            {importModal.parsedRows.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1, color: 'var(--coop-text)' }}>
                  ตัวอย่างข้อมูลที่จะนำเข้า ({importModal.parsedRows.length} รายการ):
                </Typography>
                <TableContainer component={Paper} elevation={0} sx={{ maxHeight: 240, border: '1px solid var(--coop-border)', borderRadius: 2 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>ชื่อสถานประกอบการ</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>สาขาวิชา</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>ประเภทธุรกิจ</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>จังหวัด</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>ตำแหน่งที่รับ</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>เบอร์โทร</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {importModal.parsedRows.map((row, i) => (
                        <TableRow key={i}>
                          <TableCell>{i + 1}</TableCell>
                          <TableCell sx={{ fontWeight: 600 }}>{row.name}</TableCell>
                          <TableCell sx={{ color: 'var(--coop-info)' }}>{row.department || '-'}</TableCell>
                          <TableCell>{row.businessType || '-'}</TableCell>
                          <TableCell>{row.province || '-'}</TableCell>
                          <TableCell>{row.positions || '-'}</TableCell>
                          <TableCell>{row.phone || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            )}
          </DialogContent>

          <DialogActions sx={{ p: 2.5, px: 3 }}>
            <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
              <ModalCancelButton onClick={() => setImportModal(prev => ({ ...prev, open: false }))}>ยกเลิก</ModalCancelButton>
              <ModalConfirmButton
                tone="confirm"
                disabled={importModal.parsedRows.length === 0}
                loading={importModal.submitting}
                onClick={handleConfirmImport}
              >
                {importModal.submitting ? 'กำลังนำเข้าข้อมูล...' : `ยืนยันนำเข้าข้อมูล (${importModal.parsedRows.length} รายการ)`}
              </ModalConfirmButton>
            </ModalActions>
          </DialogActions>
        </Dialog>

        {/* Modal 2: Add / Edit Company Dialog */}
        <Dialog 
          open={formModal.open} 
          onClose={() => !formModal.submitting && setFormModal(prev => ({ ...prev, open: false }))} 
          maxWidth="sm" 
          fullWidth
          PaperProps={{ sx: { borderRadius: 3 } }}
        >
          <DialogTitle sx={{ fontWeight: 800, borderBottom: '1px solid var(--coop-border)', pb: 2 }}>
            {formModal.isEdit ? 'แก้ไขข้อมูลสถานประกอบการ' : 'เพิ่มสถานประกอบการใหม่'}
          </DialogTitle>
          <DialogContent sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <TextField
              label="ชื่อสถานประกอบการ / บริษัท *"
              size="small"
              fullWidth
              value={formModal.form.name}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, name: e.target.value } }))}
            />
            
            <TextField
              select
              label="สาขาวิชาที่เกี่ยวข้อง / รองรับ"
              size="small"
              fullWidth
              value={formModal.form.department || ''}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, department: e.target.value } }))}
              helperText="เลือกสาขาวิชาที่ตรงกับสายงานของสถานประกอบการ หรือปล่อยว่างสำหรับทุกสาขา"
            >
              <MenuItem value="">ทุกสาขาวิชา (เปิดกว้างสำหรับทุกสาขา)</MenuItem>
              {ALL_DEPARTMENTS.map(dept => (
                <MenuItem key={dept} value={dept}>{dept}</MenuItem>
              ))}
            </TextField>

            <TextField
              label="ประเภทธุรกิจ / ลักษณะงาน"
              size="small"
              fullWidth
              value={formModal.form.businessType}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, businessType: e.target.value } }))}
              placeholder="เช่น พัฒนาซอฟต์แวร์, บริการเทคโนโลยี, การตลาดดิจิทัล"
            />
            <Box sx={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 2 }}>
              <TextField
                label="ที่อยู่สถานประกอบการ"
                size="small"
                value={formModal.form.address}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, address: e.target.value } }))}
              />
              <TextField
                label="จังหวัด"
                size="small"
                value={formModal.form.province}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, province: e.target.value } }))}
                placeholder="เช่น ศรีสะเกษ"
              />
            </Box>
            <TextField
              label="ตำแหน่งงานที่เปิดรับฝึกงาน"
              size="small"
              fullWidth
              value={formModal.form.positions}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, positions: e.target.value } }))}
              placeholder="เช่น Web Developer, Graphic Designer, IT Support"
            />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="ชื่อผู้ประสานงาน / ผู้ติดต่อ"
                size="small"
                value={formModal.form.contactPerson}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, contactPerson: e.target.value } }))}
              />
              <TextField
                label="เบอร์โทรศัพท์"
                size="small"
                value={formModal.form.phone}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, phone: e.target.value } }))}
              />
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="อีเมล"
                size="small"
                value={formModal.form.email}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, email: e.target.value } }))}
              />
              <TextField
                label="เว็บไซต์"
                size="small"
                value={formModal.form.website}
                onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, website: e.target.value } }))}
                placeholder="เช่น https://example.com"
              />
            </Box>
            <TextField
              label="สวัสดิการ / เบี้ยเลี้ยง (ถ้ามี)"
              size="small"
              fullWidth
              value={formModal.form.benefits}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, benefits: e.target.value } }))}
              placeholder="เช่น มีเบี้ยเลี้ยงรายวัน, มีอาหารกลางวัน"
            />
            <TextField
              label="หมายเหตุเพิ่มเติม"
              size="small"
              multiline
              rows={2}
              fullWidth
              value={formModal.form.note}
              onChange={(e) => setFormModal(prev => ({ ...prev, form: { ...prev.form, note: e.target.value } }))}
            />
          </DialogContent>
          <DialogActions sx={{ p: 2.5, px: 3, borderTop: '1px solid var(--coop-border)', justifyContent: 'space-between' }}>
            <Button onClick={() => setFormModal(prev => ({ ...prev, open: false }))} color="inherit">
              ยกเลิก
            </Button>
            <Button
              variant="contained"
              disabled={formModal.submitting}
              onClick={handleSaveForm}
              sx={{ bgcolor: '#be185d', '&:hover': { bgcolor: '#9d174d' }, borderRadius: 2, fontWeight: 700, px: 3 }}
            >
              {formModal.submitting ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Modal 3: Delete Confirmation */}
        <Dialog 
          open={deleteModal.open} 
          onClose={() => !deleteModal.submitting && setDeleteModal(prev => ({ ...prev, open: false }))} 
          maxWidth="xs" 
          fullWidth
          PaperProps={{ sx: { borderRadius: 3 } }}
        >
          <DialogTitle sx={{ fontWeight: 800, color: 'var(--coop-danger)' }}>
            ยืนยันการลบสถานประกอบการ
          </DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ color: 'var(--coop-text-secondary)' }}>
              คุณต้องการลบสถานประกอบการจำนวน <strong>{deleteModal.targetIds.length}</strong> รายการใช่หรือไม่?
            </Typography>
          </DialogContent>
          <DialogActions sx={{ p: 2, px: 3, justifyContent: 'space-between' }}>
            <Button onClick={() => setDeleteModal(prev => ({ ...prev, open: false }))} color="inherit">
              ยกเลิก
            </Button>
            <Button
              variant="contained"
              color="error"
              disabled={deleteModal.submitting}
              onClick={handleConfirmDelete}
              sx={{ borderRadius: 2, fontWeight: 700 }}
            >
              {deleteModal.submitting ? 'กำลังลบ...' : 'ยืนยันลบ'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Notification Toast */}
        <Snackbar
          open={toast.open}
          autoHideDuration={3000}
          onClose={() => setToast(prev => ({ ...prev, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
          <Alert severity={toast.severity} onClose={() => setToast(prev => ({ ...prev, open: false }))} sx={{ width: '100%' }}>
            {toast.message}
          </Alert>
        </Snackbar>
      </main>
    </>
  );
};

export default AdminCompanyManagementPage;
