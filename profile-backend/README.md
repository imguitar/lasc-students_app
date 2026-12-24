# Student Database Management System - Backend

## Setup Instructions

### Prerequisites
- Node.js 20 or higher
- The lasc-erp PostgreSQL database with all migrations applied

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set the environment variables listed in the [main README](../README.md#environment).

3. Run the server:
```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

Prisma only reads the schema (`prisma generate`). Never run `prisma db push` or `prisma migrate`: tables belong to `lasc-erp/migrations`.

## API Endpoints

### Authentication
- GET `/api/auth/login?to=/path` - Sign in at lasc-erp and return
- POST `/api/auth/logout` - Sign out of every app
- GET `/api/auth/me` - Get current user (requires auth)

### Students
- GET `/api/students` - Get all students
- GET `/api/students/:id` - Get single student
- GET `/api/students/code/:student_id` - Get student by student ID
- POST `/api/students` - Create student (Admin only)
- PUT `/api/students/:id` - Update student
- DELETE `/api/students/:id` - Deactivate the student's account; the registry record stays (Admin only)

### Alumni
- GET `/api/alumni` - Get all alumni
- GET `/api/alumni/:id` - Get single alumni
- POST `/api/alumni` - Create alumni (Admin only)
- PUT `/api/alumni/:id` - Update alumni
- DELETE `/api/alumni/:id` - Deactivate the account (Admin only)

### Projects
- GET `/api/projects` - Get all projects
- GET `/api/projects/:id` - Get single project
- GET `/api/projects/student/:studentId` - Get projects by student
- POST `/api/projects` - Create project
- PUT `/api/projects/:id` - Update project
- DELETE `/api/projects/:id` - Delete project (Admin only)

### Advisors
- GET `/api/advisors` - Get all advisors
- Creating, editing and deleting advisors, departments and chairs answers `403 MANAGED_IN_ERP`

### Dashboard
- GET `/api/dashboard/stats` - Get dashboard statistics
- GET `/api/dashboard/alumni-by-faculty` - Get alumni count by faculty
- GET `/api/dashboard/alumni-by-year` - Get alumni count by year
- GET `/api/dashboard/students-by-faculty` - Get students count by faculty
- GET `/api/dashboard/recent-alumni` - Get recently updated alumni
- GET `/api/dashboard/awarded-projects` - Get projects with awards

### Import/Export
- POST `/api/data/import/students` - Import students from CSV/Excel (Admin only)
- GET `/api/data/export/students` - Export students (Admin only)
- GET `/api/data/export/alumni` - Export alumni (Admin only)
- GET `/api/data/export/projects` - Export projects (Admin only)
- GET `/api/data/template/:type` - Download import template (Admin only)

## User Roles
- `admin` - Full access to all features
- `student` - Can view and manage own projects
- `advisor` - Can view students and projects
- `alumni` - Can update own profile

## Features
- lasc-erp session authentication
- Role-based access control
- Data validation
- Search and filtering
- Import/Export (CSV, Excel)
- Dashboard statistics
- File upload support
