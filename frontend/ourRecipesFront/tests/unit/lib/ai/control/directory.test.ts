// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { directory } from '@/lib/ai/control/directory';
import { capabilities } from '@/lib/ai/control/families';
import { kieImageInput } from '@/lib/ai/kie/models';
import { catalog } from '@/lib/ai/control/catalog';
const mocks = vi.hoisted(() => ({ getSnapshot: vi.fn(), putSnapshot: vi.fn(), discoverModels: vi.fn() }));
vi.mock('@/lib/ai/control/store', () => mocks);
vi.mock('@/lib/ai/control/discovery', () => mocks);

const id = 'gemini:gemini-3.1-flash-lite';
const old = {
  checkedAt: '2020-01-01', ids: [id], warnings: [],
  lifecycle: { [id]: { status: 'scheduled', date: '2027-05-07', source: 'https://aistudio.google.com' } }
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSnapshot.mockResolvedValue(old);
});

describe('model updates', () => {
  it('coalesces concurrent lookups and preserves warnings during a partial outage', async () => {
    mocks.discoverModels.mockResolvedValue({ ids: [], lifecycle: {}, warnings: [], partial: true, checkedAt: new Date().toISOString() });
    const [first, second] = await Promise.all([directory(), directory()]);
    expect(first.lifecycle[id].date).toBe('2027-05-07');
    expect(first.ids).toContain(id);
    expect(first).toEqual(second);
    expect(mocks.discoverModels).toHaveBeenCalledTimes(1);
    expect(mocks.putSnapshot).toHaveBeenCalledTimes(1);
  });

  it('serves the latest stored data when a refresh fails', async () => {
    mocks.discoverModels.mockRejectedValue(new Error('credentials'));
    const result = await directory();
    expect(result.checkedAt).toBe(old.checkedAt);
    expect(result.warnings[0]).not.toContain('credentials');
    expect(mocks.putSnapshot).not.toHaveBeenCalled();
  });

  it('uses the shared database cache on subsequent reads', async () => {
    mocks.getSnapshot.mockResolvedValue({ ...old, checkedAt: new Date().toISOString() });
    await directory();
    expect(mocks.discoverModels).not.toHaveBeenCalled();
  });

  it('permits tiered image job names only for appropriate sizes and never as URL paths', () => {
    const model = 'gpt-image-2-6/economy-text-to-image';
    expect(capabilities('kie:' + model)).toEqual(['image']);
    expect(kieImageInput(model, 'food', { resolution: '1K', aspectRatio: '3:2' })).toEqual({ prompt: 'food', aspect_ratio: '3:2' });
    expect(capabilities('kie:gpt-image-2-6/flare-text-to-image')).toContain('infographic');
    expect(capabilities('kie:gpt-image-2-6/../flare-text-to-image')).toEqual([]);
  });

  it('keeps Google image backups separate from KIE primaries', () => {
    const list = catalog([
      { id: 'gemini:gemini-new-image', capability: 'infographic', verifiedAt: 'today' },
      { id: 'kie:nano-banana-9', capability: 'infographic', verifiedAt: 'today' }
    ]);
    const task = list.tasks.find(item => item.id === 'infographic')!;
    expect(task.primaryOptions).toContain('kie:nano-banana-9');
    expect(task.primaryOptions).not.toContain('gemini:gemini-new-image');
    expect(task.fallbackOptions).toContain('gemini:gemini-new-image');
    expect(task.fallbackOptions).not.toContain('kie:nano-banana-9');
  });
});
