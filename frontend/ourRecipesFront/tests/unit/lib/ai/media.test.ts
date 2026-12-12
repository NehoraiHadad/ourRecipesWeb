/**
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { storeGeneratedImage } from '@/lib/ai/media';
import { put } from '@vercel/blob';

vi.mock('@vercel/blob', () => ({ put: vi.fn() }));

const fetchMock = vi.mocked(global.fetch);
const putMock = vi.mocked(put);

beforeEach(() => {
  vi.clearAllMocks();
});

function bufferResponse(bytes: number, ok = true, status = 200): Response {
  const buffer = new Uint8Array(bytes);
  if (bytes >= 3) buffer.set([0xff, 0xd8, 0xff]);
  return new Response(buffer, { status: ok ? 200 : status });
}

describe('storeGeneratedImage', () => {
  it.each([
    ['png', '89504e470d0a1a0a'],
    ['webp', '524946460000000057454250']
  ])('preserves %s format regardless of misleading URL extension', async (format, hex) => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array(Buffer.from(hex, 'hex'))));
    putMock.mockResolvedValue({ url: 'https://blob.vercel-storage.com/file' } as any);
    await storeGeneratedImage('https://kie.ai/result.jpg', 'recipe');
    expect(putMock).toHaveBeenCalledWith('recipes/recipe.' + format, expect.any(Buffer),
      expect.objectContaining({ contentType: 'image/' + format }));
  });

  it('rejects provider error pages returned with HTTP 200 before publishing them', async () => {
    fetchMock.mockResolvedValue(new Response('<html>upstream unavailable</html>'));
    await expect(storeGeneratedImage('https://kie.ai/result.jpg', 'recipe')).rejects.toThrow(/format/);
    expect(putMock).not.toHaveBeenCalled();
  });

  it('cancels oversized downloads before buffering the body', async () => {
    const cancel = vi.fn();
    fetchMock.mockResolvedValue(new Response(new ReadableStream({ cancel }), {
      headers: { 'content-length': String(17 * 1024 * 1024) }
    }));
    await expect(storeGeneratedImage('https://kie.ai/result.jpg', 'recipe')).rejects.toThrow(/exceeds/);
    expect(cancel).toHaveBeenCalled();
    expect(putMock).not.toHaveBeenCalled();
  });

  it('fetches the KIE result URL and uploads it to Blob, returning the public URL', async () => {
    fetchMock.mockResolvedValue(bufferResponse(1024));
    putMock.mockResolvedValue({ url: 'https://blob.vercel-storage.com/recipes/r1-abc.jpg' } as any);

    const url = await storeGeneratedImage('https://kie.ai/result.jpg', 'r1');

    expect(url).toBe('https://blob.vercel-storage.com/recipes/r1-abc.jpg');
    expect(putMock).toHaveBeenCalledWith(
      'recipes/r1.jpg',
      expect.any(Buffer),
      expect.objectContaining({ access: 'public', addRandomSuffix: true, contentType: 'image/jpeg' })
    );
  });

  it('throws when the source fetch fails', async () => {
    fetchMock.mockResolvedValue(bufferResponse(0, false, 404));

    await expect(storeGeneratedImage('https://kie.ai/gone.jpg', 'r1')).rejects.toThrow(/404/);
    expect(putMock).not.toHaveBeenCalled();
  });

  it('throws when the fetched image is empty', async () => {
    fetchMock.mockResolvedValue(bufferResponse(0));

    await expect(storeGeneratedImage('https://kie.ai/empty.jpg', 'r1')).rejects.toThrow(/empty/);
    expect(putMock).not.toHaveBeenCalled();
  });

  it('throws when the fetched image exceeds the size limit', async () => {
    fetchMock.mockResolvedValue(bufferResponse(17 * 1024 * 1024));

    await expect(storeGeneratedImage('https://kie.ai/huge.jpg', 'r1')).rejects.toThrow(/exceeds/);
    expect(putMock).not.toHaveBeenCalled();
  });

  it('propagates the Blob upload error', async () => {
    fetchMock.mockResolvedValue(bufferResponse(1024));
    putMock.mockRejectedValue(new Error('BLOB_READ_WRITE_TOKEN missing'));

    await expect(storeGeneratedImage('https://kie.ai/result.jpg', 'r1')).rejects.toThrow(
      'BLOB_READ_WRITE_TOKEN missing'
    );
  });
});
