// SSE: แจ้งหน้าลงเวลาให้ดึงข้อมูลใหม่เมื่อมีเวลาสแกนเข้ามา (ป้องกันด้วย admin session ใน proxy.ts)
import { onAttendanceEvent } from '@/lib/attendance-events';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        try { controller.enqueue(encoder.encode(chunk)); } catch { cleanup(); }
      };

      send('retry: 5000\n\n');
      const off = onAttendanceEvent(ev => send(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`));
      // heartbeat กัน nginx ตัดการเชื่อมต่อ (proxy_read_timeout ปกติ 60 วินาที)
      const ping = setInterval(() => send(': ping\n\n'), 25_000);

      cleanup = () => {
        clearInterval(ping);
        off();
        try { controller.close(); } catch {}
      };
      request.signal.addEventListener('abort', () => cleanup());
    },
    cancel() { cleanup(); },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
