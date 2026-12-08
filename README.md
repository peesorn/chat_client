# Chat Go — Frontend (Vue.js)

แอปพลิเคชันแชตแบบ Real-time ฝั่ง Frontend พัฒนาด้วย **Vue.js**, **Pinia**, **Vue Router**, **Axios**, **Bootstrap** และ **Native WebSocket** ทำงานคู่กับ Backend (Go Fiber + MongoDB)

---

## ฟีเจอร์หลัก

* **Authentication & Session:** เข้าสู่ระบบ (`POST /auth/login`), ต่ออายุ Token อัตโนมัติ (`POST /auth/refresh`), ออกจากระบบ และจัดการ State ผ่าน Pinia (`stores/auth.js`)
* **Real-time Chat (WebSocket + REST Hybrid):**
  * ส่งข้อความผ่าน REST API (`POST /messages`) และรับข้อความใหม่แบบ Real-time ผ่าน WebSocket (`/ws/:conversationId?token=...`)
  * โหลดประวัติข้อความย้อนหลัง (`GET /messages/:conversationId`) พร้อมกันข้อความซ้ำและการสลับห้องแบบ Race-condition safe
  * เมนูตัวเลือกข้อความของตัวเอง (`⋮`) รองรับการลบข้อความ (`DELETE /messages/:id`) และอัปเดตสถานะข้อความที่ถูกลบ
* **จัดการเพื่อนและห้องสนทนา:**
  * ค้นหาผู้ใช้, ดูรายชื่อเพื่อนทั้งหมด, จัดการคำขอเป็นเพื่อน (รับ/ปฏิเสธ/ยกเลิก)
  * ตรวจสอบเพื่อนที่มีห้องแชตเดี่ยวอยู่แล้ว เพื่อซ่อนปุ่ม "แชท" ซ้ำและสร้าง/เปิดห้องสนทนาตรง (`POST /conversations`)
* **Responsive 3 ขนาดหน้าจอ (Mobile / iPhone, iPad, Laptop):**
  * **Mobile / iPhone (`< 768px`):** สลับมุมมองรายการแชตกับหน้าแชตแบบเต็มจอพร้อมปุ่มย้อนกลับ, แถบแท็บหน้าเพื่อนแบบ 2×2, ใช้ `100dvh`, `env(safe-area-inset-*)` และ `font-size: 16px` กัน Safari ซูมอัตโนมัติ
  * **iPad / Tablet (`768px – 1199px`):** แสดง Sidebar คู่กับพื้นที่หลัก พร้อมสัดส่วนปุ่มและการ์ดที่เหมาะกับจอสัมผัส
  * **Laptop / Desktop (`>= 1200px`):** ขยายคอนเทนเนอร์และจัดรายการเป็นการ์ด 2 คอลัมน์บนหน้าเพื่อน

---

## โครงสร้างโฟลเดอร์ (โดยประมาณ)

```text
src/
├── api/            # เรียก REST API (auth.js, conversation.js, friend.js, message.js)
├── layouts/        # MainLayout.vue (Sidebar + Responsive Shell)
├── router/         # ตั้งค่า Route และ Navigation Guard
├── stores/         # Pinia Stores (auth.js)
├── utils/          # ตัวช่วยแจ้งเตือน (alert.js)
└── views/          # ChatView.vue, FriendsView.vue และหน้าอื่นๆ