// plain async function — no 'use server', safe to call from Server Components during render
import connectDB from './mongodb';
import { Attendance } from '@/models/Attendance';
import { Shift } from '@/models/Shift';
import { Employee } from '@/models/Employee';

function dayUTC(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}

export async function generateAttendanceFromShifts(
  date: string,
): Promise<{ created: number }> {
  await connectDB();

  const day  = dayUTC(date);
  const next = new Date(day);
  next.setUTCDate(next.getUTCDate() + 1);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

  const existingShifts = await Shift.find({ date: { $gte: day, $lt: next } }).lean() as {
    _id: unknown;
    employeeId: unknown;
    employeeName: string;
    shiftStart: string;
    shiftEnd: string;
  }[];

  const scheduledEmployees = await Employee.find({ status: 'active', workDays: day.getUTCDay() }).lean() as {
    _id: unknown;
    name: string;
    shiftStart: string;
    shiftEnd: string;
    startDate?: Date;
  }[];

  const shifts = [...existingShifts];
  const existingEmployeeIds = new Set(existingShifts.map(s => String(s.employeeId)));
  for (const emp of scheduledEmployees) {
    if (emp.startDate && day < new Date(emp.startDate)) continue;
    if (existingEmployeeIds.has(String(emp._id))) continue;
    const shift = await Shift.findOneAndUpdate(
      { employeeId: emp._id, date: day },
      {
        $set: {
          employeeId: emp._id,
          employeeName: emp.name,
          date: day,
          shiftStart: emp.shiftStart || '09:00',
          shiftEnd: emp.shiftEnd || '18:00',
          note: 'สร้างจากตารางเวลาประจำพนักงาน',
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true, new: true },
    ).lean() as {
      _id: unknown;
      employeeId: unknown;
      employeeName: string;
      date: Date;
      shiftStart: string;
      shiftEnd: string;
    };
    shifts.push(shift);
    existingEmployeeIds.add(String(emp._id));
  }

  let created = 0;
  for (const s of shifts) {
    const existing = await Attendance.findOne({ employeeId: s.employeeId, date: day });
    if (!existing) {
      await Attendance.create({
        employeeId:   s.employeeId,
        employeeName: s.employeeName,
        shiftId:      s._id,
        date:         day,
        shiftStart:   s.shiftStart,
        shiftEnd:     s.shiftEnd,
        status:       'pending',
      });
      created++;
    } else if (
      date < today &&
      existing.status === 'pending' &&
      !existing.checkIn &&
      !existing.checkOut
    ) {
      // ปิดวันย้อนหลังที่ไม่มีสแกนให้เป็นขาดงานอัตโนมัติ
      // วันปัจจุบันยังคง pending เพื่อไม่ให้เปิดหน้าระหว่างวันแล้วถูกหักเงินทันที
      await Attendance.findByIdAndUpdate(existing._id, {
        $set: { status: 'absent', lateMinutes: 0, otMinutes: 0, hoursWorked: 0 },
      });
    }
  }

  return { created };
}
