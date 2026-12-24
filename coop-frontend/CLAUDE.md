# LASC Co-op Frontend — คู่มือโปรเจกต์

แนวทางฉบับเต็มสำหรับธีม Light/Dark, Token CSS และข้อตกลงการแยกโฟลเดอร์ Deploy อยู่ที่ [.claude/skills/lasc-coop-theme/SKILL.md](.claude/skills/lasc-coop-theme/SKILL.md) — ให้อ่านไฟล์นั้นก่อนแก้ไข UI, ธีม, layout, หน้า Login/Redirect หรือระบบสิทธิ์

## กฎสำคัญที่ต้องยึดเสมอ

1. **Self-Contained Deploy (แยกโฟลเดอร์ Deploy):**
   - `lasc-erp` และ `lasc-students_app` (`coop`, `profile`) deploy แยกคนละโฟลเดอร์ แชร์กันเฉพาะการยืนยันตัวตน, คุกกี้เซสชัน `lasc.session_token` และฐานข้อมูล PostgreSQL กลาง
   - **ห้าม** import CSS, theme token, assets หรือ component ข้ามโฟลเดอร์โปรเจกต์ ทุกอย่างของ `coop-frontend` ต้องจบในโฟลเดอร์ตัวเอง
   - แยก `localStorage` key สำหรับธีมของแต่ละแอป: `coop.theme` (ระบบนี้), `profile.theme` (ระบบฐานข้อมูลนักศึกษา)
   - แยก Role ชัดเจน: ใช้ `lasc-erp` ยืนยันตัวตน/เซสชันเท่านั้น แต่ `coop` ยึด Role ของ `coop` เป็นหลัก (ไม่นำสิทธิ์ `admin`/`staff` ของ ERP มาทับเป็น `admin` ใน `coop` อัตโนมัติ — บทบาทมาจาก `iam.role_grants` module `coop` ดู `coop-backend/src/config/sources.js`)

2. **ธีม Light / Dark (อิงสไตล์ `lasc-erp`):**
   - **Light Mode:** พื้นขาวสะอาดตัดสีม่วง (Header/Topbar/Navbar/Sidebar/เมนู/การ์ด/ตาราง/ฟอร์ม ใช้พื้นขาว ไม่ใช้แถบม่วงทึบ) ใช้สีม่วงในชื่อระบบ ไอคอน ลิงก์ ขอบบาง เงาอ่อน และโฟกัส; CTA ใช้สีม่วงหรือเหลืองทองของคณะ
   - **Dark Mode:** โทนเข้มอมม่วงสไตล์ `lasc-erp` (`#090416` → `#191134`) ขอบม่วงโปร่งจาง ๆ ตัวอักษรคมชัด ต้องตรวจแบนเนอร์, การ์ดเมนูด่วน, การ์ดข่าว, ตาราง, Modal, Dropdown และ Footer ไม่ให้มีพื้นขาว hardcode หลุด
   - ใช้ CSS Variables `--coop-*` ใน `src/styles/theme-system.css` คู่กับ Tailwind `darkMode: ['selector', '[data-theme="dark"]']` แทนสี hardcode (`bg-white`, `text-white`, `text-black`, `border-gray-200`, hex ตรง ๆ)
   - ค่าเริ่มต้นตาม `prefers-color-scheme` พร้อมสคริปต์กัน FOUC ใน `index.html` และรองรับทั้ง Desktop กับมือถือ (`~390px`) โดยไม่ทำให้ layout เดิมพัง

3. **หน้า Login กลาง, Redirect และ Home:**
   - `/login` ของ `lasc-erp` คงดีไซน์มินิมอลเดิม เปลี่ยนเฉพาะตัวหนังสือเป็นระบบส่วนกลาง (ไม่เพิ่ม pill badges หรือแบนเนอร์กรอบแยก)
   - หน้า Redirect ก่อนเข้า Login ใน `coop`/`profile` ใช้ธีมเดียวกับหน้า Login ของ ERP (รองรับ Light/Dark) พร้อมข้อความกลางสั้น ๆ `"กำลังไปหน้าเข้าสู่ระบบส่วนกลาง..."`
   - หน้า Home ของ `profile-frontend`: เมื่อ `/api/auth/me` คืน `401` ให้แสดงหน้า Home ปกติ หากเชื่อมต่อ API/CORS ไม่ได้ให้คงหน้า Home ไว้แล้วแสดงแถบเตือนเล็ก ๆ แทนหน้า error โล่ง ๆ

4. **Gotchas:**
   - ทดสอบ local ด้วย `127.0.0.1` ให้ตรงกันทุกระบบ (ไม่ปนกับ `localhost`) เพื่อให้คุกกี้ `lasc.session_token` และ CORS ทำงานต่อเนื่อง
   - แยก Git commit ของงานแก้บั๊กออกจากงาน UI/ธีมเสมอ (ใช้ `git add -p` หากแก้ปนไฟล์เดียวกัน)
