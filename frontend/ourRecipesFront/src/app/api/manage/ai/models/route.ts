import type { NextRequest } from 'next/server';
import { adminRequest, dashboard } from '@/lib/ai/control/admin';
import { changeModel } from '@/lib/ai/control/registry';
import { supportSummary } from '@/lib/ai/control/directory';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export function GET(request: NextRequest) {
  return adminRequest(request, () => supportSummary());
}

export function POST(request: NextRequest) {
  return adminRequest(request, async () => {
    const body = await request.json().catch(() => null);
    if (body?.refresh === true && Object.keys(body).length === 1) return dashboard(true);
    await changeModel(body, false);
    return dashboard();
  });
}

export function DELETE(request: NextRequest) {
  return adminRequest(request, async () => {
    await changeModel(await request.json().catch(() => null), true);
    return dashboard();
  });
}
