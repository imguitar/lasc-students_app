# LASC Students App

Monorepo สำหรับระบบบริการนักศึกษา คณะศิลปศาสตร์และวิทยาศาสตร์ ประกอบด้วยระบบฐานข้อมูลนักศึกษาและระบบศูนย์ฝึกนักศึกษา โดยทั้งสองระบบใช้ฐานข้อมูล PostgreSQL บัญชี เซสชัน และ LINE OA ของ `lasc-erp`

## ระบบภายในโครงการ

| ระบบ | Frontend | Backend API |
|---|---|---|
| ฐานข้อมูลนักศึกษา (Profile) | `profile-frontend` | `profile-backend` |
| ศูนย์ฝึกนักศึกษา (Co-op) | `coop-frontend` | `coop-backend` |

โครงสร้างหลักของ repository:

```text
.
├── profile-frontend/   # React + Vite
├── profile-backend/    # Express + Prisma
├── coop-frontend/      # React + Vite
├── coop-backend/       # Express + pg
├── db/                 # SQL ของ MySQL เดิม (ใช้อ้างอิงตอนย้ายข้อมูลเท่านั้น)
├── docker-compose.yml
└── DOCKER.md           # คู่มือ Docker ฉบับละเอียด
```

## เริ่มใช้งานด้วย Docker

สิ่งที่ต้องติดตั้ง:

- Docker Desktop หรือ Docker Engine พร้อม Docker Compose
- Git
- `lasc-erp` ที่รัน migration ครบและเปิดอยู่

เตรียม environment และเริ่มทุก service:

```bash
cp .env.example .env
docker compose up -d --build
```

ตรวจสอบสถานะ:

```bash
docker compose ps
docker compose logs -f
```

ระบบนี้ไม่มีฐานข้อมูลของตัวเอง schema ทั้งหมดอยู่ใน `lasc-erp/migrations`

## URL สำหรับ Local Development

| Service | URL |
|---|---|
| Profile frontend | http://127.0.0.1:3000/student-profile |
| Profile API | http://127.0.0.1:5001/api |
| Co-op frontend | http://127.0.0.1:5173/coop |
| Co-op API | http://127.0.0.1:5002/api |
| LASC ERP (เข้าสู่ระบบ) | http://127.0.0.1:5199 |

ทุกระบบต้องเปิดด้วย hostname เดียวกัน (`127.0.0.1`) เพราะคุกกี้เซสชันผูกกับ hostname

## Environment

| ตัวแปร | ใช้ที่ | ความหมาย |
|---|---|---|
| `DATABASE_URL` | ทั้งสอง backend | PostgreSQL ของ lasc-erp |
| `DB_POOL_MAX` | coop | จำนวน connection สูงสุด (ค่าเริ่มต้น 10); profile ใช้ `?connection_limit=` ใน `DATABASE_URL` |
| `ERP_API_URL` | ทั้งสอง backend | ที่อยู่ API ของ lasc-erp เมื่อเรียกจาก backend (ข้อมูลติดต่อ รูป และรหัสผ่านของตนเอง) ไม่ตั้ง = ใช้ `ERP_WEB_URL`; ใน docker compose คือ `http://host.docker.internal:4199` |
| `ERP_WEB_URL` | ทั้งสอง backend | ที่อยู่หน้าเว็บ lasc-erp (หน้าเข้าสู่ระบบ) |
| `PROFILE_PUBLIC_URL`, `COOP_PUBLIC_URL` | ทั้งสอง backend | ที่อยู่ที่ผู้ใช้เปิด รวม path `/student-profile` หรือ `/coop` ใช้กลับมาหลังเข้าสู่ระบบและทำลิงก์ในอีเมล |
| `AUTH_COOKIE_PREFIX`, `AUTH_COOKIE_DOMAIN` | ทั้งสอง backend | ต้องตรงกับที่ lasc-erp ใช้ (ค่าเริ่มต้น `lasc` และไม่ระบุ domain) |
| `CORS_ORIGIN` | ทั้งสอง backend | เว็บที่เรียก API ได้ (origin เท่านั้น ไม่มี path) คั่นด้วยจุลภาค |
| `LINE_MESSAGING_ACCESS_TOKEN`, `LINE_OA_ADD_FRIEND_URL` | coop | LINE OA ตัวเดียวกับ lasc-erp |
| `SMTP_*`, `GMAIL_*`, `EMAIL_*`, `ADMIN_EMAIL` | ทั้งสอง backend | ส่งอีเมล (เหมือนเดิม) |
| `VITE_API_URL`, `VITE_COOP_URL` | profile-frontend | ที่อยู่ API และหน้าเว็บ coop ไม่ตั้ง = `/student-profile/api` และ `/coop` บน hostname เดียวกัน |
| `VITE_API_BASE_URL`, `VITE_PROFILE_URL` | coop-frontend | ที่อยู่ API และหน้าเว็บ profile |

## คำสั่งที่ใช้บ่อย

```bash
docker compose up -d
docker compose down
docker compose restart <service>
docker compose logs -f <service>
docker compose up -d --build <service>
```

ชื่อ service ที่ใช้งานได้ ได้แก่ `profile-backend`, `profile-frontend`, `coop-backend` และ `coop-frontend`

## พัฒนาโดยไม่ใช้ Docker

แต่ละแอปจัดการ dependency แยกกัน ตัวอย่าง:

```bash
cd profile-frontend
npm install
npm run dev
```

คำสั่งหลักของแต่ละแอป:

| โฟลเดอร์ | Development | Production build/start |
|---|---|---|
| `profile-frontend` | `npm run dev` | `npm run build` |
| `profile-backend` | `npm run dev` | `npm start` |
| `coop-frontend` | `npm run dev` | `npm run build` |
| `coop-backend` | `npm run dev` | `npm start` |

ก่อนเปิด backend โดยไม่ใช้ Docker ต้องตั้งค่า database และ environment ตามไฟล์ `.env.example` ภายในแต่ละโฟลเดอร์

## ฐานข้อมูลและบัญชี

- ทะเบียนนักศึกษา `public.students` เป็นชุดเดียวกับ มคอ.5 ของ lasc-erp แก้ที่ระบบใดก็เห็นทันที
  ทุกระบบแก้ผ่าน `student_app.update_student`: ค่าว่างไม่ทับของเดิม และแก้จากข้อมูลเก่าได้ `409`
- ข้อมูลบุคลากร สาขาวิชา ประธานสาขา และรหัสผ่าน จัดการใน lasc-erp ที่เดียว
- บทบาทของ coop (`coop_admin`, `coop_staff`, `coop_advisor`) อ่านจาก `iam.role_grants` ของ lasc-erp (ต้องรัน migration `0086` ก่อน) หน้าสิทธิ์การใช้งานมีเฉพาะ `coop_admin` แอดมินของ lasc-erp ไม่ได้เป็นแอดมิน coop โดยอัตโนมัติ ส่วน profile ใช้ `profile.staff_roles` ด้วย `profile-backend/scripts/manage-staff-role.js`
- พี่เลี้ยงสถานประกอบการใช้ลิงก์แบบ token เดิม ไม่ต้องมีบัญชี

## เข้าสู่ระบบ

ผู้ใช้เข้าสู่ระบบที่ lasc-erp ครั้งเดียว แล้วใช้ profile และ coop ได้ทันที backend อ่านคุกกี้เซสชันของ lasc-erp
แล้วตรวจกับ `iam.sessions` เองทุกคำขอ หน้าเว็บไม่เก็บ token ออกจากระบบที่ใดที่หนึ่งถือว่าออกจากทุกระบบ

## ทดสอบ backend

ทดสอบกับ PostgreSQL จริงบนสำเนาชั่วคราวเท่านั้น (สร้างโดย `lasc-erp/scripts/student-migration/copy-database.ts`):

```bash
TEST_DATABASE_URL=postgres://lasc_erp_app@127.0.0.1:<port>/lasc_erp_migration_copy npm test
```

`tests/e2e` เขียนไว้กับ MySQL และหน้า login เดิม ยังไม่ได้ปรับให้ใช้กับระบบใหม่

## เอกสารเพิ่มเติม

- [คู่มือ Docker และการ deploy](DOCKER.md)
- [คู่มือฐานข้อมูล](db/README.md)
- [Profile Backend](profile-backend/README.md)
- [Co-op Backend](coop-backend/README.md)
- [Co-op Frontend](coop-frontend/README.md)

## Production

- Profile: https://students.sci-sskru.com
- Co-op: https://students.sci-sskru.com/coop

สำหรับ production ให้สร้าง `.env.production` ที่มีค่าจริงและเก็บ secret ไว้นอก Git จากนั้นรัน:

```bash
docker compose --env-file .env.production up -d --build
```

ดูรายละเอียด reverse proxy, database initialization และข้อควรระวังเพิ่มเติมใน [DOCKER.md](DOCKER.md)
