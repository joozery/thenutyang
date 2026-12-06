// Pure functions — ไม่ import mongoose ให้ Client Component ใช้ได้

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

// ชั่วโมงทำงานจริง = (ออก − เข้า) − เวลาพักเที่ยง (หักเมื่อมีทั้งออกพักและกลับจากพัก)
export function calcHoursWorked(checkIn: string, checkOut: string, breakOut = '', breakIn = ''): number {
  if (!checkIn || !checkOut) return 0;
  const total = timeToMinutes(checkOut) - timeToMinutes(checkIn);
  const brk = breakOut && breakIn ? Math.max(0, timeToMinutes(breakIn) - timeToMinutes(breakOut)) : 0;
  return Math.max(0, total - brk) / 60;
}

export function calcLateMinutes(shiftStart: string, checkIn: string): number {
  if (!shiftStart || !checkIn) return 0;
  return Math.max(0, timeToMinutes(checkIn) - timeToMinutes(shiftStart));
}

export function calcBreakLateMinutes(breakOut: string, breakIn: string, breakMinutes = 60): number {
  if (!breakOut || !breakIn) return 0;
  return Math.max(0, timeToMinutes(breakIn) - timeToMinutes(breakOut) - breakMinutes);
}

export function calcOTMinutes(shiftEnd: string, checkOut: string): number {
  if (!shiftEnd || !checkOut) return 0;
  return Math.max(0, timeToMinutes(checkOut) - timeToMinutes(shiftEnd));
}

export function minutesToBilledHours(minutes: number): number {
  if (minutes <= 10) return 0;
  return Math.ceil((minutes - 10) / 60);
}

export function calcLateDeduct(lateMinutes: number, ratePerHour: number): number {
  return minutesToBilledHours(lateMinutes) * ratePerHour;
}

export function calcOTPay(otMinutes: number, ratePerHour: number): number {
  return minutesToBilledHours(otMinutes) * ratePerHour;
}

export function calcParttimeOTPay(otMinutes: number, hourlyRate: number): number {
  return minutesToBilledHours(otMinutes) * hourlyRate * 1.5;
}
