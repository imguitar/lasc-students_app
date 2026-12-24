import api from './api';

export const authService = {
  // ผู้ใช้ของเซสชันปัจจุบัน หรือ null เมื่อยังไม่เข้าสู่ระบบ
  getSessionUser: async () => {
    const response = await api.get('/auth/me', { validateStatus: (status) => status === 200 || status === 401 });
    return response.status === 200 ? response.data.data : null;
  },

  logout: () => api.post('/auth/logout'),

  // ข้อมูลติดต่อ รูป และรหัสผ่านของตนเอง (บันทึกที่บัญชีกลางของ LASC ERP)
  getContact: async () => (await api.get('/auth/contact')).data.data,
  updateContact: async (fields, expectedVersion) => (await api.patch('/auth/contact', { ...fields, expectedVersion })).data.data,
  changePassword: (currentPassword, newPassword) => api.post('/auth/password', { currentPassword, newPassword }),
  setAvatar: async (dataUrl) => (await api.put('/auth/avatar', { dataUrl })).data.data.avatar,
  removeAvatar: () => api.delete('/auth/avatar')
};

export const studentService = {
  getAll: async (params) => {
    const response = await api.get('/students', { params });
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/students/${id}`);
    return response.data;
  },

  getByCode: async (code) => {
    const response = await api.get(`/students/code/${code}`);
    return response.data;
  },

  create: async (data) => {
    const response = await api.post('/students', data);
    return response.data;
  },

  update: async (id, data) => {
    const response = await api.put(`/students/${id}`, data);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/students/${id}`);
    return response.data;
  },

  promoteToAlumni: async (id, data) => {
    const response = await api.post(`/students/${id}/promote`, data);
    return response.data;
  },

  // Resume
  getResume: async (id) => {
    const response = await api.get(`/students/${id}/resume`);
    return response.data;
  },

  updateResume: async (id, data) => {
    const response = await api.put(`/students/${id}/resume`, data);
    return response.data;
  },

  getResumeWorks: async (id) => {
    const response = await api.get(`/students/${id}/resume/works`);
    return response.data;
  },

  updateResumeWorks: async (id, portfolioWorkIds) => {
    const response = await api.put(`/students/${id}/resume/works`, { portfolio_work_ids: portfolioWorkIds });
    return response.data;
  },

  addResumeWork: async (id, portfolioWorkId) => {
    const response = await api.post(`/students/${id}/resume/works`, { portfolio_work_id: portfolioWorkId });
    return response.data;
  },

  removeResumeWork: async (id, portfolioWorkId) => {
    const response = await api.delete(`/students/${id}/resume/works/${portfolioWorkId}`);
    return response.data;
  },

  // Skills
  getSkills: async (id) => {
    const response = await api.get(`/students/${id}/skills`);
    return response.data;
  },

  addSkill: async (id, data) => {
    const response = await api.post(`/students/${id}/skills`, data);
    return response.data;
  },

  deleteSkill: async (id, skillId) => {
    const response = await api.delete(`/students/${id}/skills/${skillId}`);
    return response.data;
  },

  // Educations
  getEducations: async (id) => {
    const response = await api.get(`/students/${id}/educations`);
    return response.data;
  },

  createEducation: async (id, data) => {
    const response = await api.post(`/students/${id}/educations`, data);
    return response.data;
  },

  updateEducation: async (id, educationId, data) => {
    const response = await api.put(`/students/${id}/educations/${educationId}`, data);
    return response.data;
  },

  deleteEducation: async (id, educationId) => {
    const response = await api.delete(`/students/${id}/educations/${educationId}`);
    return response.data;
  },

  // Internships
  getInternships: async (id) => {
    const response = await api.get(`/students/${id}/internships`);
    return response.data;
  },

  createInternship: async (id, data) => {
    const response = await api.post(`/students/${id}/internships`, data);
    return response.data;
  },

  updateInternship: async (id, internshipId, data) => {
    const response = await api.put(`/students/${id}/internships/${internshipId}`, data);
    return response.data;
  },

  deleteInternship: async (id, internshipId) => {
    const response = await api.delete(`/students/${id}/internships/${internshipId}`);
    return response.data;
  },

  // Semester Projects
  getProjects: async (id) => {
    const response = await api.get(`/students/${id}/projects`);
    return response.data;
  },

  createProject: async (id, data) => {
    const response = await api.post(`/students/${id}/projects`, data);
    return response.data;
  },

  updateProject: async (id, projectId, data) => {
    const response = await api.put(`/students/${id}/projects/${projectId}`, data);
    return response.data;
  },

  deleteProject: async (id, projectId) => {
    const response = await api.delete(`/students/${id}/projects/${projectId}`);
    return response.data;
  }
};

export const alumniService = {
  getAll: async (params) => {
    const response = await api.get('/alumni', { params });
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/alumni/${id}`);
    return response.data;
  },

  create: async (data) => {
    const response = await api.post('/alumni', data);
    return response.data;
  },

  update: async (id, data) => {
    const response = await api.put(`/alumni/${id}`, data);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/alumni/${id}`);
    return response.data;
  },

  // Employment
  addEmployment: async (data) => {
    const response = await api.post('/alumni/employment', data);
    return response.data;
  },

  updateEmployment: async (id, data) => {
    const response = await api.put(`/alumni/employment/${id}`, data);
    return response.data;
  },

  deleteEmployment: async (id) => {
    const response = await api.delete(`/alumni/employment/${id}`);
    return response.data;
  }
};

export const projectService = {
  getAll: async (params) => {
    const response = await api.get('/projects', { params });
    return response.data;
  },

  getPendingApprovals: async () => {
    const response = await api.get('/projects/approval/pending');
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/projects/${id}`);
    return response.data;
  },

  create: async (data) => {
    const response = await api.post('/projects', data);
    return response.data;
  },

  update: async (id, data) => {
    const response = await api.put(`/projects/${id}`, data);
    return response.data;
  },

  submitApproval: async (id) => {
    const response = await api.post(`/projects/${id}/submit-approval`);
    return response.data;
  },

  approve: async (id) => {
    const response = await api.post(`/projects/${id}/approve`);
    return response.data;
  },

  reject: async (id, data) => {
    const response = await api.post(`/projects/${id}/reject`, data);
    return response.data;
  },

  updateStatus: async (id, status) => {
    const response = await api.put(`/projects/${id}/status`, { status });
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/projects/${id}`);
    return response.data;
  }
};

export const skillService = {
  getAll: async (params) => {
    const response = await api.get('/skills', { params });
    return response.data;
  },

  create: async (data) => {
    const response = await api.post('/skills', data);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/skills/${id}`);
    return response.data;
  }
};

export const studentProjectService = {
  getAll: async (params) => {
    const response = await api.get('/student-projects', { params });
    return response.data;
  }
};

export const dashboardService = {
  getStats: async () => {
    const response = await api.get('/dashboard/stats');
    return response.data;
  },

  getAlumniByFaculty: async () => {
    const response = await api.get('/dashboard/alumni-by-faculty');
    return response.data;
  },

  getAlumniByYear: async () => {
    const response = await api.get('/dashboard/alumni-by-year');
    return response.data;
  },

  getStudentsByFaculty: async () => {
    const response = await api.get('/dashboard/students-by-faculty');
    return response.data;
  },

  getRecentAlumni: async () => {
    const response = await api.get('/dashboard/recent-alumni');
    return response.data;
  },

  getAwardedProjects: async () => {
    const response = await api.get('/dashboard/awarded-projects');
    return response.data;
  },

  getStudentReport: async (params) => {
    const response = await api.get('/dashboard/student-report', { params });
    return response.data;
  },

  getProjectReport: async (params) => {
    const response = await api.get('/dashboard/project-report', { params });
    return response.data;
  },

  getContactInfo: async () => {
    const response = await api.get('/dashboard/contact-info');
    return response.data;
  }
};

export const advisorService = {
  getAll: async (params) => {
    const response = await api.get('/advisors', { params });
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/advisors/${id}`);
    return response.data;
  }
};

export { departmentService } from './department.service';
export { facultyService } from './faculty.service';

export const uploadService = {
  // Avatar
  uploadAvatar: async (profileId, file) => {
    const formData = new FormData();
    formData.append('avatar', file);
    formData.append('profile_id', profileId);
    const response = await api.post('/upload/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  deleteAvatar: async (profileId) => {
    const response = await api.delete(`/upload/avatar/${profileId}`);
    return response.data;
  },

  // Project Files
  uploadProjectFile: async (projectId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post(`/upload/project-file/${projectId}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  getProjectFiles: async (projectId) => {
    const response = await api.get(`/upload/project-files/${projectId}`);
    return response.data;
  },

  deleteProjectFile: async (fileId) => {
    const response = await api.delete(`/upload/project-file/${fileId}`);
    return response.data;
  },

  // News & Events upload
  uploadNewsImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);
    const response = await api.post('/upload/news-image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  uploadNewsAttachment: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/upload/news-attachment', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  }
};

export { newsEventService } from './newsEvent.service';
export { chatBoardService } from './chatBoard.service';

// เข้าระบบศูนย์ฝึกประสบการณ์โดยไม่ต้องล็อกอินใหม่
// ระบบศูนย์ฝึกประสบการณ์ใช้เซสชันเดียวกัน จึงเปิดได้ทันที
export const COOP_URL = `${(import.meta.env.VITE_COOP_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5173/coop' : '/coop')).replace(/\/+$/, '')}/`;

// ระบบส่วนกลาง (LASC ERP) ใช้เซสชันเดียวกัน
export const ERP_URL = `${(import.meta.env.VITE_ERP_APP_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5199' : '/')).replace(/\/+$/, '')}/`;

export const promotionService = {
  preview: async (data) => {
    const response = await api.post('/admin/student-promotion/preview', data);
    return response.data;
  },

  execute: async (data) => {
    const response = await api.post('/admin/student-promotion/execute', data);
    return response.data;
  },

  getHistory: async () => {
    const response = await api.get('/admin/student-promotion/history');
    return response.data;
  },

  getBatchDetail: async (id) => {
    const response = await api.get(`/admin/student-promotion/history/${id}`);
    return response.data;
  },

  rollbackBatch: async (id) => {
    const response = await api.delete(`/admin/student-promotion/batch/${id}`);
    return response.data;
  }
};

export { notificationService } from './notification.service';

