import type { Capability, Task } from './types';

export const capabilityLabels: Record<Capability, string> = {
  recipe: 'יצירה, סידור ושיפור מתכונים',
  steps: 'ייעול שלבי הכנה',
  menu: 'תכנון תפריט',
  transcribe: 'תמלול מצילום',
  image: 'יצירת תמונה',
  infographic: 'אינפוגרפיקה'
};

export const taskCapability: Record<Task, Capability> = {
  suggest: 'recipe', refine: 'recipe', reformat: 'recipe', optimize_steps: 'steps',
  menu_agent: 'menu', transcribe: 'transcribe', image: 'image', infographic: 'infographic'
};

// This is a list of candidate adapters, not proof of model support. Model
// names can appear in a REST path and must be a single safe component.
export function capabilities(id: string): Capability[] {
  if (id.length > 150) return [];
  // KIE Jobs passes the tiered model name as a JSON value, never as a URL.
  if (/^kie:gpt-image-\d+(?:-\d+)*\/(?:flare|sunburst|economy)-text-to-image$/.test(id)) {
    return id.includes('/economy-') ? ['image'] : ['image', 'infographic'];
  }
  if (!/^(kie|gemini):[a-z0-9]+(?:[._-][a-z0-9]+)+$/.test(id)) return [];
  const [provider, name] = id.split(':');
  if (name.startsWith('gemini-')) {
    if (/(?:^|-)(?:tts|embedding|live|audio|transcribe|omni|decision|robotics|computer-use|deep-research)(?:-|$)/.test(name)) return [];
    if (name.includes('-image') || name.includes('nano-banana')) return provider === 'gemini' ? ['infographic'] : [];
    return provider === 'gemini' ? ['recipe', 'steps', 'menu', 'transcribe'] : ['recipe', 'steps', 'menu'];
  }
  if (provider !== 'kie') return [];
  if (name.startsWith('nano-banana-') || /^gpt-image-.*-text-to-image$/.test(name)) return ['image', 'infographic'];
  if (name.startsWith('gpt-') && !name.startsWith('gpt-image-')) return ['recipe', 'steps'];
  return [];
}
