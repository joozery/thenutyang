// ZKTeco ADMS (Push protocol) — เครื่องสแกนนิ้วส่งข้อมูลเข้ามาที่นี่
// ตั้งค่าที่เครื่อง: COMM → Cloud Server Setting → Server Address = โดเมนเว็บ, HTTPS เปิด, Port 443
import { revalidatePath } from 'next/cache';
import { emitAttendanceEvent } from '@/lib/attendance-events';
import { ingestPunches, isAllowedDevice, parseAttLog, recordDevicePunches, touchDevice } from '@/lib/zkteco';

export const dynamic = 'force-dynamic';

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });

// Handshake: เครื่องขอค่าตั้งค่าตอนเริ่มเชื่อมต่อ
export async function GET(request: Request) {
  const sn = new URL(request.url).searchParams.get('SN');
  if (!isAllowedDevice(sn)) return text('UNKNOWN DEVICE', 403);
  console.log('[zkteco] handshake', sn);
  await touchDevice(sn!);
  return text([
    `GET OPTION FROM: ${sn}`,
    'ATTLOGStamp=None',
    'OPERLOGStamp=9999',
    'ATTPHOTOStamp=None',
    'ErrorDelay=60',
    'Delay=30',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog',
    'TimeZone=7',
    'Realtime=1',
    'Encrypt=None',
  ].join('\n'));
}

// อัปโหลดข้อมูล: table=ATTLOG คือเวลาสแกน, ตารางอื่นตอบ OK แล้วข้าม
export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const sn = params.get('SN');
  if (!isAllowedDevice(sn)) return text('UNKNOWN DEVICE', 403);

  const table = params.get('table');
  const body = await request.text();
  if (table !== 'ATTLOG') {
    await touchDevice(sn!);
    return text('OK');
  }

  try {
    const punches = parseAttLog(body);
    const { saved, skipped, unmatched } = await ingestPunches(sn!, punches);
    console.log(`[zkteco] ${sn} ATTLOG received=${punches.length} saved=${saved} skippedOld=${skipped}` +
      (unmatched.length ? ` unmatchedPins=${unmatched.join(',')}` : ''));
    await recordDevicePunches(sn!, punches, unmatched);
    if (saved > 0) {
      revalidatePath('/admin/attendance');
      revalidatePath('/admin/payroll');
      emitAttendanceEvent({ type: 'punch', dates: [...new Set(punches.map(p => p.date))] });
    }
    return text(`OK: ${punches.length}`);
  } catch (err) {
    console.error('[zkteco] ingest failed', err);
    // ตอบ error เพื่อให้เครื่องส่งซ้ำรอบหน้า
    return text('ERROR', 500);
  }
}
