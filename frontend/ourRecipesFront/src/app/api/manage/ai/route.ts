import type { NextRequest } from 'next/server';
import { adminRequest, dashboard, updateSettings } from '@/lib/ai/control/admin';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return adminRequest(request, dashboard);
}

export function PUT(request: NextRequest) {
  return adminRequest(request, async () => updateSettings(await request.json().catch(() => null)));
}
