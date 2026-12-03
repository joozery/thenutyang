import { Schema, model, models } from 'mongoose';

// เวลาสแกนดิบจากเครื่องสแกนนิ้ว ZKTeco (ADMS push) — 1 document ต่อการสแกน 1 ครั้ง
const attendanceLogSchema = new Schema({
  deviceSn:   { type: String, required: true },          // Serial number ของเครื่อง
  pin:        { type: String, required: true },          // รหัสผู้ใช้ในเครื่อง (ต้องตรงกับ Employee.empId)
  punchTime:  { type: String, required: true },          // 'YYYY-MM-DD HH:mm:ss' เวลาท้องถิ่นของเครื่อง
  date:       { type: String, required: true },          // 'YYYY-MM-DD'
  time:       { type: String, required: true },          // 'HH:mm'
  status:     { type: String, default: '' },             // 0=เข้า 1=ออก ฯลฯ (ตามที่กดบนเครื่อง)
  verify:     { type: String, default: '' },             // วิธียืนยัน 1=นิ้ว 15=หน้า ฯลฯ
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
  createdAt:  { type: Date, default: Date.now },
});

// กันข้อมูลซ้ำเมื่อเครื่องส่งซ้ำ
attendanceLogSchema.index({ deviceSn: 1, pin: 1, punchTime: 1 }, { unique: true });
attendanceLogSchema.index({ pin: 1, date: 1 });

export const AttendanceLog = models.AttendanceLog || model('AttendanceLog', attendanceLogSchema);
