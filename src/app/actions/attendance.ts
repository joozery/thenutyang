'use server';

import { revalidatePath } from 'next/cache';
import connectDB from '@/lib/mongodb';
import { Attendance } from '@/models/Attendance';
import { calcHoursWorked, calcLateMinutes, calcBreakLateMinutes, calcOTMinutes, minutesToBilledHours } from '@/lib/attendance-calc';
import { generateAttendanceFromShifts } from '@/lib/generate-attendance';
import type { AttendanceStatus } from '@/models/Attendance';

function dayUTC(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

// statuses ที่ไม่นับเข้างาน — ไม่ควรมี late/OT
const NON_WORK_STATUSES: AttendanceStatus[] = ['absent', 'leave', 'holiday'];

// ── สร้างรายการลงเวลาจากเวรงานของวัน (idempotent) ─────────────────────────────
// Server Action wrapper — for client-component use; page.tsx calls lib directly
export async function generateFromShifts(
  date: string,
): Promise<{ ok: boolean; created: number; error?: string }> {
  try {
    const { created } = await generateAttendanceFromShifts(date);
    revalidatePath('/admin/attendance');
    return { ok: true, created };
  } catch (err) {
    console.error('[generateFromShifts]', err);
    return { ok: false, created: 0, error: String(err) };
  }
}

// ── แก้ไขข้อมูลลงเวลา (admin) ─────────────────────────────────────────────────
export async function updateAttendance(
  id: string,
  data: { checkIn?: string; checkOut?: string; breakOut?: string; breakIn?: string; status?: AttendanceStatus; note?: string },
): Promise<{ ok: boolean; error?: string }> {
  try {
    await connectDB();
    const rec = await Attendance.findById(id);
    if (!rec) return { ok: false, error: 'ไม่พบรายการ' };

    const checkIn  = data.checkIn  !== undefined ? data.checkIn  : (rec.checkIn  as string);
    const checkOut = data.checkOut !== undefined ? data.checkOut : (rec.checkOut as string);
    const breakOut = data.breakOut !== undefined ? data.breakOut : ((rec.breakOut as string) ?? '');
    const breakIn  = data.breakIn  !== undefined ? data.breakIn  : ((rec.breakIn as string) ?? '');

    // ถ้าเป็น absent/leave/holiday → ไม่นับสาย/OT
    const isNonWork = data.status !== undefined && NON_WORK_STATUSES.includes(data.status);

    const lateMin     = isNonWork ? 0 : (checkIn && rec.shiftStart)  ? calcLateMinutes(rec.shiftStart as string, checkIn) : (rec.lateMinutes as number);
    const breakLateMin = isNonWork ? 0 : calcBreakLateMinutes(breakOut, breakIn);
    const otMin       = isNonWork ? 0 : (checkOut && rec.shiftEnd)   ? calcOTMinutes(rec.shiftEnd as string, checkOut)   : (rec.otMinutes as number);
    const hoursWorked = isNonWork ? 0 : calcHoursWorked(checkIn, checkOut, breakOut, breakIn);

    // status priority: explicit > auto-calculate
    const finalStatus: AttendanceStatus = data.status !== undefined
      ? data.status
      : minutesToBilledHours(lateMin) > 0 ? 'late'
        : checkIn ? 'present'
          : 'pending';

    await Attendance.findByIdAndUpdate(id, {
      $set: {
        checkIn,
        checkOut,
        breakOut,
        breakIn,
        lateMinutes:  lateMin,
        breakLateMinutes: breakLateMin,
        otMinutes:    otMin,
        hoursWorked,
        status:       finalStatus,
        note:         data.note !== undefined ? data.note : (rec.note as string),
      },
    });
    revalidatePath('/admin/attendance');
    revalidatePath('/admin/payroll');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

// ── บันทึก/แก้ไขการลงเวลา 1 คน/วัน (compat) ───────────────────────────────────
export async function saveAttendance(data: {
  employeeId: string; date: string; status: string;
  checkIn?: string; checkOut?: string;
  lateMinutes?: number; otMinutes?: number; note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await connectDB();
    const day         = dayUTC(data.date);
    const hoursWorked = calcHoursWorked(data.checkIn ?? '', data.checkOut ?? '');
    await Attendance.findOneAndUpdate(
      { employeeId: data.employeeId, date: day },
      { $set: { ...data, date: day, hoursWorked }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, new: true },
    );
    revalidatePath('/admin/attendance');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

// ── bulk save (compat) ────────────────────────────────────────────────────────
export async function saveAttendanceBulk(rows: {
  employeeId: string; date: string; status: string;
  checkIn?: string; checkOut?: string;
  lateMinutes?: number; otMinutes?: number; note?: string;
}[]): Promise<{ ok: boolean; error?: string }> {
  try {
    await connectDB();
    const ops = rows.map(r => ({
      updateOne: {
        filter: { employeeId: r.employeeId, date: dayUTC(r.date) },
        update: {
          $set: { ...r, date: dayUTC(r.date), hoursWorked: calcHoursWorked(r.checkIn ?? '', r.checkOut ?? '') },
          $setOnInsert: { createdAt: new Date() },
        },
        upsert: true,
      },
    }));
    if (ops.length) await Attendance.bulkWrite(ops);
    revalidatePath('/admin/attendance');
    revalidatePath('/admin/payroll');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function deleteAttendance(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await connectDB();
    await Attendance.findByIdAndDelete(id);
    revalidatePath('/admin/attendance');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
