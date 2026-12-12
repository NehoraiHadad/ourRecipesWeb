// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

const url = process.env.TIMER_PUSH_TEST_DATABASE_URL;

describe.skipIf(!url)('Menu shopping list on isolated PostgreSQL', () => {
  it('scales, preserves units, merges fractions and rolls back an interrupted rebuild', async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/recipes_push_test') {
      throw new Error('Use the isolated local recipes_push_test database');
    }
    vi.stubEnv('DATABASE_URL', url!);
    const { prisma } = await import('@/lib/prisma');
    const { generateShoppingList } = await import('@/lib/services/shoppingListService');
    const { recipeShareProof } = await import('@/lib/recipes/share');
    vi.stubEnv('JWT_SECRET', crypto.randomUUID());
    const { GET } = await import('@/app/api/recipes/shared/[id]/route');
    const ids: number[] = [];
    let menuId: number | undefined;
    try {
      for (const unit of ['כוס', 'גרם']) {
        const recipe = await prisma.recipe.create({ data: {
          telegram_id: -Math.ceil(Math.random() * 1000000000), servings: 4,
          raw_content: 'מתכון ניסוי', ingredients_list: [
            { name: 'קמח', quantity: unit === 'כוס' ? 1 : 100, unit },
            { name: 'שמן', quantity: '1/2', unit: 'כוס' },
            { name: 'בצל', quantity: 2 },
            { name: 'פלפל', quantity: '2-3' }
          ]
        } });
        ids.push(recipe.id);
      }
      const menu = await prisma.menu.create({ data: {
        name: 'ניסוי', total_servings: 8, user_id: 'test', is_public: true,
        share_token: crypto.randomUUID().replaceAll('-', ''),
        meals: { create: { meal_order: 1, meal_type: 'ערב',
          recipes: { create: ids.map(recipe_id => ({ recipe_id, servings: 8 })) } } }
      } });
      menuId = menu.id;
      const rebuild = () => prisma.$transaction(tx => generateShoppingList(menu.id, tx));
      const items = Object.values(await rebuild()).flat();
      expect(items.map(item => item.quantity)).toEqual(expect.arrayContaining(['2 כוס', '200 גרם', '8', '2-3']));
      expect(items.filter(item => item.ingredient_name === 'שמן')).toMatchObject([{ quantity: '2 כוס' }]);
      expect(items.filter(item => item.ingredient_name === 'קמח')).toHaveLength(2);
      await prisma.shoppingListItem.update({ where: { id: items[0].id }, data: { is_checked: true } });
      expect(Object.values(await rebuild()).flat().filter(i => i.is_checked)).toHaveLength(1);
      const where = { menu_id: menu.id };
      const before = await prisma.shoppingListItem.findMany({ where, orderBy: { id: 'asc' } });
      await expect(prisma.$transaction(async tx => {
        await generateShoppingList(menu.id, tx);
        throw new Error('interrupted');
      })).rejects.toThrow('interrupted');
      expect(await prisma.shoppingListItem.findMany({ where, orderBy: { id: 'asc' } })).toEqual(before);
      const row = await prisma.recipe.findUniqueOrThrow({ where: { id: ids[0] } });
      const fetch = (headers: Record<string, string>) => GET(new Request('http://localhost', { headers }),
        { params: { id: String(row.telegram_id) } });
      const direct = { 'X-Recipe-Share': recipeShareProof(row) };
      const shared = { 'X-Menu-Share': menu.share_token };
      expect((await fetch(direct)).status).toBe(200);
      expect((await fetch(shared)).status).toBe(200);
      await prisma.menu.update({ where: { id: menu.id }, data: { is_public: false } });
      await prisma.recipe.update({ where: { id: row.id }, data: { title: 'עודכן' } });
      expect((await fetch(shared)).status).toBe(404);
      expect((await fetch(direct)).status).toBe(404);
    } finally {
      if (menuId) await prisma.menu.delete({ where: { id: menuId } });
      await prisma.recipe.deleteMany({ where: { id: { in: ids } } });
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('deduplicates concurrent saves without resetting checkboxes or merging accounts', async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/recipes_push_test') {
      throw new Error('Use the isolated local recipes_push_test database');
    }
    vi.stubEnv('DATABASE_URL', url!);
    vi.stubEnv('JWT_SECRET', crypto.randomUUID());
    const { prisma } = await import('@/lib/prisma');
    const { POST } = await import('@/app/api/menus/route');
    const { signSession } = await import('@/lib/auth/session');
    const { NextRequest } = await import('next/server');
    const owner = crypto.randomUUID();
    const other = crypto.randomUUID();
    const saveId = crypto.randomUUID();
    try {
      const submit = async (sub: string, id: string = saveId) => {
        const token = await signSession({ sub, type: 'telegram', permissions: { can_edit: false } });
        const res = await POST(new NextRequest('http://localhost/api/menus', {
          method: 'POST', headers: { authorization: 'Bearer ' + token },
          body: JSON.stringify({ saveId: id, preview: { meals: [] }, preferences: { name: 'ניסוי' } })
        }));
        return { status: res.status, data: await res.json() };
      };
      const attempts = await Promise.all([submit(owner), submit(owner)]);
      expect(attempts.map(r => r.status).sort()).toEqual([200, 201]);
      const menuId = attempts[0].data.menu.id;
      expect(attempts[1].data.menu.id).toBe(menuId);
      await prisma.shoppingListItem.create({ data: {
        menu_id: menuId, ingredient_name: 'קמח', is_checked: true
      } });
      expect(Object.values((await submit(owner)).data.shopping_list).flat()).toMatchObject([{ is_checked: true }]);
      expect((await submit(other)).data.menu.id).not.toBe(menuId);
      expect((await submit(owner, crypto.randomUUID())).data.menu.id).not.toBe(menuId);
      expect(await prisma.menu.count({ where: { user_id: owner } })).toBe(2);
    } finally {
      await prisma.menu.deleteMany({ where: { user_id: { in: [owner, other] } } });
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('restricts links to one list, protects pantry items and immediately invalidates replaced keys', async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/recipes_push_test') {
      throw new Error('Use the isolated local recipes_push_test database');
    }
    vi.stubEnv('DATABASE_URL', url!);
    vi.stubEnv('JWT_SECRET', crypto.randomUUID());
    const { prisma } = await import('@/lib/prisma');
    const links = await import('@/app/api/menus/[id]/shopping-list/link/route');
    const peer = await import('@/app/api/shopping-list/collaborate/route');
    const { signSession } = await import('@/lib/auth/session');
    const { NextRequest } = await import('next/server');
    const owner = crypto.randomUUID();
    try {
      const create = () => prisma.menu.create({ data: {
        name: 'ארוחה', total_servings: 2, user_id: owner, share_token: crypto.randomUUID().replaceAll('-', ''),
        shopping_list_items: { create: [{ ingredient_name: 'פלפל' }, { ingredient_name: 'מלח', at_home: true }] }
      }, include: { shopping_list_items: { orderBy: { at_home: 'asc' } } } });
      const menu = await create();
      const second = await create();
      const [item, pantry] = menu.shopping_list_items;
      const manage = async (sub: string, method: 'POST' | 'DELETE' = 'POST') => {
        const token = await signSession({ sub, type: 'telegram', permissions: { can_edit: false } });
        return links[method](new NextRequest('http://localhost', {
          method, headers: { authorization: 'Bearer ' + token }
        }), { params: { id: String(menu.id) } });
      };
      const read = (key: string) => peer.GET(new Request('http://localhost', { headers: { 'X-Shopping-Key': key } }));
      const mark = (key: string, id: number) => peer.PATCH(new Request('http://localhost', {
        method: 'PATCH', headers: { 'X-Shopping-Key': key },
        body: JSON.stringify({ id, is_checked: true, at_home: true })
      }));
      expect(menu.shopping_link_hash).toBeNull();
      expect((await manage(crypto.randomUUID())).status).toBe(404);
      const { key } = await (await manage(owner)).json();
      const list = await (await read(key)).json();
      expect(list.shopping_list_items).toHaveLength(2);
      expect(Object.keys(list).sort()).toEqual(['name', 'shopping_list_items']);
      expect((await mark(key, second.shopping_list_items[0].id)).status).toBe(404);
      expect((await mark(key, pantry.id)).status).toBe(404);
      expect((await mark(key, item.id)).status).toBe(204);
      expect(await prisma.shoppingListItem.findUnique({ where: { id: item.id } }))
        .toMatchObject({ is_checked: true, at_home: false });
      const { key: rotated } = await (await manage(owner)).json();
      expect((await read(key)).status).toBe(404);
      expect((await read(rotated)).status).toBe(200);
      expect((await manage(owner, 'DELETE')).status).toBe(200);
      expect((await mark(rotated, item.id)).status).toBe(404);
      expect((await read(rotated)).status).toBe(404);
    } finally {
      await prisma.menu.deleteMany({ where: { user_id: owner } });
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });
});
