# DoctorStore — Cloudflare Workers Static Assets

## GitHub + Cloudflare Workers Builds
- Repository root must contain `wrangler.jsonc` and the `public/` directory.
- Website files (`index.html`, `styles.css`, `app.js`, and `assets/`) are inside `public/`.
- Configure the Cloudflare Workers Build deploy command as `npx wrangler deploy`.
- No framework build command is required for this static site.

The Wrangler config uses Worker name `doctor-store`. If your existing Worker has a different name, change the `name` value in `wrangler.jsonc` to that exact existing Worker name before deploying.


## Cloudflare R2 สำหรับรูปสินค้า (ต้องตั้งค่าครั้งเดียว)

เวอร์ชันนี้เก็บไฟล์รูปภาพใน R2 แทนการฝัง Base64 ลง D1 เพื่อป้องกันข้อมูลเกินขนาดที่ฐานข้อมูลรองรับ

1. เปิด Cloudflare Dashboard → R2 Object Storage แล้วสร้าง bucket ชื่อ `doctorstore-images` หรือใช้คำสั่ง `npx wrangler r2 bucket create doctorstore-images`
2. ตรวจสอบว่า `wrangler.jsonc` มี binding `IMAGES` ชี้ไปยัง bucket `doctorstore-images` (มีเตรียมไว้แล้วในชุดนี้)
3. Deploy Worker ด้วย `npx wrangler deploy`
4. เข้าสู่ระบบผู้ดูแล แล้วแก้ไข/บันทึกสินค้าที่มีรูป Data URL เดิมหนึ่งครั้ง ระบบจะย้ายรูปไป R2 และบันทึก URL กลับลง D1 ให้อัตโนมัติ

อัปโหลดรูป JPG, PNG, WEBP, GIF หรือ AVIF ได้ ขนาดไม่เกิน 10 MB ต่อรูป การอัปโหลดต้องใช้สิทธิ์ผู้ดูแลที่เข้าสู่ระบบแล้ว

## แก้ไขปุ่มออกจากระบบ

ปุ่มออกจากระบบในเมนูโปรไฟล์และเมนูมือถือจะเรียกฟังก์ชันออกจากระบบโดยตรง แทนการเรียก element `memberLogout` ที่ไม่มีอยู่ในหน้าเว็บ และจะแสดงข้อความผิดพลาดหาก Worker ปฏิเสธคำขอออกจากระบบ
