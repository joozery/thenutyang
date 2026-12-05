import Link from 'next/link';
import { ChevronLeft, CheckCircle2, CircleDashed } from 'lucide-react';
import { getAllEmployees } from '@/lib/employees';
import { getZkDevices, getScannedEmployeeLastPunch, deviceUserIdFor } from '@/lib/zkteco';
import { ZkDeviceStatus } from '@/components/admin/zk-device-status';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'คู่มือเครื่องสแกนนิ้ว | Admin' };

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-slate-100 rounded-2xl p-5">
      <h2 className="flex items-center gap-3 text-lg font-black text-slate-900 mb-3">
        <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-sm flex items-center justify-center shrink-0">{n}</span>
        {title}
      </h2>
      <div className="text-sm text-slate-700 space-y-3 leading-relaxed">{children}</div>
    </section>
  );
}

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <table className="w-full text-sm border border-slate-100 rounded-xl overflow-hidden">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k} className="border-b border-slate-100 last:border-0">
            <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-600 w-1/2">{k}</td>
            <td className="px-3 py-2 text-slate-900">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono text-[13px]">{children}</code>
);

export default async function ScannerGuidePage() {
  const [devices, employees, lastPunch] = await Promise.all([
    getZkDevices(),
    getAllEmployees(),
    getScannedEmployeeLastPunch(),
  ]);
  const active = employees.filter(e => e.status !== 'resigned');

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div>
        <Link href="/admin/attendance" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline mb-2">
          <ChevronLeft size={16} /> กลับหน้าลงเวลา
        </Link>
        <h1 className="text-2xl font-black text-slate-900">คู่มือเครื่องสแกนนิ้ว</h1>
        <p className="text-sm text-slate-500 mt-1">
          เครื่อง ZKTeco ส่งเวลาสแกนเข้าระบบอัตโนมัติ — สแกนครั้งแรกของวัน = เข้างาน, ครั้งสุดท้าย = ออกงาน
        </p>
      </div>

      <ZkDeviceStatus devices={devices} />

      {/* ── ตาราง User ID ─────────────────────────────────────── */}
      <section className="bg-white border border-slate-100 rounded-2xl p-5">
        <h2 className="text-lg font-black text-slate-900 mb-1">User ID ที่ต้องตั้งในเครื่อง</h2>
        <p className="text-sm text-slate-500 mb-3">
          User ID ในเครื่อง = <b>ตัวเลขท้ายรหัสพนักงาน</b> เช่น EMP-007 → <Code>7</Code>
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100">
                <th className="py-2 pr-3 font-semibold">รหัสพนักงาน</th>
                <th className="py-2 pr-3 font-semibold">ชื่อ</th>
                <th className="py-2 pr-3 font-semibold">User ID ในเครื่อง</th>
                <th className="py-2 font-semibold">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {active.map(e => {
                const last = lastPunch[e.id];
                return (
                  <tr key={e.id} className="border-b border-slate-50 last:border-0">
                    <td className="py-2 pr-3 font-mono text-slate-600">{e.empId}</td>
                    <td className="py-2 pr-3 text-slate-900">{e.name}{e.nickname ? ` (${e.nickname})` : ''}</td>
                    <td className="py-2 pr-3"><span className="font-mono font-black text-indigo-700 text-base">{deviceUserIdFor(e.empId)}</span></td>
                    <td className="py-2">
                      {last ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={15} /> สแกนล่าสุด {last.slice(0, 16)}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400"><CircleDashed size={15} /> ยังไม่เคยสแกน</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Section n={1} title="เพิ่มพนักงานใหม่">
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>เพิ่มพนักงานในหลังบ้านก่อน ที่ <Link href="/admin/staff" className="text-indigo-600 font-semibold hover:underline">บุคคล → พนักงาน</Link> — จะได้รหัส เช่น <Code>EMP-013</Code></li>
          <li>ที่ตัวเครื่อง กด <b>M/OK</b> → <b>User Mgt / จัดการผู้ใช้</b> → <b>New User / เพิ่มผู้ใช้</b></li>
          <li>ช่อง <b>User ID</b> ใส่ตัวเลขท้ายรหัส เช่น <Code>13</Code> (ดูจากตารางด้านบน)</li>
          <li>ช่องชื่อใส่อะไรก็ได้ · สิทธิ์เลือก <b>Normal User</b></li>
          <li>กด <b>Fingerprint / ลายนิ้วมือ</b> แล้วสแกนนิ้วเดิม 3 ครั้ง → บันทึก</li>
          <li>ให้พนักงานลองสแกน 1 ครั้ง แล้วดูตารางด้านบนว่าขึ้น <span className="text-emerald-700 font-semibold">สแกนล่าสุด</span></li>
        </ol>
        <p className="text-slate-500">ไม่ต้องตั้งค่าอะไรเพิ่มในหลังบ้าน — ระบบจับคู่จาก User ID ให้เอง</p>
      </Section>

      <Section n={2} title="การใช้งานประจำวัน">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>พนักงานสแกน <b>เข้างาน</b> · <b>ออกพักเที่ยง</b> · <b>กลับจากพัก</b> · <b>เลิกงาน</b> — ไม่ต้องกดปุ่มเลือกเข้า/ออก ระบบแยกให้จากลำดับและเวลา</li>
          <li>สแกนครั้งแรกของวัน = เวลาเข้า (ใช้คิดสาย) · ครั้งสุดท้ายหลังพักเที่ยง = เวลาออก (ใช้คิด OT)</li>
          <li>สแกนระหว่าง <b>11:00–14:30</b> (ที่ไม่ใช่ครั้งแรก) = พักเที่ยง: ครั้งแรกคือออกพัก ครั้งสุดท้ายคือกลับจากพัก · ชั่วโมงทำงานหักเวลาพักให้ (พักไม่ถูกนับเป็นสาย/OT)</li>
          <li>ถ้าพนักงานเลิกงานก่อนบ่าย (สแกนออกช่วง 11:00–14:30) ระบบจะมองเป็นออกพัก แอดมินต้องแก้เวลาออกเอง</li>
          <li>สแกนซ้ำห่างจากเวลาเข้า <b>ไม่ถึง 1 ชั่วโมง</b> จะไม่นับเป็นเวลาออก</li>
          <li>เวลาเข้างานใช้ตาม <Link href="/admin/shifts" className="text-indigo-600 font-semibold hover:underline">เวรงาน</Link> ของวันนั้น ถ้าไม่มีเวรใช้เวลาเข้างานในข้อมูลพนักงาน</li>
          <li>ลืมสแกนออก → แอดมินแก้เวลาเองในหน้า <Link href="/admin/attendance" className="text-indigo-600 font-semibold hover:underline">ลงเวลา</Link></li>
          <li>รายการที่อนุมัติแก้เวลาแล้ว จะไม่ถูกเวลาสแกนเขียนทับ</li>
        </ul>
      </Section>

      <Section n={3} title="ตั้งค่าตัวเครื่อง (ทำครั้งเดียว)">
        <p className="font-semibold text-slate-900">เมนู COMM → Ethernet / เน็ตเวิร์ค</p>
        <KV rows={[
          ['DHCP', 'เปิด (ให้เราเตอร์ที่ร้านแจก IP ให้อัตโนมัติ)'],
          ['DNS', <><Code key="d">8.8.8.8</Code> <span className="text-slate-500 text-xs">(ถ้าแก้ได้ — ห้ามใช้ 203.144.207.29)</span></>],
        ]} />
        <p className="text-slate-500">
          เสียบสายแลนเข้าเราเตอร์ก่อน แล้วดูว่าเครื่องได้ IP (ต้องไม่เป็น 0.0.0.0) — ถ้าเราเตอร์ไม่แจก IP ให้ปิด DHCP แล้วตั้ง IP เองให้อยู่วงเดียวกับเราเตอร์
        </p>
        <p className="font-semibold text-slate-900 pt-2">เมนู COMM → Cloud Server Setting / ตั้งค่าเซิร์ฟเวอร์คลาวด์</p>
        <KV rows={[
          ['เปิดใช้ชื่อโดเมน', 'เปิด'],
          ['ที่อยู่เซิร์ฟเวอร์', <Code key="s">thenuttire.com</Code>],
          ['HTTPS', 'เปิด'],
          ['พร็อกซีเซิร์ฟเวอร์', 'ปิด'],
        ]} />
        <p className="font-semibold text-slate-900 pt-2">เมนู System → Date/Time</p>
        <KV rows={[['Time Zone', 'GMT+7'], ['วันที่/เวลา', 'ต้องตรงกับเวลาจริง (ใช้คิดสาย/OT)']]} />
        <p className="text-slate-500">หน้า <b>ตั้งค่าการเชื่อมต่อ</b> (CommKey, เลขที่เครื่อง, พอร์ต TCP 4370) ไม่ต้องแก้</p>
      </Section>

      <Section n={4} title="แก้ปัญหา">
        <ul className="list-disc pl-5 space-y-1.5">
          <li><b>สถานะขึ้น &quot;ขาดการเชื่อมต่อ&quot;</b> — เช็คสายแลน (ไฟหลังเครื่องต้องติด), DHCP เปิดอยู่และได้ IP (ไม่เป็น 0.0.0.0), DNS เป็น 8.8.8.8 แล้วรีสตาร์ทเครื่อง</li>
          <li><b>ขึ้นคำเตือน &quot;รหัสในเครื่องที่ไม่ตรงกับพนักงาน&quot;</b> — User ID ในเครื่องไม่ตรงกับตารางด้านบน ให้แก้ที่เครื่อง User Mgt → เลือกคน → Edit</li>
          <li><b>สแกนแล้วเวลาไม่ขึ้น</b> — รอประมาณ 30 วินาทีแล้วรีเฟรช ถ้ายังไม่ขึ้นดูว่าสถานะเครื่องเป็น &quot;เชื่อมต่ออยู่&quot; หรือไม่</li>
          <li><b>เวลาสาย/OT ผิด</b> — เช็คเวลาบนตัวเครื่อง และเวลาเข้า-ออกงานในเวรงาน/ข้อมูลพนักงาน</li>
          <li>ระบบรับเฉพาะเวลาสแกนตั้งแต่ <b>4 ธ.ค. 2026</b> — ข้อมูลเก่าในเครื่องจะไม่ถูกนำเข้า</li>
        </ul>
      </Section>
    </div>
  );
}
