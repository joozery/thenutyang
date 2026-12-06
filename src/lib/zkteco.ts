// รับข้อมูลเวลาสแกนจากเครื่อง ZKTeco (ADMS / Push protocol) แล้วสรุปลงตาราง Attendance
import connectDB from './mongodb';
import { AttendanceLog } from '@/models/AttendanceLog';
import { Attendance } from '@/models/Attendance';
import { Employee } from '@/models/Employee';
import { Shift } from '@/models/Shift';
import { TimeCorrection } from '@/models/TimeCorrection';
import { ZkDevice } from '@/models/ZkDevice';
import { calcHoursWorked, calcLateMinutes, calcBreakLateMinutes, calcOTMinutes, minutesToBilledHours, timeToMinutes } from './attendance-calc';

export interface Punch {
  pin: string;
  punchTime: string; // 'YYYY-MM-DD HH:mm:ss'
  date: string;      // 'YYYY-MM-DD'
  time: string;      // 'HH:mm'
  status: string;
  verify: string;
}

// เครื่องที่อนุญาต — ตั้ง ZK_DEVICE_SN="SN1,SN2" ใน env (ถ้าไม่ตั้งจะรับทุกเครื่อง)
export function isAllowedDevice(sn: string | null): boolean {
  if (!sn) return false;
  const allow = (process.env.ZK_DEVICE_SN ?? '').split(',').map(s => s.trim()).filter(Boolean);
  return allow.length === 0 || allow.includes(sn);
}

// ATTLOG แต่ละบรรทัด: PIN \t YYYY-MM-DD HH:mm:ss \t status \t verify \t workcode ...
export function parseAttLog(body: string): Punch[] {
  const out: Punch[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cols = line.split('\t');
    const pin = (cols[0] ?? '').trim();
    const m = (cols[1] ?? '').trim().match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!pin || !m) continue;
    out.push({
      pin,
      punchTime: `${m[1]} ${m[2]}:${m[3]}:${m[4] ?? '00'}`,
      date: m[1],
      time: `${m[2]}:${m[3]}`,
      status: (cols[2] ?? '').trim(),
      verify: (cols[3] ?? '').trim(),
    });
  }
  return out;
}

type EmpLite = { _id: unknown; empId: string; name: string; shiftStart: string; shiftEnd: string };

// จับคู่ PIN กับ empId — ตรงตัว หรือเทียบเฉพาะตัวเลข เช่น User ID ในเครื่อง '7' หรือ 'N0007' ↔ 'EMP-007'
function matchEmployee(pin: string, employees: EmpLite[]): EmpLite | undefined {
  const exact = employees.find(e => e.empId.trim() === pin);
  if (exact) return exact;
  // ตัวอักษรนำหน้าได้ เช่น 'N0005' → 5 (ตัวเลขต้องอยู่ท้ายสุด)
  const m = pin.match(/^[A-Za-z_-]*(\d+)$/);
  if (m) {
    return employees.find(e => {
      const digits = e.empId.replace(/\D/g, '');
      return digits !== '' && Number(digits) === Number(m[1]);
    });
  }
  return undefined;
}

const NON_WORK = ['absent', 'leave', 'holiday'];
const MIN_CHECKOUT_GAP_MIN = 60;

// ช่วงเวลาที่นับว่าเป็นสแกนพักเที่ยง (สแกนที่ไม่ใช่ครั้งแรกและตกในช่วงนี้ = ออกพัก/กลับจากพัก)
// เปลี่ยนได้ด้วย env ZK_LUNCH_FROM / ZK_LUNCH_TO (HH:mm)
const LUNCH_FROM = timeToMinutes(process.env.ZK_LUNCH_FROM || '11:00');
const LUNCH_TO   = timeToMinutes(process.env.ZK_LUNCH_TO   || '14:30');

// แยกสแกนของวันเป็น เข้า / ออกพัก / กลับจากพัก / ออก
// - ครั้งแรก = เข้า · สแกนในช่วงพัก: ครั้งแรก = ออกพัก, ครั้งสุดท้าย = กลับจากพัก (ถ้ามี ≥ 2)
// - ครั้งสุดท้ายนอกช่วงพัก (หลังเวลากลับจากพัก, ห่างจากเข้า ≥ 1 ชม.) = ออก
export function splitPunches(times: string[]): { checkIn: string; breakOut: string; breakIn: string; checkOut: string } {
  const sorted = [...new Set(times)].sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
  const checkIn = sorted[0] ?? '';
  const rest = sorted.slice(1);
  const inLunch = rest.filter(t => timeToMinutes(t) >= LUNCH_FROM && timeToMinutes(t) <= LUNCH_TO);
  const breakOut = inLunch[0] ?? '';
  const breakIn  = inLunch.length >= 2 ? inLunch[inLunch.length - 1] : '';
  const m = timeToMinutes;
  const afterLunch = m(breakIn || breakOut || checkIn);
  const outside = rest.filter(t => !inLunch.includes(t) && m(t) > afterLunch && m(t) - m(checkIn) >= MIN_CHECKOUT_GAP_MIN);
  const checkOut = outside[outside.length - 1] ?? '';
  return { checkIn, breakOut, breakIn, checkOut };
}

// รับเฉพาะเวลาสแกนตั้งแต่วันที่เริ่มใช้งาน — กันข้อมูลเก่าในเครื่องไปแก้รายการลงเวลา/เงินเดือนย้อนหลัง
// เปลี่ยนได้ด้วย env ZK_START_DATE=YYYY-MM-DD
const ZK_START_DATE = process.env.ZK_START_DATE || '2026-12-04';

export async function ingestPunches(deviceSn: string, allPunches: Punch[]): Promise<{ saved: number; skipped: number; unmatched: string[] }> {
  const punches = allPunches.filter(p => p.date >= ZK_START_DATE);
  const skipped = allPunches.length - punches.length;
  if (punches.length === 0) return { saved: 0, skipped, unmatched: [] };
  await connectDB();

  const employees = await Employee.find({}, { empId: 1, name: 1, shiftStart: 1, shiftEnd: 1 }).lean() as unknown as EmpLite[];

  const unmatched = new Set<string>();
  const touched = new Map<string, { emp: EmpLite; date: string }>(); // key = empId|date
  let saved = 0;

  for (const p of punches) {
    const emp = matchEmployee(p.pin, employees);
    if (!emp) unmatched.add(p.pin);
    const res = await AttendanceLog.updateOne(
      { deviceSn, pin: p.pin, punchTime: p.punchTime },
      { $setOnInsert: { ...p, deviceSn, employeeId: emp?._id ?? null, createdAt: new Date() } },
      { upsert: true },
    );
    if (res.upsertedCount) saved++;
    if (emp) touched.set(`${String(emp._id)}|${p.date}`, { emp, date: p.date });
  }

  for (const { emp, date } of touched.values()) {
    await recomputeDay(emp, date);
  }

  return { saved, skipped, unmatched: [...unmatched] };
}

// สรุปเวลาเข้า (สแกนแรก) / ออก (สแกนสุดท้าย) ของพนักงาน 1 คน ใน 1 วัน
async function recomputeDay(emp: EmpLite, date: string) {
  const logs = await AttendanceLog.find({ employeeId: emp._id, date }).sort({ punchTime: 1 }).lean() as unknown as { time: string }[];
  if (logs.length === 0) return;

  const { checkIn, breakOut, breakIn, checkOut } = splitPunches(logs.map(l => l.time));

  const day = new Date(`${date}T00:00:00.000Z`);
  const shift = await Shift.findOne({ employeeId: emp._id, date: day }).lean() as { _id: unknown; shiftStart: string; shiftEnd: string } | null;
  const existing = await Attendance.findOne({ employeeId: emp._id, date: day });

  // ถ้ามีการอนุมัติแก้เวลาไว้แล้ว ไม่เขียนทับเวลาที่แอดมินอนุมัติ
  if (existing) {
    const corrected = await TimeCorrection.exists({ attendanceId: existing._id, status: 'approved' });
    if (corrected) return;
  }

  const shiftStart = (existing?.shiftStart as string) || shift?.shiftStart || emp.shiftStart || '';
  const shiftEnd   = (existing?.shiftEnd as string)   || shift?.shiftEnd   || emp.shiftEnd   || '';

  const lateMinutes = calcLateMinutes(shiftStart, checkIn);
  const breakLateMinutes = calcBreakLateMinutes(breakOut, breakIn);
  const otMinutes   = checkOut ? calcOTMinutes(shiftEnd, checkOut) : 0;
  const hoursWorked = calcHoursWorked(checkIn, checkOut, breakOut, breakIn);
  const autoStatus  = minutesToBilledHours(lateMinutes) + minutesToBilledHours(breakLateMinutes) > 0 ? 'late' : 'present';

  const keepStatus = existing && NON_WORK.includes(existing.status as string) && existing.status !== 'absent';

  await Attendance.updateOne(
    { employeeId: emp._id, date: day },
    {
      $set: {
        checkIn, checkOut, breakOut, breakIn, shiftStart, shiftEnd,
        lateMinutes, breakLateMinutes, otMinutes, hoursWorked,
        ...(keepStatus ? {} : { status: autoStatus }),
      },
      $setOnInsert: {
        employeeName: emp.name,
        shiftId: shift?._id ?? null,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
}

// ── สถานะเครื่อง ────────────────────────────────────────────────────────────────
// INFO จาก getrequest: firmware,users,fingerprints,attlogs,ip,...
export async function touchDevice(sn: string, info?: string | null) {
  try {
    await connectDB();
    const set: Record<string, unknown> = { lastSeen: new Date() };
    if (info) {
      const parts = info.split(',');
      if (parts[0]) set.firmware = parts[0];
      if (parts[1] && /^\d+$/.test(parts[1])) set.userCount = Number(parts[1]);
      if (parts[4]) set.ip = parts[4];
    }
    await ZkDevice.updateOne({ sn }, { $set: set, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  } catch (err) {
    console.error('[zkteco] touchDevice failed', err);
  }
}

export async function recordDevicePunches(sn: string, punches: Punch[], unmatched: string[]) {
  const last = punches[punches.length - 1];
  await connectDB();
  await ZkDevice.updateOne(
    { sn },
    {
      $set: {
        lastSeen: new Date(),
        unmatchedPins: unmatched,
        ...(last ? { lastPunchAt: new Date(), lastPunchPin: last.pin, lastPunchTime: last.punchTime } : {}),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
}

// เครื่องส่ง heartbeat ทุก ~30 วินาที — ถ้าเงียบเกิน 3 นาทีถือว่าออฟไลน์
const ONLINE_MS = 3 * 60 * 1000;

export interface ZkDeviceRow {
  sn: string;
  online: boolean;
  lastSeen: string | null;
  lastPunchAt: string | null;
  lastPunchPin: string;
  lastPunchTime: string;
  unmatchedPins: string[];
  firmware: string;
  ip: string;
  userCount: number;
}

export async function getZkDevices(): Promise<ZkDeviceRow[]> {
  await connectDB();
  const docs = await ZkDevice.find({}).sort({ sn: 1 }).lean() as unknown as Record<string, unknown>[];
  const now = Date.now();
  return docs.map(d => ({
    sn: d.sn as string,
    online: !!d.lastSeen && now - (d.lastSeen as Date).getTime() < ONLINE_MS,
    lastSeen: d.lastSeen ? (d.lastSeen as Date).toISOString() : null,
    lastPunchAt: d.lastPunchAt ? (d.lastPunchAt as Date).toISOString() : null,
    lastPunchPin: (d.lastPunchPin as string) ?? '',
    lastPunchTime: (d.lastPunchTime as string) ?? '',
    unmatchedPins: (d.unmatchedPins as string[]) ?? [],
    firmware: (d.firmware as string) ?? '',
    ip: (d.ip as string) ?? '',
    userCount: (d.userCount as number) ?? 0,
  }));
}

// พนักงานที่เคยมีเวลาสแกนเข้าระบบแล้ว (ไว้แสดงว่าตั้งค่าในเครื่องถูกแล้ว)
export async function getScannedEmployeeLastPunch(): Promise<Record<string, string>> {
  await connectDB();
  const rows = await AttendanceLog.aggregate([
    { $match: { employeeId: { $ne: null } } },
    { $group: { _id: '$employeeId', last: { $max: '$punchTime' } } },
  ]) as { _id: unknown; last: string }[];
  return Object.fromEntries(rows.map(r => [String(r._id), r.last]));
}

// User ID ที่ต้องตั้งในเครื่อง = ตัวเลขท้ายรหัสพนักงาน (EMP-012 → 12)
export function deviceUserIdFor(empId: string): string {
  const digits = empId.replace(/\D/g, '');
  return digits ? String(Number(digits)) : empId;
}
