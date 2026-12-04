// ZKTeco ADMS: เครื่องถามว่ามีคำสั่งรอไหม (heartbeat) — ยังไม่มีคำสั่งส่งไปเครื่อง
import { isAllowedDevice, touchDevice } from '@/lib/zkteco';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sn = params.get('SN');
  if (!isAllowedDevice(sn)) return new Response('UNKNOWN DEVICE', { status: 403 });
  await touchDevice(sn!, params.get('INFO'));
  return new Response('OK', { headers: { 'Content-Type': 'text/plain' } });
}
