import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { menuService } from '@/services/menuService';
import { activateShopping, cacheShopping, cachedShopping, discardBlocked, flushShopping, pendingItems, queueCheck } from '@/services/shoppingSync';

vi.mock('@/services/menuService', () => ({ menuService: { updateShoppingItemStatus: vi.fn() } }));
const update = vi.mocked(menuService.updateShoppingItemStatus);

describe('Shopping checkbox sync', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    update.mockReset();
    activateShopping('first');
  });
  afterEach(() => vi.restoreAllMocks());

  it('coalesces offline toggles and sends the latest value on reconnect', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    queueCheck('first', 2, 1, true);
    queueCheck('first', 2, 1, false);
    expect(pendingItems('first', 2).size).toBe(1);
    expect(update).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    await flushShopping('first');
    expect(update).toHaveBeenCalledExactlyOnceWith(1, false);
    expect(pendingItems('first', 2).size).toBe(0);
  });

  it('retains an edit made while the earlier request is in flight', async () => {
    update.mockImplementationOnce(async () => {
      queueCheck('first', 2, 1, false);
      throw new Error('first write failed');
    });
    queueCheck('first', 2, 1, true);
    await flushShopping('first');
    expect(update.mock.calls).toEqual([[1, true], [1, false]]);
    expect(pendingItems('first', 2).size).toBe(0);
  });

  it('isolates account snapshots and queue entries', async () => {
    cacheShopping('first', 2, 'list', {});
    expect(cachedShopping('first', 2)?.name).toBe('list');
    activateShopping(null);
    activateShopping('second');
    queueCheck('first', 2, 1, true);
    await flushShopping('first');
    expect(cachedShopping('first', 2)).toBeUndefined();
    expect(pendingItems('second', 2).size).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([403, 404])('stops retrying stale items after %i', async status => {
    update.mockRejectedValue({ status });
    queueCheck('first', 2, 1, true);
    await flushShopping('first');
    await flushShopping('first', 2);
    expect(update).toHaveBeenCalledTimes(1);
    expect(pendingItems('first', 2).get(1)?.blocked).toBe(true);
    discardBlocked('first', 2);
    expect(pendingItems('first', 2).size).toBe(0);
  });

  it('limits automatic retries and supports manual retry', async () => {
    update.mockRejectedValue({ status: 503 });
    queueCheck('first', 2, 1, true);
    for (let n = 0; n < 5; n++) await flushShopping('first');
    expect(update).toHaveBeenCalledTimes(3);
    update.mockReset();
    await flushShopping('first', 2);
    expect(update).toHaveBeenCalledTimes(1);
    expect(pendingItems('first', 2).size).toBe(0);
  });
});
