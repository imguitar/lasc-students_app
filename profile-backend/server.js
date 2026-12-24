const http = require('http');
const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const { initSocket } = require('./socket');

// Load environment variables BEFORE importing prismaClient
// so DATABASE_URL is available when PrismaClient is instantiated
dotenv.config({ path: path.join(__dirname, '.env') });

const prisma = require('./prismaClient');

const app = express();
const server = http.createServer(app);

// CORS Configuration — ต้องอยู่ก่อนสุด เพื่อให้ preflight OPTIONS ตอบกลับเสมอ
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',').map((origin) => origin.trim()).filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    // เซสชันเป็นคุกกี้ร่วมกับ lasc-erp จึงต้องปฏิเสธคำขอจากเว็บอื่นก่อนถึง route
    callback(Object.assign(new Error('ไม่อนุญาตให้เรียกจากเว็บไซต์นี้'), { statusCode: 403 }));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'X-Requested-With'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: true }));



// Import Routes
const authRoutes = require('./routes/auth.routes');
const studentRoutes = require('./routes/student.routes');
const alumniRoutes = require('./routes/alumni.routes');
const projectRoutes = require('./routes/project.routes');
const advisorRoutes = require('./routes/advisor.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const importExportRoutes = require('./routes/importExport.routes');
const scrapeRoutes = require('./routes/scrape.routes');
const departmentRoutes = require('./routes/department.routes');
const facultyRoutes = require('./routes/faculty.routes');
const skillRoutes = require('./routes/skill.routes');
const studentProjectRoutes = require('./routes/studentProject.routes');
const uploadRoutes = require('./routes/upload.routes');
const newsEventRoutes = require('./routes/newsEvent.routes');
const chatBoardRoutes = require('./routes/chatBoard.routes');
const promotionRoutes = require('./routes/promotion.routes');
const notificationRoutes = require('./routes/notification.routes');
const { downloadNewsFile } = require('./utils/newsFiles');
const { notifyLiveNews } = require('./controllers/newsEvent.controller');

// Use Routes
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/alumni', alumniRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/advisors', advisorRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/data', importExportRoutes);
app.use('/api/scrape', scrapeRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/faculties', facultyRoutes);
app.use('/api/skills', skillRoutes);
app.use('/api/student-projects', studentProjectRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/news-events', newsEventRoutes);
app.use('/api/chat-board', chatBoardRoutes);
app.use('/api/admin/student-promotion', promotionRoutes);
app.use('/api/notifications', notificationRoutes);
app.get('/api/files/download', downloadNewsFile);

// Serve uploaded files as static assets
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check for the API and its database connection
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: 'ok',
      database: 'connected',
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
    });
  }
});

// Root route
app.get('/', (req, res) => {
  res.json({ message: 'Student Database Management System API' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  const status = err.statusCode || err.status || 500;
  if (status >= 500) console.error(err.stack);
  res.status(status).json({
    success: false,
    message: status >= 500 ? 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' : err.message,
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// Initialize Socket.IO
initSocket(server, corsOptions);

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`🚀 Server is running on port ${PORT} (with Socket.IO)`);
  });
  // ข่าวที่ตั้งเวลาเผยแพร่ไว้: แจ้งเตือนเมื่อถึงเวลา
  setInterval(() => notifyLiveNews().catch((error) => console.error('[News] แจ้งเตือนไม่สำเร็จ:', error.message)), 60000);
}

module.exports = server;
