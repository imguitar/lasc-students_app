import React, { useEffect, useState } from 'react';
import { advisorService, departmentService } from '../services';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useToast } from '../components/ui/use-toast';
import { 
  UserCircle, Search, ExternalLink, Mail, Phone, 
  BookOpen, Star, ChevronDown, ChevronRight, CheckCircle2, Bot, Building2, Layers, 
  LayoutGrid, Table, ArrowLeft, ArrowRight, User
} from 'lucide-react';

const getFileUrl = (filePath) => {
  if (!filePath) return '';
  if (filePath.startsWith('http://') || filePath.startsWith('https://')) return filePath;
  const backendBase = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '') : '';
  return `${backendBase}${filePath.startsWith('/') ? filePath : '/' + filePath}`;
};

const getUniqueFaculties = (departmentsList) => {
  const faculties = new Set(departmentsList.map(d => d.faculty_name).filter(Boolean));
  return Array.from(faculties);
};

const Advisors = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [departmentsList, setDepartmentsList] = useState([]);
  const [viewMode, setViewMode] = useState('drilldown'); // 'drilldown' หรือ 'table'
  const [drillStep, setDrillStep] = useState(1); // 1: คณะ, 2: สาขา, 3: รายชื่ออาจารย์
  const [filters, setFilters] = useState({
    faculty: '',
    department_id: '',
    isActive: ''
  });

  useEffect(() => {
    fetchDepartments();
    fetchAdvisors();
  }, [filters]);

  const fetchDepartments = async () => {
    try {
      const response = await departmentService.getAll();
      if (response.success) {
        setDepartmentsList(response.data);
      }
    } catch (error) {
      console.error('Failed to fetch departments:', error);
    }
  };

  const fetchAdvisors = async () => {
    setLoading(true);
    try {
      const response = await advisorService.getAll(filters);
      if (response.success) {
        // Apply client side search filter
        let data = response.data;
        if (search) {
          data = data.filter(adv => 
            adv.name.toLowerCase().includes(search.toLowerCase()) ||
            adv.advisor_id.includes(search) ||
            adv.specialization?.some(s => s.toLowerCase().includes(search.toLowerCase()))
          );
        }
        setAdvisors(data);
      }
    } catch (error) {
      toast({
        variant: "destructive",
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถดึงข้อมูลอาจารย์ที่ปรึกษาได้"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchAdvisors();
  };

  const handleClearFilters = () => {
    setSearch('');
    setFilters({ faculty: '', department_id: '', isActive: '' });
  };

  const allFaculties = Array.from(new Set([
    ...getUniqueFaculties(departmentsList),
    ...advisors.map(a => a.faculty).filter(Boolean)
  ])).filter(Boolean);

  const availableDepartments = departmentsList.filter(d => !filters.faculty || d.faculty_name === filters.faculty);
  const activeCount = advisors.filter(a => a.isActive !== false).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-100/50 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <UserCircle className="text-purple-600 h-7 w-7" />
            อาจารย์ที่ปรึกษา
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            ค้นหาตามสาขาวิชา ข้อมูลบุคลากรมาจาก LASC ERP
          </p>
        </div>
        
        {user?.role === 'admin' && (
          <a href={user.staff_admin_url} className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium self-start sm:self-auto">
            <ExternalLink size={16} aria-hidden="true" />
            <span>จัดการอาจารย์ใน LASC ERP</span>
          </a>
        )}
      </div>

      {/* Dynamic Summary Dashboard Cards (Requirement 9) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Advisors */}
        <div className="bg-gradient-to-br from-purple-600 to-indigo-700 text-white p-5 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center justify-between opacity-80 text-xs font-semibold">
            <span>อาจารย์ทั้งหมด</span>
            <UserCircle size={18} />
          </div>
          <div className="text-3xl font-extrabold tracking-tight">
            {advisors.length} <span className="text-sm font-normal opacity-80">ท่าน</span>
          </div>
          <p className="text-[11px] text-purple-200 truncate">
            {filters.faculty ? (filters.department_id ? `${departmentsList.find(d => d.department_id === filters.department_id)?.department_name || ''}` : filters.faculty) : 'ภาพรวมทั้งระบบ'}
          </p>
        </div>

        {/* Faculties Count */}
        <div className="bg-white border border-purple-100 p-5 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold">
            <span>คณะ</span>
            <Building2 size={18} className="text-purple-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900 truncate">
            {filters.faculty ? (
              <span className="text-sm font-bold text-purple-700 block truncate" title={filters.faculty}>{filters.faculty}</span>
            ) : (
              <span>{allFaculties.length || 1} <span className="text-sm font-normal text-gray-400">คณะ</span></span>
            )}
          </div>
          <p className="text-[11px] text-gray-400">
            {filters.faculty ? 'คณะที่เลือก' : 'คณะทั้งหมดในระบบ'}
          </p>
        </div>

        {/* Departments Count */}
        <div className="bg-white border border-purple-100 p-5 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold">
            <span>สาขาวิชา</span>
            <BookOpen size={18} className="text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900 truncate">
            {filters.department_id ? (
              <span className="text-sm font-bold text-blue-700 block truncate">
                {departmentsList.find(d => d.department_id === filters.department_id)?.department_name || '-'}
              </span>
            ) : (
              <span>{availableDepartments.length} <span className="text-sm font-normal text-gray-400">สาขา</span></span>
            )}
          </div>
          <p className="text-[11px] text-gray-400">
            {filters.department_id ? 'สาขาวิชาที่เลือก' : (filters.faculty ? `สาขาใน${filters.faculty}` : 'สาขาทั้งหมด')}
          </p>
        </div>

        {/* Active Advisors */}
        <div className="bg-white border border-purple-100 p-5 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold">
            <span>สถานะปฏิบัติงาน</span>
            <CheckCircle2 size={18} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900">
            {activeCount} <span className="text-sm font-normal text-gray-400">ท่าน</span>
          </div>
          <p className="text-[11px] text-gray-400">
            ปฏิบัติงานปกติ (Active)
          </p>
        </div>
      </div>

      {/* View Mode & Drill-down Navigation Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-purple-100/70 shadow-sm">
        {viewMode === 'drilldown' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs py-1">
            <button
              onClick={() => {
                setFilters({ faculty: '', department_id: '', isActive: '' });
                setDrillStep(1);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors shrink-0 ${drillStep === 1 ? 'bg-purple-600 text-white' : 'text-gray-600 hover:bg-purple-50'}`}
            >
              <Building2 size={13} />
              1. เลือกคณะ
            </button>
            <ChevronRight size={14} className="text-gray-400 shrink-0" />
            <button
              onClick={() => {
                if (filters.faculty) {
                  setFilters(prev => ({ ...prev, department_id: '' }));
                  setDrillStep(2);
                }
              }}
              disabled={!filters.faculty}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors shrink-0 ${drillStep === 2
                  ? 'bg-purple-600 text-white'
                  : filters.faculty ? 'text-gray-700 hover:bg-purple-50' : 'text-gray-300 cursor-not-allowed'
                }`}
            >
              <BookOpen size={13} />
              2. {filters.faculty ? (filters.faculty.length > 15 ? filters.faculty.substring(0, 15) + '...' : filters.faculty) : 'เลือกสาขา'}
            </button>
            <ChevronRight size={14} className="text-gray-400 shrink-0" />
            <button
              onClick={() => {
                if (filters.faculty) setDrillStep(3);
              }}
              disabled={!filters.faculty}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors shrink-0 ${drillStep === 3
                  ? 'bg-purple-600 text-white'
                  : filters.faculty ? 'text-gray-700 hover:bg-purple-50' : 'text-gray-300 cursor-not-allowed'
                }`}
            >
              <UserCircle size={13} />
              3. รายชื่ออาจารย์ ({advisors.length})
            </button>
          </div>
        ) : (
          <div className="text-xs font-semibold text-gray-700 px-2 flex items-center gap-2">
            <Table size={15} className="text-purple-600" />
            มุมมองตารางรวม ({advisors.length} ท่าน)
          </div>
        )}

        {/* View Switcher */}
        <div className="flex items-center bg-purple-50 p-1 rounded-xl border border-purple-100 shrink-0 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('drilldown')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${viewMode === 'drilldown'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-gray-500 hover:text-purple-600'
              }`}
          >
            <LayoutGrid size={13} /> เลือกตามขั้นตอน
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${viewMode === 'table'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-gray-500 hover:text-purple-600'
              }`}
          >
            <Table size={13} /> ตารางข้อมูล
          </button>
        </div>
      </div>

      {/* ======================= VIEW MODE 1: DRILLDOWN STEP ======================= */}
      {viewMode === 'drilldown' && (
        <div className="space-y-4">
          {/* STEP 1: คณะ */}
          {drillStep === 1 && (
            <div className="bg-white border border-purple-100/70 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-purple-50 pb-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs flex items-center justify-center font-bold">1</span>
                    เลือกคณะ (Faculty)
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">เลือกคณะเพื่อดูสาขาวิชาและรายชื่ออาจารย์</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {allFaculties.map((fac) => {
                  const count = advisors.filter(a => a.faculty === fac).length;
                  return (
                    <div
                      key={fac}
                      onClick={() => {
                        setFilters(prev => ({ ...prev, faculty: fac, department_id: '' }));
                        setDrillStep(2);
                      }}
                      className="border-2 border-purple-100 hover:border-purple-500 hover:shadow-md bg-gradient-to-br from-white to-purple-50/30 p-5 rounded-2xl cursor-pointer transition-all flex flex-col justify-between group"
                    >
                      <div className="space-y-2">
                        <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold group-hover:scale-110 transition-transform">
                          <Building2 size={20} />
                        </div>
                        <h3 className="font-bold text-gray-900 text-sm group-hover:text-purple-700 transition-colors">
                          {fac}
                        </h3>
                      </div>
                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-purple-50 text-xs">
                        <span className="font-semibold text-purple-700 bg-purple-100/60 px-2 py-0.5 rounded-full">
                          {count} ท่าน
                        </span>
                        <span className="text-purple-600 font-medium group-hover:translate-x-1 transition-transform flex items-center gap-0.5">
                          เลือกคณะ &rarr;
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: สาขาวิชา */}
          {drillStep === 2 && (
            <div className="bg-white border border-purple-100/70 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-50 pb-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs flex items-center justify-center font-bold">2</span>
                    เลือกสาขาวิชา — {filters.faculty}
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">เลือกสาขาวิชาเพื่อดูรายชื่ออาจารย์ประจำสาขา</p>
                </div>
                <Button
                  onClick={() => setDrillStep(1)}
                  variant="ghost"
                  size="sm"
                  className="text-gray-500 hover:text-purple-700 text-xs self-start sm:self-auto flex items-center gap-1"
                >
                  <ArrowLeft size={14} /> กลับไปเลือกคณะ
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {availableDepartments.map((dept) => {
                  const count = advisors.filter(a => a.department_id === dept.department_id || a.department === dept.department_name).length;
                  return (
                    <div
                      key={dept.department_id}
                      onClick={() => {
                        setFilters(prev => ({ ...prev, department_id: dept.department_id }));
                        setDrillStep(3);
                      }}
                      className="border-2 border-purple-100 hover:border-purple-500 hover:shadow-md bg-gradient-to-br from-white to-blue-50/20 p-5 rounded-2xl cursor-pointer transition-all flex flex-col justify-between group"
                    >
                      <div className="space-y-2">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold group-hover:scale-110 transition-transform">
                          <BookOpen size={20} />
                        </div>
                        <h3 className="font-bold text-gray-900 text-sm group-hover:text-blue-700 transition-colors">
                          {dept.department_name}
                        </h3>
                      </div>
                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-purple-50 text-xs">
                        <span className="font-semibold text-blue-700 bg-blue-100/60 px-2 py-0.5 rounded-full">
                          {count} ท่าน
                        </span>
                        <span className="text-blue-600 font-medium group-hover:translate-x-1 transition-transform flex items-center gap-0.5">
                          เลือกสาขา &rarr;
                        </span>
                      </div>
                    </div>
                  );
                })}

                {/* All departments card */}
                <div
                  onClick={() => {
                    setFilters(prev => ({ ...prev, department_id: '' }));
                    setDrillStep(3);
                  }}
                  className="border-2 border-purple-200 hover:border-purple-600 hover:shadow-md bg-purple-50/40 p-5 rounded-2xl cursor-pointer transition-all flex flex-col justify-between items-center text-center group"
                >
                  <div className="w-10 h-10 rounded-xl bg-purple-200 text-purple-800 flex items-center justify-center font-bold group-hover:scale-110 transition-transform mb-2">
                    <Layers size={20} />
                  </div>
                  <h3 className="font-bold text-purple-900 text-sm">ทุกสาขาวิชาในคณะนี้</h3>
                  <span className="font-semibold text-purple-800 bg-purple-200/60 px-3 py-0.5 rounded-full text-xs mt-3">
                    {advisors.length} ท่าน
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: รายชื่ออาจารย์ (Card View with Avatars) */}
          {drillStep === 3 && (
            <div className="space-y-4">
              {/* Filter / Search bar in step 3 */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3 top-3 text-gray-400" />
                  <Input
                    placeholder="ค้นหาชื่ออาจารย์, รหัส, ความเชี่ยวชาญ..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 border-purple-100 rounded-xl h-10"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => setDrillStep(2)}
                    variant="outline"
                    size="sm"
                    className="border-purple-200 text-purple-700 text-xs rounded-xl h-10 flex items-center gap-1"
                  >
                    <ArrowLeft size={14} /> เปลี่ยนสาขาวิชา
                  </Button>
                  <Button
                    onClick={handleClearFilters}
                    variant="ghost"
                    size="sm"
                    className="text-gray-500 text-xs rounded-xl h-10"
                  >
                    ล้างตัวกรอง
                  </Button>
                </div>
              </div>

              {/* Advisor Cards Grid (Requirement 8, 9) */}
              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-3">
                  <div className="w-8 h-8 rounded-full border-4 border-purple-100 border-t-purple-600 animate-spin" />
                  <span className="text-xs text-gray-400">กำลังโหลดข้อมูลอาจารย์...</span>
                </div>
              ) : advisors.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-purple-100 p-8 space-y-2">
                  <UserCircle size={40} className="mx-auto text-purple-300" />
                  <p className="text-sm font-bold text-gray-700">ไม่พบรายชื่ออาจารย์ในเงื่อนไขนี้</p>
                  <p className="text-xs text-gray-400">ลองเปลี่ยนคำค้นหา หรือเลือกสาขาวิชาอื่น</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {advisors.map((adv) => {
                    const avatarUrl = getFileUrl(adv.avatar_url);
                    const initials = (adv.first_name || adv.name || 'A').charAt(0).toUpperCase();

                    return (
                      <div 
                        key={adv.id} 
                        className="border border-purple-100/80 rounded-2xl bg-white shadow-sm hover:shadow-md transition-all p-5 flex flex-col items-center text-center group relative"
                      >
                        {/* รูปอาจารย์ (Avatar with graceful fallback) */}
                        <div className="w-24 h-24 rounded-2xl bg-purple-50 border-2 border-purple-100 overflow-hidden flex items-center justify-center mb-3 shadow-inner relative">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={adv.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.target.style.display = 'none';
                                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                              }}
                            />
                          ) : null}
                          <div
                            className={`w-full h-full bg-gradient-to-tr from-purple-600 to-indigo-600 text-white font-bold text-xl items-center justify-center ${avatarUrl ? 'hidden' : 'flex'}`}
                          >
                            {initials}
                          </div>
                        </div>

                        {/* Advisor Info */}
                        <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full mb-1">
                          {adv.advisor_id}
                        </span>
                        <h4 className="font-bold text-gray-900 text-sm line-clamp-1 group-hover:text-purple-700 transition-colors">
                          {adv.name}
                        </h4>

                        {adv.is_department_head && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 my-1">
                            <span>👑 ประธานสาขา</span>
                          </span>
                        )}

                        <p className="text-xs text-gray-500 mt-1 line-clamp-1">
                          {adv.department || '-'}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {adv.faculty || '-'}
                        </p>

                        {/* Specializations */}
                        {adv.specialization?.length > 0 && (
                          <div className="flex flex-wrap gap-1 justify-center mt-2">
                            {adv.specialization.slice(0, 2).map((spec, idx) => (
                              <span key={idx} className="text-[10px] bg-amber-50 text-amber-800 border border-amber-100 px-1.5 py-0.5 rounded-md font-medium">
                                {spec}
                              </span>
                            ))}
                            {adv.specialization.length > 2 && (
                              <span className="text-[10px] bg-gray-100 text-gray-500 px-1 py-0.5 rounded-md">
                                +{adv.specialization.length - 2}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Contacts */}
                        <div className="mt-3 pt-3 border-t border-purple-50 w-full text-xs space-y-1">
                          <p className="text-[11px] text-gray-500 truncate" title={adv.email}>
                            ✉️ {adv.email}
                          </p>
                          {adv.phone && (
                            <p className="text-[11px] text-gray-400 truncate">
                              📞 {adv.phone}
                            </p>
                          )}
                        </div>

                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================= VIEW MODE 2: TABLE ======================= */}
      {viewMode === 'table' && (
        <div className="space-y-4">
          {/* Search & Filter Card */}
          <div className="bg-white/70 backdrop-blur-md border border-purple-100/50 rounded-2xl p-5 shadow-sm space-y-4">
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400 h-full w-5" />
                <Input
                  type="text"
                  placeholder="ค้นหาชื่ออาจารย์, รหัสประจำตัว หรือความเชี่ยวชาญเฉพาะทาง..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10 h-11 border-purple-100/80 rounded-xl focus:ring-purple-500 bg-white/50"
                />
              </div>
              <Button type="submit" className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl h-11 px-6 shadow-sm">
                ค้นหา
              </Button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
              {/* Faculty Filter */}
              <div className="space-y-1">
                <Label className="text-gray-500 text-xs font-semibold">คณะ</Label>
                <select
                  value={filters.faculty}
                  onChange={(e) => setFilters({ ...filters, faculty: e.target.value, department_id: '' })}
                  className="flex h-10 w-full rounded-xl border border-purple-100/80 bg-white/50 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  <option value="">ทั้งหมด</option>
                  {allFaculties.map((fac) => (
                    <option key={fac} value={fac}>{fac}</option>
                  ))}
                </select>
              </div>

              {/* Department Filter */}
              <div className="space-y-1">
                <Label className="text-gray-500 text-xs font-semibold">สาขาวิชา/ภาควิชา</Label>
                <select
                  value={filters.department_id || ''}
                  onChange={(e) => setFilters({ ...filters, department_id: e.target.value })}
                  className="flex h-10 w-full rounded-xl border border-purple-100/80 bg-white/50 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                  disabled={!filters.faculty}
                >
                  <option value="">ทั้งหมด</option>
                  {departmentsList.filter(d => !filters.faculty || d.faculty_name === filters.faculty).map((dept) => (
                    <option key={dept.department_id} value={dept.department_id}>{dept.department_name}</option>
                  ))}
                </select>
              </div>

              {/* Status Filter */}
              <div className="space-y-1">
                <Label className="text-gray-500 text-xs font-semibold">สถานะการปฏิบัติงาน</Label>
                <select
                  value={filters.isActive}
                  onChange={(e) => setFilters({ ...filters, isActive: e.target.value })}
                  className="flex h-10 w-full rounded-xl border border-purple-100/80 bg-white/50 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  <option value="">ทั้งหมด</option>
                  <option value="true">ปฏิบัติงานอยู่ (Active)</option>
                  <option value="false">ไม่ปฏิบัติงาน (Inactive)</option>
                </select>
              </div>
            </div>

            {(filters.faculty || filters.department_id || filters.isActive || search) && (
              <div className="flex justify-end pt-1">
                <Button
                  onClick={handleClearFilters}
                  variant="ghost"
                  className="text-purple-600 hover:text-purple-800 hover:bg-purple-50 text-xs font-semibold h-8 rounded-lg"
                >
                  ล้างตัวกรองทั้งหมด
                </Button>
              </div>
            )}
          </div>

          {/* Data Table */}
          <div className="bg-white border border-purple-100/40 rounded-2xl overflow-hidden shadow-sm">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-24 space-y-4">
                <div className="w-10 h-10 rounded-full border-4 border-purple-100 border-t-purple-600 animate-spin" />
                <span className="text-gray-400 text-xs font-medium animate-pulse">กำลังโหลดข้อมูลอาจารย์...</span>
              </div>
            ) : advisors.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-purple-50/50 border-b border-purple-100/50 text-xs text-purple-900 uppercase tracking-wider font-semibold">
                      <th className="py-4 px-6">รหัสประจำตัว</th>
                      <th className="py-4 px-6">ชื่อ-นามสกุล</th>
                      <th className="py-4 px-6">สังกัดคณะ / ภาควิชา</th>
                      <th className="py-4 px-6">ความเชี่ยวชาญ (Specialization)</th>
                      <th className="py-4 px-6">ข้อมูลติดต่อ</th>
                      <th className="py-4 px-6 text-center">สถานะ</th>

                    </tr>
                  </thead>
                  <tbody className="divide-y divide-purple-50/50 text-sm text-gray-700">
                    {advisors.map((adv) => {
                      const avatarUrl = getFileUrl(adv.avatar_url);
                      const initials = (adv.first_name || adv.name || 'A').charAt(0).toUpperCase();

                      return (
                        <tr key={adv.id} className="hover:bg-purple-50/10 transition-colors">
                          <td className="py-4 px-6 font-semibold text-gray-900">{adv.advisor_id}</td>
                          <td className="py-4 px-6 font-medium">
                            <div className="flex items-center gap-3">
                              {avatarUrl ? (
                                <img
                                  src={avatarUrl}
                                  alt={adv.name}
                                  className="w-10 h-10 rounded-full object-cover border border-purple-100 shadow-sm shrink-0"
                                  onError={(e) => {
                                    e.target.style.display = 'none';
                                    if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                                  }}
                                />
                              ) : null}
                              <div
                                className={`w-10 h-10 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 text-white font-bold text-xs items-center justify-center shadow-sm shrink-0 ${avatarUrl ? 'hidden' : 'flex'}`}
                              >
                                {initials}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-gray-900">{adv.name}</span>
                                {adv.is_department_head && (
                                  <span 
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 shadow-xs" 
                                    title={`ประธานสาขาวิชา ${adv.head_of_department || ''}`}
                                  >
                                    <span>👑</span>
                                    <span>ประธานสาขา</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 leading-tight">
                            <div className="text-xs text-gray-900 font-semibold">{adv.faculty}</div>
                            <span className="text-xs text-gray-400 font-medium">{adv.department}</span>
                          </td>
                          <td className="py-4 px-6 max-w-xs">
                            {adv.specialization?.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {adv.specialization.map((spec, idx) => (
                                  <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-100/50">
                                    <Star size={8} className="mr-1 text-amber-500 fill-amber-500" />
                                    {spec}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400 italic">ไม่ระบุความเชี่ยวชาญ</span>
                            )}
                          </td>
                          <td className="py-4 px-6 leading-tight space-y-1">
                            <div className="text-xs text-gray-500 font-medium">✉️ {adv.email}</div>
                            {adv.phone && (
                              <div className="text-xs text-gray-400 font-medium">📞 {adv.phone}</div>
                            )}
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              adv.isActive 
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                : 'bg-gray-50 text-gray-500 border-gray-100'
                            }`}>
                              {adv.isActive ? 'ปฏิบัติงานปกติ' : 'พักการปฏิบัติงาน'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-20 text-gray-400">
                <UserCircle size={40} className="mx-auto text-purple-200 mb-3" />
                <p className="text-base font-bold text-gray-600">ไม่พบข้อมูลอาจารย์</p>
                <p className="text-xs text-gray-400 mt-1">กรุณาลองปรับเปลี่ยนตัวกรองข้อมูล หรือคำค้นหา</p>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};

export default Advisors;
