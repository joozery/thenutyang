import { Schema, model, models } from 'mongoose';

// สถานะเครื่องสแกนนิ้ว ZKTeco — อัปเดตทุกครั้งที่เครื่องติดต่อเข้ามา
const zkDeviceSchema = new Schema({
  sn:             { type: String, required: true, unique: true },
  lastSeen:       { type: Date, default: null },
  lastPunchAt:    { type: Date, default: null },     // เวลาที่ได้รับข้อมูลสแกนล่าสุด
  lastPunchPin:   { type: String, default: '' },
  lastPunchTime:  { type: String, default: '' },     // เวลาสแกนตามเครื่อง
  unmatchedPins:  { type: [String], default: [] },   // User ID ในเครื่องที่จับคู่พนักงานไม่ได้ (รอบล่าสุด)
  firmware:       { type: String, default: '' },
  ip:             { type: String, default: '' },
  userCount:      { type: Number, default: 0 },
  createdAt:      { type: Date, default: Date.now },
});

export const ZkDevice = models.ZkDevice || model('ZkDevice', zkDeviceSchema);
