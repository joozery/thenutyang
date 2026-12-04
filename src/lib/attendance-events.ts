// ส่งสัญญาณ "มีเวลาสแกนใหม่" ไปยังหน้าลงเวลาที่เปิดอยู่ (ผ่าน SSE)
// ใช้ EventEmitter ในหน่วยความจำ — ทำงานได้เมื่อเว็บรันเป็น process เดียว (pm2 fork)
import { EventEmitter } from 'node:events';

export interface AttendanceEvent {
  type: 'punch';
  dates: string[]; // วันที่ (YYYY-MM-DD) ที่มีการเปลี่ยนแปลง
}

// เก็บไว้ที่ globalThis เพราะ route แต่ละตัวอาจถูก bundle แยกกัน แต่ต้องใช้ emitter ตัวเดียวกัน
const g = globalThis as unknown as { __attendanceEvents?: EventEmitter };
const emitter = g.__attendanceEvents ?? (g.__attendanceEvents = new EventEmitter());
emitter.setMaxListeners(100);

export function emitAttendanceEvent(event: AttendanceEvent) {
  emitter.emit('event', event);
}

export function onAttendanceEvent(listener: (event: AttendanceEvent) => void): () => void {
  emitter.on('event', listener);
  return () => { emitter.off('event', listener); };
}
