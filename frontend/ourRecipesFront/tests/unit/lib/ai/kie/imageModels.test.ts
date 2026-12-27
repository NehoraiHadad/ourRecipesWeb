// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { kieImageInput } from '@/lib/ai/kie/models';

describe('KIE image model request formats', () => {
  it.each(['nano-banana-pro', 'nano-banana-2'])('sends portrait dimensions and references to %s', model => {
    expect(kieImageInput(model, 'עוגה', { resolution: '2k', aspectRatio: '2:3' })).toEqual({
      prompt: 'עוגה', resolution: '2K', aspect_ratio: '2:3', image_input: []
    });
  });

  it('omits reference inputs on text-to-image calls', () => {
    expect(kieImageInput('gpt-image-2-text-to-image', 'עוגה', { resolution: '1K', aspectRatio: '3:2' })).toEqual({
      prompt: 'עוגה', resolution: '1K', aspect_ratio: '3:2'
    });
  });
});
