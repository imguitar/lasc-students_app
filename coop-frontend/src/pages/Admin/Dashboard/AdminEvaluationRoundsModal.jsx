import { ModalActions, ModalCancelButton } from '../../../components/ModalActions';
import ScheduleShell from './ScheduleShell';
import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Box,
  Typography,
  Chip,
  IconButton,
  Alert,
  FormControlLabel,
  Checkbox,
  Stack,
  Menu,
  MenuItem,
} from '@mui/material';
import { TrashIcon, PencilSquareIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { MoreVertical } from 'lucide-react';
import api from '../../../api/axios';

const AdminEvaluationRoundsModal = ({ open, onClose, embedded = false }) => {
  const [rounds, setRounds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingRound, setEditingRound] = useState(null);
  const [actionMenu, setActionMenu] = useState({ anchor: null, round: null });
  const [formData, setFormData] = useState({
    title: '',
    academicYear: '',
    semester: '',
    startDate: '',
    endDate: '',
    isActive: true,
  });

  const loadRounds = async () => {
    setLoading(true);
    try {
      const res = await api.get('/evaluation-rounds');
      setRounds(res.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'ไม่สามารถโหลดรอบการประเมินได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadRounds();
      setError('');
      setSuccessMsg('');
    }
  }, [open]);

  const handleOpenForm = (round = null) => {
    if (round) {
      setEditingRound(round);
      setFormData({
        title: round.title || '',
        academicYear: round.academicYear || '',
        semester: round.semester || '',
        startDate: round.startDate ? round.startDate.slice(0, 10) : '',
        endDate: round.endDate ? round.endDate.slice(0, 10) : '',
        isActive: Boolean(round.isActive),
      });
    } else {
      setEditingRound(null);
      const today = new Date().toISOString().slice(0, 10);
      const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      setFormData({
        title: `รอบประเมินนักศึกษาฝึกงาน ${new Date().getFullYear() + 543}`,
        academicYear: `${new Date().getFullYear() + 543}`,
        semester: '1',
        startDate: today,
        endDate: nextMonth,
        isActive: true,
      });
    }
    setFormOpen(true);
    setError('');
  };

  const handleSaveRound = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.startDate || !formData.endDate) {
      setError('กรุณากรอกชื่อรอบ วันที่เริ่มต้น และวันที่สิ้นสุด');
      return;
    }

    try {
      if (editingRound) {
        await api.put(`/admin/evaluation-rounds/${editingRound.id}`, formData);
        setSuccessMsg('แก้ไขรอบการประเมินสำเร็จ');
      } else {
        await api.post('/admin/evaluation-rounds', formData);
        setSuccessMsg('สร้างรอบการประเมินใหม่สำเร็จ');
      }
      setFormOpen(false);
      loadRounds();
    } catch (err) {
      setError(err.response?.data?.message || 'เกิดข้อผิดพลาดในการบันทึก');
    }
  };

  const handleDeleteRound = async (id) => {
    if (!window.confirm('คุณต้องการลบรอบการประเมินนี้ใช่หรือไม่?')) return;
    try {
      await api.delete(`/admin/evaluation-rounds/${id}`);
      setSuccessMsg('ลบรอบการประเมินเรียบร้อยแล้ว');
      loadRounds();
    } catch (err) {
      setError(err.response?.data?.message || 'ไม่สามารถลบรอบการประเมินได้');
    }
  };

  const formatDate = (d) => {
    if (!d) return '-';
    try {
      return new Date(d).toLocaleDateString('th-TH');
    } catch {
      return d;
    }
  };

  return (
    <ScheduleShell embedded={embedded} open={open} onClose={onClose} fullWidth maxWidth="md"
      PaperProps={{ sx: { m: 2, borderRadius: '1rem', p: 0, boxShadow: 24 } }}>
      <DialogTitle sx={embedded ? { p: 0, pb: 1.5, display: 'flex', justifyContent: 'flex-end' } : { px: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, pb: 1.5 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
          <Typography component="span" style={{ display: embedded ? 'none' : undefined }} sx={{ fontWeight: 700, fontSize: { xs: '1rem', sm: '1.125rem' }, color: 'var(--coop-text)', lineHeight: 1.4 }}>
            จัดการรอบการประเมินนักศึกษา
            <Box component="span" sx={{ display: 'block', fontSize: '0.75rem', color: 'var(--coop-muted)', fontWeight: 500 }}>(Evaluation Rounds)</Box>
          </Typography>
          <IconButton size="small" onClick={onClose} style={{ display: embedded ? 'none' : undefined }} aria-label="ปิด" sx={{ color: 'var(--coop-muted)', flexShrink: 0 }}>
            <XMarkIcon style={{ width: 20, height: 20 }} />
          </IconButton>
        </Box>
        {!formOpen && (
          <Button
            variant="contained"
            startIcon={<PlusIcon style={{ width: 18, height: 18 }} />}
            onClick={() => handleOpenForm(null)}
            sx={{
              mt: 1.5, width: { xs: '100%', sm: 'auto' }, height: 40, px: 2,
              bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' }, fontWeight: 600,
              borderRadius: '0.75rem', textTransform: 'none', boxShadow: 'none',
              fontSize: { xs: '0.78rem', sm: '0.875rem' }, whiteSpace: 'nowrap',
            }}
          >
            สร้างรอบประเมินใหม่
          </Button>
        )}
      </DialogTitle>

      <DialogContent dividers={!embedded} sx={{ py: 2.5 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
        {successMsg && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccessMsg('')}>{successMsg}</Alert>}

        {formOpen ? (
          <Box component="form" onSubmit={handleSaveRound} sx={{ p: 2, bgcolor: 'var(--coop-surface-nested)', borderRadius: 2, border: '1px solid var(--coop-border)' }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 2, color: 'var(--coop-text)' }}>
              {editingRound ? 'แก้ไขรอบการประเมิน' : 'สร้างรอบการประเมินใหม่'}
            </Typography>
            <Stack spacing={2}>
              <TextField
                fullWidth
                required
                size="small"
                label="ชื่อรอบการประเมิน"
                value={formData.title}
                onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                placeholder="เช่น รอบประเมินผลการฝึกงาน ภาคเรียนที่ 1/2569"
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  size="small"
                  label="ปีการศึกษา"
                  value={formData.academicYear}
                  onChange={(e) => setFormData(prev => ({ ...prev, academicYear: e.target.value }))}
                  placeholder="เช่น 2569"
                  sx={{ flex: 1 }}
                />
                <TextField
                  size="small"
                  label="ภาคเรียน"
                  value={formData.semester}
                  onChange={(e) => setFormData(prev => ({ ...prev, semester: e.target.value }))}
                  placeholder="เช่น 1 หรือ 2"
                  sx={{ flex: 1 }}
                />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  fullWidth
                  required
                  type="date"
                  size="small"
                  label="วันที่เริ่มต้นรอบประเมิน"
                  value={formData.startDate}
                  onChange={(e) => setFormData(prev => ({ ...prev, startDate: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
                <TextField
                  fullWidth
                  required
                  type="date"
                  size="small"
                  label="วันที่สิ้นสุดรอบประเมิน"
                  value={formData.endDate}
                  onChange={(e) => setFormData(prev => ({ ...prev, endDate: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
              </Stack>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.isActive}
                    onChange={(e) => setFormData(prev => ({ ...prev, isActive: e.target.checked }))}
                    color="primary"
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    เปิดใช้งานเป็นรอบปัจจุบัน (Active Round)
                  </Typography>
                }
              />
              <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 1 }}>
                <Button variant="outlined" size="small" onClick={() => setFormOpen(false)}>
                  ยกเลิก
                </Button>
                <Button variant="contained" size="small" type="submit" sx={{ bgcolor: '#4f46e5', fontWeight: 700 }}>
                  {editingRound ? 'บันทึกการแก้ไข' : 'บันทึกรอบใหม่'}
                </Button>
              </Stack>
            </Stack>
          </Box>
        ) : (
          <>
            {rounds.length === 0 ? (
              <Box className="sched-empty-panel">
                {loading ? 'กำลังโหลดข้อมูล...' : 'ยังไม่มีการกำหนดรอบการประเมิน กดปุ่ม "สร้างรอบประเมินใหม่" ด้านบน'}
              </Box>
            ) : (
              <>
                {/* Desktop: ตาราง */}
                <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, display: { xs: 'none', sm: 'block' } }}>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: 'var(--coop-thead-bg)' }}>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700 }}>ชื่อรอบการประเมิน</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>ภาค/ปี</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>ช่วงวันที่เปิดประเมิน</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>สถานะ</TableCell>
                        <TableCell align="center" sx={{ fontWeight: 700 }}>จัดการ</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rounds.map((r) => (
                        <TableRow key={r.id} hover>
                          <TableCell sx={{ fontWeight: 600 }}>{r.title}</TableCell>
                          <TableCell>{r.semester ? `${r.semester}/${r.academicYear || ''}` : (r.academicYear || '-')}</TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
                              {formatDate(r.startDate)} - {formatDate(r.endDate)}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {r.isActive ? (
                              <Chip label="เปิดใช้งานอยู่" color="success" size="small" sx={{ fontWeight: 600 }} />
                            ) : (
                              <Chip label="ปิด" size="small" sx={{ bgcolor: 'var(--coop-surface-nested)', color: 'var(--coop-muted)', border: '1px solid var(--coop-border)' }} />
                            )}
                          </TableCell>
                          <TableCell align="center">
                            <IconButton
                              size="small"
                              aria-label={`จัดการรอบการประเมิน ${r.title}`}
                              aria-haspopup="menu"
                              title="จัดการ"
                              onClick={(e) => { e.stopPropagation(); setActionMenu({ anchor: e.currentTarget, round: r }); }}
                              sx={{ p: 0.75, color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' }, '&:active': { bgcolor: 'var(--coop-surface-hover)' } }}
                            >
                              <MoreVertical className="w-4 h-4" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>

                <Menu
                  anchorEl={actionMenu.anchor}
                  open={Boolean(actionMenu.anchor)}
                  onClose={() => setActionMenu({ anchor: null, round: null })}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                  <MenuItem onClick={() => { handleOpenForm(actionMenu.round); setActionMenu({ anchor: null, round: null }); }}>
                    <PencilSquareIcon style={{ width: 16, height: 16, marginRight: 10, color: 'var(--coop-primary)' }} /> แก้ไข
                  </MenuItem>
                  <MenuItem onClick={() => { handleDeleteRound(actionMenu.round?.id); setActionMenu({ anchor: null, round: null }); }} sx={{ color: 'var(--coop-danger)' }}>
                    <TrashIcon style={{ width: 16, height: 16, marginRight: 10 }} /> ลบ
                  </MenuItem>
                </Menu>

                {/* Mobile: Card List */}
                <Stack spacing={1.5} sx={{ display: { xs: 'flex', sm: 'none' } }}>
                  {rounds.map((r) => (
                    <Box key={r.id} sx={{ p: 2, borderRadius: '0.875rem', border: '1px solid var(--coop-border)', bgcolor: 'var(--coop-surface-nested)' }}>
                      <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--coop-text)', mb: 0.5 }}>
                        {r.title}
                      </Typography>
                      <Stack direction="row" spacing={0.75} sx={{ mb: 1, flexWrap: 'wrap' }}>
                        <Chip size="small" label={`ภาค ${r.semester || '-'} / ${r.academicYear || '-'}`}
                          sx={{ bgcolor: 'var(--coop-surface)', color: 'var(--coop-text-secondary)', fontWeight: 600, fontSize: '0.68rem', height: 22 }} />
                        {r.isActive ? (
                          <Chip label="เปิดใช้งานอยู่" color="success" size="small" sx={{ fontWeight: 600, fontSize: '0.68rem', height: 22 }} />
                        ) : (
                          <Chip label="ปิด" size="small" sx={{ bgcolor: 'var(--coop-surface)', color: 'var(--coop-muted)', fontSize: '0.68rem', height: 22 }} />
                        )}
                      </Stack>
                      <Typography sx={{ fontSize: '0.75rem', color: 'var(--coop-muted)', mb: 1.5 }}>
                        {formatDate(r.startDate)} - {formatDate(r.endDate)}
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        <Button size="small" variant="outlined" onClick={() => handleOpenForm(r)}
                          startIcon={<PencilSquareIcon style={{ width: 14, height: 14 }} />}
                          sx={{ fontSize: '0.7rem', fontWeight: 600, borderRadius: 1.5, textTransform: 'none', color: 'var(--coop-text-secondary)', borderColor: 'var(--coop-border)' }}>
                          แก้ไข
                        </Button>
                        <Button size="small" variant="outlined" color="error" onClick={() => handleDeleteRound(r.id)}
                          startIcon={<TrashIcon style={{ width: 14, height: 14 }} />}
                          sx={{ fontSize: '0.7rem', fontWeight: 600, borderRadius: 1.5, textTransform: 'none' }}>
                          ลบ
                        </Button>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </>
            )}
          </>
        )}
      </DialogContent>

      {!embedded && <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2 }}>
        <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
          <ModalCancelButton onClick={onClose}>ปิดหน้าต่าง</ModalCancelButton>
        </ModalActions>
      </DialogActions>}
    </ScheduleShell>
  );
};

export default AdminEvaluationRoundsModal;
