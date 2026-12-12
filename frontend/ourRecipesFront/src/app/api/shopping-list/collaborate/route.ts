import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { handleApiError, NotFoundError, BadRequestError } from '@/lib/utils/api-errors';

export const dynamic = 'force-dynamic';

function access(request: Request) {
  const key = request.headers.get('X-Shopping-Key') ?? '';
  if (!/^[0-9a-f]{64}$/.test(key)) throw NotFoundError('Link unavailable');
  return { shopping_link_hash: createHash('sha256').update(key).digest('hex') };
}

export async function GET(request: Request) {
  try {
    const list = await prisma.menu.findUnique({
      where: access(request),
      select: { name: true, shopping_list_items: {
        orderBy: [{ category: 'asc' }, { ingredient_name: 'asc' }, { id: 'asc' }],
        select: { id: true, ingredient_name: true, category: true, quantity: true, is_checked: true, at_home: true }
      } }
    });
    if (!list) throw NotFoundError('Link unavailable');
    return Response.json(list, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return handleApiError(error); }
}

export async function PATCH(request: Request) {
  try {
    const menu = access(request);
    const body = await request.json().catch(() => null);
    if (!Number.isInteger(body?.id) || body.id <= 0 || body.id > 2147483647 || typeof body.is_checked !== 'boolean') {
      throw BadRequestError('Invalid item');
    }
    // Check the current link and item together. Pantry designations are owner-only.
    const { count } = await prisma.shoppingListItem.updateMany({
      where: { id: body.id, menu, at_home: false },
      data: { is_checked: body.is_checked }
    });
    if (!count) throw NotFoundError('Item unavailable');
    return new Response(null, { status: 204 });
  } catch (error) { return handleApiError(error); }
}
