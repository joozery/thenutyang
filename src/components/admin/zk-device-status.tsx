import Link from 'next/link';
import { Fingerprint, AlertTriangle } from 'lucide-react';
import type { ZkDeviceRow } from '@/lib/zkteco';

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
  });
}

export function ZkDeviceStatus({ devices }: { devices: ZkDeviceRow[] }) {
  if (devices.length === 0) {
    return (
      <div className="bg-white border border-slate-100 rounded-2xl p-4 mb-4 flex items-center gap-3">
        <Fingerprint size={20} className="text-slate-400 shrink-0" />
        <p className="text-sm text-slate-500">ยังไม่มีเครื่องสแกนนิ้วเชื่อมต่อเข้าระบบ</p>
        <Link href="/admin/attendance/scanner" className="ml-auto text-sm font-semibold text-indigo-600 hover:underline">วิธีตั้งค่า →</Link>
      </div>
    );
  }

  return (
    <div className="space-y-2 mb-4">
      {devices.map(d => {
        const { online } = d;
        return (
          <div key={d.sn} className="bg-white border border-slate-100 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="flex items-center gap-2">
                <Fingerprint size={20} className={online ? 'text-emerald-600' : 'text-slate-400'} />
                <span className="font-bold text-slate-900">เครื่องสแกนนิ้ว</span>
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full ${online ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-red-500'}`} />
                  {online ? 'เชื่อมต่ออยู่' : 'ขาดการเชื่อมต่อ'}
                </span>
              </div>
              <span className="text-xs text-slate-500">
                ติดต่อล่าสุด {d.lastSeen ? fmtDateTime(d.lastSeen) : '—'}
              </span>
              <span className="text-xs text-slate-500">
                สแกนล่าสุด {d.lastPunchTime ? `${d.lastPunchTime.slice(0, 16)} (รหัส ${d.lastPunchPin})` : '—'}
              </span>
              <span className="text-xs text-slate-400 md:ml-auto">
                SN {d.sn}{d.userCount ? ` · ผู้ใช้ในเครื่อง ${d.userCount} คน` : ''}
              </span>
              <Link href="/admin/attendance/scanner" className="text-sm font-semibold text-indigo-600 hover:underline">วิธีตั้งค่า / ใช้งาน →</Link>
            </div>
            {d.unmatchedPins.length > 0 && (
              <div className="mt-3 flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                <AlertTriangle size={16} className="text-amber-500 shrink-0 mt-0.5" />
                <span>
                  รหัสในเครื่องที่ไม่ตรงกับพนักงาน: <b>{d.unmatchedPins.join(', ')}</b> — ตั้ง User ID ในเครื่องให้เป็นเลขท้ายรหัสพนักงาน (เช่น EMP-007 → 7)
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
