# DoctorStore — Cloudflare Worker + D1 + Supabase Storage

เวอร์ชันนี้ใช้ Cloudflare Worker เป็น API และ Static Assets สำหรับหน้าเว็บ โดยคงฐานข้อมูลสมาชิก สินค้า คำสั่งซื้อ และกระเป๋าเงินไว้ใน Cloudflare D1 เดิม ส่วนรูปภาพร้านค้าอัปโหลดไปยัง Supabase Storage ผ่าน Worker เท่านั้น

ดูขั้นตอนตั้งค่าและ Deploy ที่ `README-CLOUDFLARE.md` ห้ามนำ Service Role Key ไปไว้ในไฟล์หน้าเว็บหรือ commit ลง GitHub


## อัปเดต v2
- เพิ่มช่อง **ชื่อผู้ใช้** ตอนสมัครสมาชิก และแสดงชื่อผู้ใช้บนปุ่มโปรไฟล์มุมขวาบนแทนคำว่า `บัญชีสมาชิก`
- สร้าง **รหัสสมาชิกสุ่ม 6 หลักไม่ซ้ำกัน** รูปแบบ `xxxxxx_DTS` แสดงในหน้าบัญชีและเมนูโปรไฟล์


## อัปเดต v3
- แยกกระเป๋าเงินเครดิตและประวัติการเติม/สั่งซื้อรายบัญชี (1 สมาชิก = 1 กระเป๋าเงิน)
- แสดงรหัสสมาชิกแบบ `xxxxxx_DTS` ต่อท้ายชื่อผู้ใช้โดยไม่มีคำนำหน้า
- ซ่อนส่วนสินค้า (`#products`) เมื่อยังไม่ได้เข้าสู่ระบบ และแสดงเฉพาะตอนล็อกอินแล้ว


## อัปเดต v4
- ซ่อนลิงก์ สินค้า บนเมนูนำทางเมื่อยังไม่ได้เข้าสู่ระบบ
- ปุ่ม เติมเงิน + เอาขอบออกและจัดแถวเมนูให้เรียบร้อย
- เมนูโปรไฟล์ดรอปดาวน์แสดงชื่อผู้ใช้ด้านบน และ #xxxxxx_DTS ด้านล่าง พร้อมปุ่ม ติดต่อเรา และ ออกจากระบบ
- หน้าเข้าสู่ระบบรองรับการกรอก ชื่อผู้ใช้ หรือ อีเมล
- เพิ่มแท็บ สมาชิก & เครดิต ในหลังบ้านแอดมินสำหรับค้นหาและปรับเครดิตรายบัญชี


## อัปเดต v5
- แสดงรายการสินค้าบนหน้าแรกแม้ยังไม่เข้าสู่ระบบ พร้อมแบนเนอร์แนะนำให้ล็อกอินก่อนสั่งซื้อ
- เอาขอบของปุ่ม เติมเงิน + ออกทุกสถานะ
- ปรับไอคอนซองจดหมาย ติดต่อเรา ให้สีเดียวกับตัวหนังสือ และปุ่ม ออกจากระบบ ใช้ลูกศรชี้ขวา `→` สีเหลือง
- ปรับหน้าบัญชีให้แสดงชื่อผู้ใช้ด้านบน และ `#xxxxxx_DTS` ด้านล่างแบบไม่มีกรอบเหมือนดรอปดาวน์


## อัปเดต v6
- ซ่อนปุ่มตะกร้าสินค้า (`#cartOpen`) เมื่อยังไม่ได้เข้าสู่ระบบ แสดงเฉพาะตอนล็อกอินแล้ว
- เอาพื้นหลัง/กรอบสี่เหลี่ยมผืนผ้าของปุ่ม เติมเงิน + ออกให้เนียนไปกับแถบเมนู
- ปรับไอคอนซองจดหมาย ติดต่อเรา ให้เป็นโทนสีเดียวกับตัวหนังสือ และคงลูกศรชี้ขวา `→` สีเหลืองที่ปุ่ม ออกจากระบบ
- เพิ่มการ์ดสรุปสถิติสมาชิก/เครดิตรวม/บัญชีที่เลือก ในแท็บแอดมิน


## UI update (DoctorStore)
- หน้าเติมเครดิตจัดเป็นเมนูช่องทางชำระเงินด้านซ้าย และฟอร์มรายละเอียดด้านขวา (บนมือถือจะแสดงเมนูเป็นแถบด้านบน)
- หน้าล็อกอินผู้ดูแลเพิ่มภาพแบรนด์ DoctorStore
- ไฟล์ภาพที่เพิ่ม: `doctorstore-admin-brand.jpg`
- ทางเข้าแอดมินยังใช้วิธีกดบริเวณโลโก้/ชื่อร้านในส่วนท้ายเว็บ 5 ครั้งตามระบบเดิม


## Payment and homepage guide refinement
- Added Kasikorn Bank visual label (ธนาคารกสิกรไทย) to the bank-transfer account panel.
- Centered the bank account number and account holder name; copy button remains available.
- Fixed the payment-method grid so TrueMoney Angpao content starts at the top instead of leaving an empty bank-transfer row.
- Refined the four-step "วิธีสั่งซื้อสินค้า" section into the light-blue DoctorStore style shown in the supplied reference.
- Existing account number and account holder values remain configurable from Admin > Store settings; verify the bank name and account details before accepting transfers.


## Lucky Box

Lucky Box is shown as the first product card when an active box exists. Configure it from Admin → Lucky Box after running `migration-lucky-box.sql` on the existing D1 database. See `README-CLOUDFLARE.md` for deployment and configuration instructions.


## อัปเดต v7 — Lucky Box ใช้งานง่ายขึ้น
- เปลี่ยนหน้า Admin → Lucky Box จากการแก้ JSON เป็นแบบฟอร์มกรอกข้อมูล
- เพิ่ม/ลบรางวัลผ่านปุ่ม พร้อมตั้งประเภท วิธีออก จำนวน โอกาส และรอบการันตี
- เพิ่มช่องเปิด/ปิดกล่องที่ระบุชัดเจน: ต้องเปิดใช้งานจึงจะแสดงบนหน้าร้าน
- เพิ่มข้อความแจ้งเตือนเมื่อยังไม่ได้ติดตั้งตาราง Lucky Box ใน D1
- ไม่เปลี่ยนโครงสร้างข้อมูลเดิมของสมาชิก กระเป๋าเงิน คำสั่งซื้อ หรือประวัติการสุ่ม
