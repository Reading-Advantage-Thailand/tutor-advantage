# Tutor Quality, Teaching Approval & Omise Compliance SOP — Policy 2026-12-10

## 1. 2-Tier Tutor Gate Architecture

Tutor permissions are separated into two independent gates:

| Gate | DB Field | Statuses | Controls |
|---|---|---|---|
| **Tier 1: Teaching Approval** | `identity.users.tutor_approval_status` | `PENDING`, `APPROVED`, `REJECTED` | Creating classes, class setup, setting Google Meet URL, generating referrals, creating demo rooms, claiming auctions, starting `InteractiveSession`, appearing in public catalog, student enrollments, and creating Omise payment intents. |
| **Tier 2: Payout KYC Verification** | `identity.users.verification_status` | `UNVERIFIED`, `PENDING`, `VERIFIED`, `REJECTED` | Receiving monthly commission payouts (`settlementService.ts` → `INELIGIBLE_NOT_VERIFIED`). An `APPROVED` tutor who is not yet `VERIFIED` may teach and accept enrollments, but cannot withdraw/receive payouts until `VERIFIED`. |

- **New Google tutor signups & Student→Tutor upgrades:** Always start with `tutorApprovalStatus = 'PENDING'`.
- **Pre-provisioned tutors (`POST /v1/admin/classes`):** Set to `APPROVED` immediately by the creating admin.
- **Migration backfill (`20261210100000_tutor_teaching_approval`):** Existing active tutors prior to rollout are marked `APPROVED`.

## 2. Tutor Screening & Approval SOP (1–3 Business Days)

1. Applicant signs in on `tutor.reading-advantage.com`, accepts Terms (`2026-12-10`), and submits the **Tutor Application Form** (`POST /v1/users/me/tutor-application`): full name, phone number, LINE ID, teaching experience, and qualifications.
2. Admin opens **Admin Console → Overview (`รออนุมัติผู้สอนใหม่`)** or `/users?role=TUTOR&tutorApproval=PENDING`.
3. Reviewer verifies identity/contact info, reviews teaching experience/qualifications, and conducts an onboarding screening call/demo check if needed.
4. Admin opens the tutor record (`/users/:id`) and selects:
   - **อนุมัติเป็นผู้สอน (`APPROVED`):** Unlocks class creation and teaching. Recorded in `finance_mlm.audit_events` (`TUTOR_APPROVAL_APPROVE`).
   - **ไม่อนุมัติ (`REJECTED`):** Requires a clear reason (≥ 5 chars). Recorded in `finance_mlm.audit_events` (`TUTOR_APPROVAL_REJECT`). Tutor sees the reason and may update/resubmit their application.

## 3. Attendance, Curriculum & Quality Oversight

1. **Official Curriculum Enforcement:** Every class is bound to a company book (`Reading Advantage`, `Primary Advantage`, `Storytime Advantage`). Google Meet / Zoom is strictly for live audio/video communication alongside the platform's `InteractiveSession` lesson room, where articles, exercises, and Pre/Post assessments are served and logged.
2. **Admin Audit View (`/classes/:id/attendance`):** Shows in one read-only dashboard:
   - Book/curriculum metadata, schedule description, and clickable `meetingUrl` for random spot-observation.
   - `InteractiveSession` teaching logs (date/time, official article title, participants joined, answer counts, session status).
   - Student attendance markings (`PRESENT` / `LATE` / `ABSENT`) and student `TutorReview` scores (1–5 stars) + comments.
3. **Learner Escalation:** Enrolled students have a direct **"แจ้งปัญหาการสอน / ขอเปลี่ยนผู้สอน"** button on `/classes/[id]` linking to `/support/new?category=CLASS&classId=...`.
4. **Financial Controls:** Card commissions are held 60 days and PromptPay 7 days (`chargeback-protection.md`), and unearned commissions on refunds/disputes/no-shows are automatically clawed back or carried forward.

## 4. Tutor Sanctions Ladder (Late / No-Show / Curriculum Breach)

- **Late (> 10 min without prior notice):** Tutor must make up missed minutes in full.
- **No-Show (> 15 min past start or < 24h cancellation without force majeure):**
  1. **1st offense:** Written warning + mandatory make-up within 7 days.
  2. **2nd offense in 90 days (or failure to make up):** Suspend new class creation, transfer affected class/students to a substitute tutor, and deduct unearned compensation.
  3. **Severe or repeated offenses / fraud / off-curriculum misconduct:** Permanent account suspension (`isActive = false`) and full compensation clawback.

---

## 5. Production Deployment & Omise KYC Reply Checklist

Before replying to `kyc@omise.co`:
1. Run database migration `20261210100000_tutor_teaching_approval` against production Cloud SQL.
2. Deploy updated `identity-service`, `learning-service`, `finance-mlm-service`, `tutor-pwa`, `student-liff`, and `admin-console`.
3. Verify in production (anonymous & fresh test Google tutor account):
   - `https://tutor.reading-advantage.com/terms` shows Version `2026-12-10` with tutor change, late/no-show, refund alignment, and approval gate clauses.
   - `https://student-liff-1090865515742.asia-southeast1.run.app/terms` shows Version `2026-12-10` matching Tutor Terms.
   - Fresh Google tutor signup lands on the **"รอการตรวจสอบและอนุมัติเป็นผู้สอน"** gate and cannot create classes or set a Google Meet link until approved in Admin Console.
4. Capture screenshots for email attachments:
   - Tutor PWA: Pending Approval Gate & Application Form
   - Admin Console: Tutor Approval review panel (`/users/:id`)
   - Admin Console: Class Attendance, Interactive Sessions & Reviews (`/classes/:id/attendance`)

### Ready-to-Send Reply Draft (`kyc@omise.co`)

> **เรื่อง:** ชี้แจงข้อมูลเพิ่มเติมเกี่ยวกับรูปแบบการให้บริการและการดูแลผู้สอน — Tutor Advantage
>
> เรียน ทีมงานตรวจสอบร้านค้า Omise (KYC)
>
> ขอบคุณสำหรับคำแนะนำและข้อซักถามเพิ่มเติม ทางบริษัทได้ดำเนินการปรับปรุงระบบและอัปเดตข้อตกลงการใช้งานทั้งฝั่งผู้สอนและฝั่งผู้เรียนให้มีความชัดเจนและสอดคล้องกันเรียบร้อยแล้ว ขอเรียนชี้แจงรายละเอียดในแต่ละข้อดังนี้ครับ
>
> **1. ข้อตกลงและเงื่อนไขระหว่างแพลตฟอร์มกับผู้สอน (`https://tutor.reading-advantage.com/terms`) และความสอดคล้องกับฝั่งผู้เรียน (`https://student-liff-1090865515742.asia-southeast1.run.app/terms`)**
> ทางแพลตฟอร์มได้อัปเดตข้อตกลงการใช้งานทั้งฝั่งผู้สอนและฝั่งผู้เรียน (รุ่น 2026-12-10) ให้ระบุรายละเอียดสอดคล้องกันทุกประการ ดังนี้:
> - **กรณีผู้เรียนต้องการเปลี่ยนผู้สอน:** ผู้เรียนหรือผู้ปกครองสามารถยื่นคำร้องผ่านเมนู "คำร้อง" ใน Student LIFF, LINE OA หรืออีเมล `support@reading-advantage.com` บริษัทตรวจสอบและตอบกลับภายใน 2 วันทำการ และดำเนินการโอนย้ายผู้เรียนไปยังผู้สอนหรือคลาสในระดับหลักสูตรและหนังสือเดียวกันภายใน 5 วันทำการ โดยไม่มีค่าใช้จ่ายเพิ่มเติม (พร้อมปรับปรุงค่าตอบแทนของผู้สอนเดิมให้สอดคล้องจริง) หากไม่สามารถจัดหาผู้สอนทดแทนได้ ผู้เรียนมีสิทธิ์ขอรับเงินคืนตามเงื่อนไขการคืนเงิน
> - **กรณีผู้สอนไม่เข้าสอนตามเวลาที่กำหนด หรือเข้าสอนล่าช้า:** กำหนดเกณฑ์เวลาชัดเจนคือ เข้าสอนช้าเกิน 10 นาทีโดยไม่แจ้งล่วงหน้า (ผู้สอนต้องสอนชดเชยเวลาที่ขาดให้ครบ) และการไม่เข้าสอนภายใน 15 นาทีหลังเวลานัดหมายหรือยกเลิกกะทันหันน้อยกว่า 24 ชั่วโมงโดยไม่มีเหตุสุดวิสัย โดยบริษัทมีมาตรการรับผิดชอบต่อผู้เรียน 3 ระดับ ได้แก่ (1) จัดสอนชดเชยภายใน 7 วัน หรือจัดผู้สอนทดแทนที่มีคุณสมบัติเทียบเท่า (2) เปลี่ยนผู้สอน/ย้ายคลาสภายใน 5 วันทำการโดยไม่เสียค่าใช้จ่ายเพิ่มเติม และ (3) ลงโทษผู้สอนตามลำดับขั้น ตั้งแต่ตักเตือน ระงับสิทธิ์เปิดคลาส/โอนคลาส/ตัดค่าตอบแทน ไปจนถึงระงับบัญชีถาวรและเรียกคืนค่าตอบแทน
> - **สิทธิ์การได้รับเงินคืนและขั้นตอนดำเนินการ:** หากบริษัทไม่สามารถเปิดคลาสตามกำหนด หรือไม่สามารถจัดสอนชดเชย/จัดหาผู้สอนทดแทนให้ผู้เรียนได้ ผู้เรียนมีสิทธิ์ได้รับเงินคืนเต็มจำนวน (กรณียังไม่เริ่มเรียน) หรือคืนตามสัดส่วนคาบ/ชั่วโมงที่ยังไม่ได้รับบริการ (กรณีเริ่มเรียนไปแล้วบางส่วน) โดยยื่นคำร้องพร้อมชื่อคลาส เลขรายการ และหลักฐานการชำระเงิน บริษัทตรวจสอบและแจ้งผลภายใน 3 วันทำการ และคืนเงินกลับช่องทางเดิมภายใน 7 วันทำการหลังอนุมัติ (บัตรเครดิต/เดบิตคืนผ่าน Omise; PromptPay โอนคืนเข้าบัญชีชื่อตรงผู้ชำระโดยบริษัทรับผิดชอบค่าธรรมเนียมการโอน)
>
> **2. การติดตาม ตรวจสอบ และควบคุมการปฏิบัติงานของผู้สอน**
> แพลตฟอร์มใช้มาตรการควบคุมทั้งเชิงระบบ เชิงปฏิบัติการ และเชิงการเงินควบคู่กัน ดังนี้:
> - **ระบบบันทึกตารางเรียน เช็กชื่อ และบันทึกการสอนรายคาบ:** ผู้สอนต้องเปิดห้องเรียน Interactive บนแพลตฟอร์มและบันทึกการเช็กชื่อผู้เรียนทุกคาบ โดยผู้ดูแลระบบตรวจสอบย้อนหลังได้ทุกคลาสผ่าน Admin Console
> - **ช่องทางแจ้งปัญหาและขอเปลี่ยนผู้สอนของผู้เรียน:** ในหน้าคลาสเรียนของ Student LIFF มีปุ่ม "แจ้งปัญหาการสอน / ขอเปลี่ยนผู้สอน" เชื่อมต่อระบบคำร้องโดยตรง รวมถึง LINE OA และอีเมล โดยมี SLA ตอบกลับภายใน 2 วันทำการ (3 วันทำการสำหรับคำร้องขอคืนเงิน)
> - **ระบบประเมินผลจากผู้เรียน:** ผู้เรียนที่ลงทะเบียนสามารถให้คะแนน (1–5 ดาว) และความคิดเห็นต่อผู้สอนได้ ซึ่งทีมผู้ดูแลระบบใช้ติดตามคุณภาพการสอนอย่างต่อเนื่อง
> - **มาตรการควบคุมทางการเงิน:** มีระยะเวลาถือครองค่าคอมมิชชันก่อนโอนจ่ายผู้สอน (60 วันสำหรับบัตรเครดิต/เดบิต และ 7 วันสำหรับ PromptPay) ผู้สอนต้องผ่านการยืนยันตัวตนด้วยบัตรประชาชน/หนังสือเดินทาง สมุดบัญชีธนาคารชื่อตรงกัน และข้อมูลภาษี (`VERIFIED`) จึงจะรับโอนรายได้ได้ และระบบรองรับการระงับบัญชี รวมถึงการหัก/เรียกคืนค่าตอบแทนกรณีข้อพิพาทหรือขาดสอน
>
> **3. การตรวจสอบผู้สอน การอนุมัติ และการตรวจสอบการสอนตามหลักสูตร**
> - **3.1 การตรวจสอบและอนุมัติผู้สอนก่อนเริ่มทำการสอน:** ทางบริษัทได้ปรับปรุงระบบเรียบร้อยแล้ว โดยเมื่อผู้สมัครลงทะเบียนเป็นครูผู้สอนบน `https://tutor.reading-advantage.com` บัญชีจะอยู่ในสถานะ **"รออนุมัติ" (`PENDING`)** และ**ระบบไม่อนุญาตให้สร้างคลาส วางลิงก์ห้องเรียนออนไลน์ สร้างลิงก์รับสมัคร เปิดคลาส Demo หรือเริ่มสอนได้** จนกว่าผู้สมัครจะกรอกข้อมูลคุณสมบัติและประสบการณ์สอน ผ่านการตรวจสอบและประเมินเบื้องต้นจากทีมงาน และได้รับการอนุมัติจากผู้ดูแลระบบใน Admin Console (`APPROVED`) พร้อมบันทึก Audit Log ทุกครั้ง (แนบภาพหน้าจอประกอบ)
> - **3.2 การตรวจสอบการเข้าสอนจริงและการสอนตรงตามหลักสูตร (กรณีใช้ Google Meet):**
>   - **บทบาทของ Google Meet:** ลิงก์ Google Meet ใช้เป็นเพียงช่องทางสื่อสารภาพและเสียงเท่านั้น ส่วน**เนื้อหาบทเรียน บทอ่าน แบบฝึกหัด กิจกรรมโต้ตอบ และแบบทดสอบวัดระดับ (Pre/Post Assessment) ทั้งหมดอยู่บนแพลตฟอร์ม Tutor Advantage** โดยทุกคลาสถูกผูกกับหนังสือและหลักสูตรกลางของบริษัทโดยตรง ผู้สอนไม่สามารถสอนเนื้อหานอกหลักสูตรแทนได้
>   - **การตรวจสอบว่าผู้สอนเข้าสอนจริงตามวันและเวลาที่นัดหมาย:** ในแต่ละคาบผู้สอนต้องเปิดห้องเรียน Interactive Lesson บนแพลตฟอร์มควบคู่กับ Google Meet ระบบจะบันทึก `InteractiveSession` (รหัสคลาส, บทเรียนที่สอน, เวลาเริ่ม-สิ้นสุด, จำนวนผู้เรียนที่เข้าร่วม และจำนวนคำตอบในคาบ) พร้อมประวัติการเช็กชื่อรายคาบ ซึ่งผู้ดูแลระบบตรวจสอบได้ทุกคลาสใน Admin Console รวมถึงทีมงานสามารถเปิดลิงก์ห้องเรียนของคลาสเพื่อสุ่มเข้าสังเกตการณ์ได้
>   - **การตรวจสอบว่าสอนตรงตามเนื้อหาและหลักสูตร:** แพลตฟอร์มตรวจสอบได้จากประวัติ `InteractiveSession` ว่าคลาสสอนถึงบทอ่านใดในหนังสือ ผลคะแนนแบบฝึกหัดและแบบประเมิน Pre/Post Assessment ของผู้เรียน และคะแนนรีวิว/ความคิดเห็นจากผู้เรียนในแต่ละคลาส
>
> ทั้งนี้ ทางบริษัทได้แนบภาพหน้าจอระบบการรออนุมัติผู้สอน หน้าตรวจสอบอนุมัติผู้สอนใน Admin Console และหน้าตรวจสอบบันทึกการสอน/รีวิวมาเพื่อประกอบการพิจารณาด้วยแล้ว หากต้องการข้อมูลเพิ่มเติมสามารถติดต่อกลับมาได้ทันทีครับ
>
> ขอแสดงความนับถือ
> ทีมงาน Tutor Advantage
