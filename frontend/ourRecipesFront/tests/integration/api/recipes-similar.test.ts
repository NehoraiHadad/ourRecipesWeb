// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/recipes/manage/similar/route';
import { draftIndex, compareRecipe } from '@/lib/recipes/similarRecipes';

const { read, authorize } = vi.hoisted(() => ({ read: vi.fn(), authorize: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { recipe: {findMany: read} } }));
vi.mock('@/lib/auth', async () => ({
  ...await vi.importActual<typeof import('@/lib/auth')>('@/lib/auth'),
  requireEditPermission: authorize
}));

const draft = { title: 'לחם', ingredients: '- 2 כוסות קמח\n1 כוס מים\nמלח' };
function post(data: unknown = draft) {
  return POST(new NextRequest('http://localhost/api/recipes/manage/similar', {
    method: 'POST', body: JSON.stringify(data)
  }));
}

beforeEach(() => {
  authorize.mockReset().mockResolvedValue({ok: true});
  read.mockReset().mockResolvedValue([]);
});

describe('import comparison', () => {
  it('refuses unprivileged requests before reading the cookbook', async () => {
    authorize.mockResolvedValue({ok:false, status:403, message:'No access'});
    expect((await post()).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it.each(['', '•', '----\n', 'a'.repeat(16001)])('rejects invalid drafts before querying', async ingredients => {
    expect((await post({title: 'a', ingredients})).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });

  it('handles paginated visible recipes, ranks close names and shows quantity differences', async () => {
    const match = {id: 1, telegram_id: -8, title: 'לֶחֶם', ingredients_list: [
      {name:'קמח', quantity:1, unit:'כוס'}, {name:'מים', quantity:1, unit:'כוס'}, {name:'מלח'}
    ]};
    read.mockResolvedValueOnce([...Array.from({length:250}, (_, i) => ({
      id: 251 - i, title:'בשר', ingredients_list: [{name:'מלח'},{name:'מים'}]
    })),match]).mockResolvedValueOnce([match]);
    const response = await post();
    expect(read.mock.calls[0][0].where).toEqual({ status: 'ACTIVE' });
    expect(read.mock.calls[1][0].where.id).toEqual({ lt: 2 });
    expect((await response.json()).data).toMatchObject({
      partial:false, scanned:251, matches:[{
        telegramId:-8, sameTitle:true, shared:['קמח','מים','מלח'],
        changedMeasures:[{name:'קמח', draft:'2 כוסות', existing:'1 כוס'}]
      }]
    });
  });

  it('distinguishes staple overlap from ingredient similarity and preserves compound names', () => {
    const row = {title:'גרסה', telegramId:2, ingredients:[{name:'מלח'}, {name:'מים'}, {name:'שמן זית'}]};
    expect(compareRecipe(draftIndex('אחר','מים\nמלח\nשמן'),row)).toBeUndefined();
    expect(compareRecipe(draftIndex('אחר','מים\nמלח\nשמן זית\nשמן זית'),row)?.match.shared)
      .toEqual(['מים','מלח','שמן זית']);
  });
});
