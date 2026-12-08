# Factory Inventory & Warehouse Management System

ระบบบริหารจัดการสต็อกและคลังสินค้าสำหรับโรงงานอุตสาหกรรม (Multi-Warehouse WMS) พัฒนาด้วย React, TypeScript, Vite, Tailwind CSS, Recharts, ZXing และเชื่อมต่อ Firebase (Authentication, Cloud Firestore, Firebase Storage, Firestore Security Rules)

---

## 1. โครงสร้างฐานข้อมูล Cloud Firestore Collections

- `users` — ข้อมูลผู้ใช้งาน, บทบาท (`ADMIN` / `STAFF`), คลังที่ได้รับอนุญาต และสิทธิ์ย่อย
- `user_invites` — คำเชิญและสิทธิ์ที่ Admin กำหนดไว้ล่วงหน้าก่อนผู้ใช้งานเข้าสู่ระบบครั้งแรก
- `products` — ข้อมูลสินค้า บาร์โค้ด QR Code ราคาทุน/ขาย และยอดขั้นต่ำ
- `categories` — หมวดหมู่สินค้า
- `warehouses` — ข้อมูลคลังสินค้าหลายคลัง
- `warehouse_locations` — ตำแหน่งจัดเก็บภายในคลัง (โซน, ชั้นวาง, ช่อง)
- `inventory` — ยอดสต็อกคงเหลือแยกตาม `productId__warehouseId__locationId`
- `stock_transactions` — ประวัติธุรกรรมสต็อกแบบ Append-Only (ห้ามแก้ไข/ลบ)
- `stock_transfers` — เอกสารโอนย้ายสินค้าระหว่างคลัง (Draft → Pending → Approved → In Transit → Completed)
- `stock_counts` — รอบตรวจนับสต็อกจริงและผลต่างก่อน-หลังปรับยอด
- `suppliers` — ทะเบียนผู้จำหน่าย
- `notifications` — การแจ้งเตือนสินค้าใกล้หมดและหมดสต็อก
- `audit_logs` — ประวัติการแก้ไขข้อมูลสำคัญ (Before/After)
- `settings` — การตั้งค่าระบบโรงงาน (`settings/general`)
- `counters` — ตัวนับเลขที่เอกสารอัตโนมัติ

---

## 2. วิธีสร้างและเชื่อมต่อ Firebase Project

1. ไปที่ [Firebase Console](https://console.firebase.google.com/) และสร้างโปรเจกต์ใหม่ (หรือใช้โปรเจกต์ที่ตั้งค่าไว้ใน `firebase-applet-config.json`)
2. เปิดใช้งาน **Authentication** → Sign-in method:
   - เปิด **Google** (ใช้งานได้ทันที)
   - หากต้องการใช้ Email/Password ให้เปิด **Email/Password** เพิ่มเติมใน Sign-in method
3. เปิดใช้งาน **Cloud Firestore** และ **Firebase Storage**
4. นำค่า Firebase Config มาใส่ใน `firebase-applet-config.json` (หรือกำหนดผ่าน Environment Variables)

---

## 3. วิธีสร้างผู้ดูแลระบบคนแรก (First Admin)

1. บัญชีอีเมลหลักของระบบ (`69319100002@intrachai.ac.th`) จะถูกกำหนดสิทธิ์เป็น **`ADMIN`** และสถานะ `active` โดยอัตโนมัติเมื่อเข้าสู่ระบบด้วย Google ครั้งแรก (ตรวจสอบสิทธิ์ระดับฐานข้อมูลใน `firestore.rules`)
2. สำหรับผู้ใช้งานรายอื่น:
   - ผู้ดูแลระบบเข้าเมนู **จัดการผู้ใช้งาน** → กด **"สร้างบัญชีล่วงหน้า / เชิญเจ้าหน้าที่"** เพื่อกำหนดอีเมล บทบาท (`ADMIN` หรือ `STAFF`) คลังสินค้าที่เข้าถึงได้ และสิทธิ์การใช้งาน
   - หรือให้เจ้าหน้าที่เข้าสู่ระบบก่อน (สถานะจะเป็น `pending`) แล้ว Admin กดอนุมัติและกำหนดคลังให้ในหน้า **จัดการผู้ใช้งาน**

---

## 4. วิธีติดตั้งและรันโปรเจกต์ในเครื่อง

```bash
npm install
npm run dev
```

ตรวจสอบ TypeScript และ Build:

```bash
npm run lint
npm run build
```

---

## 5. วิธี Deploy เว็บไซต์, Security Rules, Indexes และ Cloud Functions

```bash
# เข้าสู่ระบบ Firebase CLI
firebase login

# Deploy Firestore Security Rules และ Indexes
firebase deploy --only firestore:rules,firestore:indexes

# Build และ Deploy Frontend ไปยัง Firebase Hosting
npm run build
firebase deploy --only hosting

# (ทางเลือกเมื่อใช้ Blaze Plan) Build และ Deploy Cloud Functions
cd functions && npm install && npm run build && cd ..
firebase deploy --only functions
```

---

## 6. เช็กลิสต์ทดสอบระบบ

- [ ] เข้าสู่ระบบด้วยบัญชี Admin และทดสอบสิทธิ์การสร้างสินค้า/หมวดหมู่/คลัง/ตำแหน่งจัดเก็บ
- [ ] สร้างคำเชิญบัญชี Staff และจำกัดคลังเฉพาะที่กำหนด ทดสอบว่า Staff ไม่เห็นเมนูจัดการผู้ใช้/ตั้งค่า และไม่เห็นสต็อกคลังที่ไม่ได้รับอนุญาต
- [ ] ทดสอบรับสินค้าเข้า (Stock In) และตรวจสอบยอดคงเหลือ + เลขที่เอกสาร + `stock_transactions`
- [ ] ทดสอบเบิกสินค้าออก (Stock Out) เกินยอดคงเหลือ → ระบบต้องปฏิเสธไม่ให้ติดลบ
- [ ] ทดสอบโอนย้ายสินค้า: ส่งคำขอ → อนุมัติ → ยืนยันส่งออก (ตัดต้นทาง) → ยืนยันรับเข้า (เพิ่มปลายทาง)
- [ ] ทดสอบตรวจนับสต็อก (Stock Count) กรอกยอดจริง → คำนวณผลต่าง → Admin อนุมัติปรับยอด
- [ ] ทดสอบสแกน Barcode/QR Code ผ่านกล้องและกรอกรหัสด้วยตนเอง + พิมพ์ฉลาก
- [ ] ทดสอบ Export Excel (`.xlsx`) และ Export PDF ภาษาไทยในหน้ารายงาน
- [ ] ทดสอบการใช้งานบนหน้าจอมือถือ แท็บเล็ต และคอมพิวเตอร์

---

## 7. การแก้ไขปัญหาเบื้องต้น

- **`Missing or insufficient permissions`**: ตรวจสอบว่าบัญชีผู้ใช้มีสถานะ `active` และได้รับสิทธิ์คลังสินค้าในหน้า **จัดการผู้ใช้งาน** รวมถึง Deploy `firestore.rules` ล่าสุดแล้ว
- **เข้าสู่ระบบด้วย Email/Password ไม่ได้ (`auth/operation-not-allowed`)**: ให้เปิดใช้งาน Email/Password provider ใน Firebase Console → Authentication → Sign-in method หรือใช้ปุ่มเข้าสู่ระบบด้วย Google
- **กล้องสแกนบาร์โค้ดไม่ทำงาน**: ตรวจสอบว่าใช้งานผ่าน HTTPS และกดอนุญาตสิทธิ์กล้องให้เบราว์เซอร์ หรือใช้ช่องกรอกรหัสสินค้าด้วยตนเองที่อยู่ในหน้าต่างสแกน
