import { NextRequest } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
import { requireAuth, authErrorResponse } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { handleApiError, NotFoundError } from '@/lib/utils/api-errors';
import { validateId } from '@/lib/utils/api-validation';

type Params = { params: { id: string } };

async function setAccess(request: NextRequest, { params }: Params, enable: boolean) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return authErrorResponse(auth);
    const id = validateId(params.id);
    const key = enable ? randomBytes(32).toString('hex') : null;
    const result = await prisma.menu.updateMany({
      where: { id, user_id: auth.session.sub },
      data: { shopping_link_hash: key && createHash('sha256').update(key).digest('hex') }
    });
    if (!result.count) throw NotFoundError('Menu not found');
    // Only the creator sees the raw key, once, after a deliberate action.
    return Response.json({ key }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return handleApiError(error); }
}

export function POST(request: NextRequest, context: Params) { return setAccess(request, context, true); }
export function DELETE(request: NextRequest, context: Params) { return setAccess(request, context, false); }
