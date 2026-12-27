import { requireCronSecret } from '@/lib/internal/auth';
import { supportSummary } from '@/lib/ai/control/directory';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  const denied = requireCronSecret(request);
  if (denied) return denied;
  const summary = await supportSummary(true);
  return Response.json(summary, { status: summary.checkedAt ? 200 : 503 });
}
