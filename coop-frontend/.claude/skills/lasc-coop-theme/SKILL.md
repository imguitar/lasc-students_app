---
name: lasc-coop-theme
description: แนวทางการตกแต่งธีม Light/Dark ของระบบสหกิจศึกษา (coop-frontend), กฎการใช้ Semantic CSS Variables / Tailwind, หน้า Login-Redirect-Home และข้อตกลงการแยกโฟลเดอร์ Deploy กับ lasc-erp และ profile-frontend ใช้อ้างอิงทุกครั้งที่แก้ UI, CSS, layout, ธีม หรือการทำงานข้ามระบบ
---

# LASC Co-op Theme & Multi-App Deployment Standards

คู่มือมาตรฐานสำหรับ `coop-frontend` (ระบบสหกิจศึกษาและฝึกงาน) ในโปรเจกต์ `lasc-students_app` เพื่อให้หน้าตาและพฤติกรรมสอดคล้องกับ `lasc-erp` และ `profile-frontend` โดยยังคงแยก deploy ได้อย่างอิสระ

---

## 1. หลักการแยกโฟลเดอร์ Deploy (Self-Contained)

- `lasc-erp` และ `lasc-students_app` (`coop`, `profile`) **Deploy แยกกันคนละโฟลเดอร์**
- สิ่งที่แชร์กันได้มีเฉพาะข้อมูลจำเป็น:
  - การยืนยันตัวตนกลาง (Central Login ที่ `lasc-erp`)
  - คุกกี้เซสชัน `lasc.session_token` (httpOnly)
  - ฐานข้อมูล PostgreSQL กลาง (เช่น `lasc_erp_dev`)
- **ห้าม import ข้ามโฟลเดอร์โปรเจกต์:** ห้าม import CSS, theme token, รูปภาพ, helper หรือ component จาก `lasc-erp` หรือ `profile-frontend` เข้ามาใน `coop-frontend` (และในทางกลับกัน) — ให้คัดลอก/สร้าง token และ component ให้ครบจบในโฟลเดอร์ของตัวเอง
- **แยก key ใน `localStorage` สำหรับเก็บธีมของแต่ละแอป** เพื่อไม่ให้ชนกันเมื่อเปิดบน hostname เดียวกัน:
  - `coop-frontend`: `coop.theme` (กำหนดใน `src/context/ThemeContext.jsx` และสคริปต์กัน FOUC ใน `index.html`)
  - `profile-frontend`: `profile.theme`
  - ห้ามใช้ `localStorage.clear()` ตอน logout — ลบเฉพาะ key ของระบบตัวเองเท่านั้น
- **แยกการจัดการ Role ให้ชัดเจน:**
  - ใช้ `lasc-erp` เพื่อยืนยันตัวตน เซสชัน และข้อมูลพื้นฐาน (ชื่อ, สังกัด, สถานะนักศึกษา/บุคลากร, ตำแหน่งประธานสาขา) เท่านั้น
  - ให้ระบบ `coop` ยึด Role ของระบบ `coop` เป็นหลัก — **ไม่นำสิทธิ์ `admin` / `staff` ของ ERP (`iam:main_admin`, `iam:iam_admin`, `core:core_admin`) มาทับเป็น `admin` ของ `coop` โดยอัตโนมัติ** (บทบาทมาจาก `iam.role_grants` module `coop` ดู `coop-backend/src/config/sources.js`)

---

## 2. แนวทางธีม Light Mode (สว่าง สะอาด พื้นขาวตัดม่วง)

- **โครงสร้างพื้นผิวหลัก:** Header, Topbar, Navbar, Sidebar, เมนู, การ์ด, ตาราง และฟอร์ม ใช้ **พื้นหลังสีขาว** (`--coop-surface: #ffffff`) — **ไม่ใช้แถบสีม่วงทึบ**
- **พื้นหลังหน้าเว็บ:** ขาวอมม่วงอ่อน ๆ สะอาดตา (`--coop-bg: #f8f7fc` + radial gradient ม่วงจาง)
- **การใช้สีม่วงตัดรายละเอียด:**
  - ชื่อระบบและหัวข้อสำคัญ (`--coop-primary: #5b21b6`)
  - ไอคอน และลิงก์เมนู (สถานะปกติ / hover / active)
  - เส้นขอบบาง ๆ (`--coop-border: #dcd4e9`, `--coop-border-strong: #c4b5fd`)
  - เงาโทนม่วงอ่อน (`--coop-shadow`)
- **ช่องกรอกข้อมูล (`input`, `select`, `textarea`):**
  - พื้นขาว (`--coop-surface-input: #ffffff`)
  - ขอบม่วงอ่อน (`--coop-border`)
  - เมื่อ focus ใช้ขอบม่วงเข้ม (`--coop-focus: #7c3aed`) พร้อม focus ring สีม่วงจาง (`--coop-focus-ring`)
- **ปุ่ม:**
  - ปุ่มรองและปุ่มสลับธีม: พื้นขาว ขอบม่วงอ่อน ตัวอักษร/ไอคอนสีม่วง (`.coop-theme-toggle`)
  - ปุ่มหลัก (CTA): ใช้สีม่วง (`--coop-primary-bright` / `#7c3aed`) หรือสีเหลืองทองของคณะ (`--coop-gold`)

---

## 3. แนวทางธีม Dark Mode (ม่วงเข้ม อ่านง่าย ไม่มีพื้นขาวหลุด)

- **โทนสีเข้มอมม่วงสไตล์ `lasc-erp`:**
  - พื้นหลังหน้า: `#090416` → `#0d0520` → `#120726` (`--coop-bg`, `--coop-page-gradient`)
  - พื้นผิวการ์ด/กล่อง: `#191134` (`--coop-surface`) / glass `rgba(25, 13, 54, 0.9)`
  - พื้นผิวซ้อน/input: `#0f0824` (`--coop-surface-nested`) / `#0c071b` (`--coop-surface-input`)
  - ขอบม่วงโปร่งจาง ๆ: `rgba(216, 180, 254, 0.24)` (`--coop-border`) และ `0.44` (`--coop-border-strong`)
  - ตัวอักษรคมชัด: หลัก `#f8fafc`, รอง `#cbd5e1`, muted `#9aa6b8`
- **Checklist ที่ต้องตรวจทุกครั้งใน Dark Mode (ห้ามมีพื้นขาว hardcode หลุด):**
  - แบนเนอร์หน้าแรก (เช่น "พร้อมออกฝึกงานแล้วหรือยัง?")
  - การ์ดเมนูด่วน (`.qa-card`, `.qa-tile`)
  - การ์ดข่าวและประกาศ (`.home-news-card`)
  - ตาราง (header, row, hover, empty state, pagination)
  - Modal / Dialog / Drawer (MUI และ custom modal)
  - Dropdown / Popover / Select menu / Autocomplete
  - Footer (`footer.site-footer`)

---

## 4. กฎการเขียน CSS / Theme Tokens

- **ใช้ Semantic CSS Variables คู่กับ Tailwind CSS:**
  - Light: `:root, html[data-theme="light"]` ใน `src/styles/theme-system.css`
  - Dark: `html[data-theme="dark"]` (ตั้ง `root.dataset.theme` และ class `.dark` บน `<html>` พร้อม `color-scheme`)
  - Tailwind config ใช้ `darkMode: ['selector', '[data-theme="dark"]']`
- **หลีกเลี่ยงสี hardcode:** แทนที่ `bg-white`, `text-white`, `text-black`, `border-gray-200`, หรือรหัสสี hex ตรง ๆ ด้วยตัวแปร `--coop-*` (เช่น `--coop-surface`, `--coop-text`, `--coop-border`) หรือคลาสที่ปรับตาม `data-theme="dark"`
- **ค่าเริ่มต้นและกันจอกะพริบ (FOUC):**
  - ถ้ายังไม่มีค่าที่ผู้ใช้เลือกใน `localStorage` (`coop.theme`) ให้ใช้ค่าตาม `prefers-color-scheme` ของระบบและฟังการเปลี่ยนแบบ live
  - ใส่สคริปต์ inline ใน `index.html` เพื่อตั้ง `data-theme`, class `.dark` และ `colorScheme` ก่อน React render เสมอ
- **Responsive & Regression Safety:**
  - ตรวจสอบทั้ง Desktop และมือถือ (ความกว้างประมาณ `390px`) ไม่ให้ปุ่ม, หัวข้อ, badge หรือข้อความถูกตัดหรือล้นแนวนอน
  - ห้ามแก้ไขหรือทำลาย CSS และ responsive layout เดิมที่ทำงานได้ดีอยู่แล้ว ให้แก้เฉพาะจุดที่เกี่ยวข้อง

---

## 5. หน้า Login กลาง, หน้า Redirect และหน้า Home ตอนยังไม่ล็อกอิน

- **หน้า `/login` ของ `lasc-erp`:**
  - คงดีไซน์มินิมอลเดิมของ ERP ไว้ทั้งหมด
  - เปลี่ยนเฉพาะข้อความให้สื่อว่าเป็นระบบส่วนกลาง (ไม่เพิ่ม pill badges หรือแบนเนอร์กรอบแยกให้รก)
- **หน้า Redirect ก่อนเข้า Login (`coop` / `profile`):**
  - ใช้สไตล์เดียวกับหน้า Login ของ `lasc-erp` (aurora + กรอบโลโก้, รองรับทั้ง Light และ Dark)
  - แสดงข้อความกลางสั้น ๆ เช่น `"กำลังไปหน้าเข้าสู่ระบบส่วนกลาง..."`
- **หน้า Home ของ `profile-frontend` (`/student-profile/`):**
  - เมื่อ `/api/auth/me` คืน `401` (ยังไม่เข้าสู่ระบบ) ให้แสดงหน้า Home ปกติ
  - หากเชื่อมต่อ API หรือ CORS ไม่สำเร็จ ให้คงหน้า Home ไว้แล้วแสดงแถบเตือนเล็ก ๆ แทนการเปลี่ยนเป็นหน้า error โล่ง ๆ

---

## 6. ข้อควรระวัง (Gotchas)

- **ใช้ `127.0.0.1` ให้ตรงกันทุกระบบตอนพัฒนา local:**
  - ไม่ผสม `localhost` กับ `127.0.0.1` เพราะเบราว์เซอร์แยก origin/คุกกี้ `lasc.session_token` และ CORS กัน
  - ค่าอ้างอิง local: `lasc-erp` (`127.0.0.1:5199` / API `4199`), `profile` (`127.0.0.1:3000/student-profile/` / API `5001`), `coop` (`127.0.0.1:5173/coop/` / API `5002`)
  - ไฟล์ไฟล์แนบ/อัปโหลดใน `coop-frontend` ให้ผ่าน helper `getUploadUrl()` (`src/utils/fileUrl.js`) แทนการ hardcode `http://localhost:5002`
- **แยก Git commit ให้สะอาด:**
  - แยก commit ของงานแก้บั๊ก/สิทธิ์/config ออกจากงาน UI/ธีมเสมอ
  - หากไฟล์เดียวกันมีทั้งการแก้บั๊กและการปรับธีมปนกัน ให้แยก stage ด้วย `git add -p`
