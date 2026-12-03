// ZKTeco ADMS: เครื่องถามว่ามีคำสั่งรอไหม (heartbeat) — ยังไม่มีคำสั่งส่งไปเครื่อง
import { isAllowedDevice } from '@/lib/zkteco';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const sn = new URL(request.url).searchParams.get('SN');
  if (!isAllowedDevice(sn)) return new Response('UNKNOWN DEVICE', { status: 403 });
  return new Response('OK', { headers: { 'Content-Type': 'text/plain' } });
}
