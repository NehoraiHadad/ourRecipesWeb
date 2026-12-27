import { GEMINI_TEXT_FALLBACK_MODEL, getModelFor, type AiModelAssignment } from '../models';
import { getKieImageModel, getKieInfographicModel } from '../kie/models';
import { capabilities, taskCapability } from './families';
import { type Verified, type Lifecycle, tasks, type Model, type Task, type TaskInfo, type Choice, type ModelPlan } from './types';

const luna = 'kie:gpt-5-6-luna';
const proxy = 'kie:gemini-3-8-flash';
const direct = ['gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash-lite'];
const text = [luna, proxy, ...direct];
const photos = ['kie:gpt-image-2-text-to-image', 'kie:nano-banana-2', 'kie:nano-banana-pro'];
const infographicBackup = 'gemini:gemini-3-pro-image';

const labels: Record<string, string> = {
  [luna]: 'GPT-5.6 Luna', [proxy]: 'Gemini 3.8 Flash', [direct[0]]: 'Gemini 3.8 Flash',
  [direct[1]]: 'Gemini 3.5 Flash Lite', [photos[0]]: 'GPT Image 2',
  [photos[1]]: 'Nano Banana 2', [photos[2]]: 'Nano Banana Pro',
  [infographicBackup]: 'Gemini 3 Pro Image'
};

const options: Record<Task, [string, string[], string[]]> = {
  suggest: ['יצירת מתכון', text, text],
  refine: ['שיפור מתכון', text, text],
  reformat: ['סידור מתכון', text, text],
  optimize_steps: ['ייעול שלבי הכנה', text, text],
  menu_agent: ['תכנון תפריט', [proxy, ...direct], [proxy, ...direct]],
  transcribe: ['תמלול מצילום', direct, []],
  image: ['תמונה למתכון', photos, []],
  infographic: ['אינפוגרפיקה', photos, [infographicBackup]]
};

export function modelId({ provider, model }: AiModelAssignment) {
  return provider + ':' + model;
}

export function assignment(id: string): AiModelAssignment {
  const provider = id.startsWith('kie:') ? 'kie' : 'gemini';
  return { provider, model: id.slice(provider.length + 1) };
}

export function availableProviders() {
  const gemini = !!(process.env.GOOGLE_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());
  return {
    kie: !!process.env.KIE_API_KEY?.trim(), gemini,
    googleImage: gemini || !!process.env.GOOGLE_API_KEY_NANO_BANANA?.trim()
  };
}

export function available(id: string) {
  const keys = availableProviders();
  return id.startsWith('kie:') ? keys.kie :
    capabilities(id).includes('infographic') ? keys.googleImage : keys.gemini;
}

export function defaults(task: Task): Choice {
  if (task === 'image') return { primary: 'kie:' + getKieImageModel(), fallback: null };
  if (task === 'infographic') return {
    primary: 'kie:' + getKieInfographicModel(), fallback: available(infographicBackup) ? infographicBackup : null
  };
  if (task === 'transcribe') return {
    primary: 'gemini:' + (process.env.AI_MODEL_TRANSCRIBE?.trim() || GEMINI_TEXT_FALLBACK_MODEL), fallback: null
  };
  const primary = modelId(getModelFor(task));
  const backup = 'gemini:' + GEMINI_TEXT_FALLBACK_MODEL;
  return { primary, fallback: primary.startsWith('kie:') && available(backup) ? backup : null };
}

export function toPlan(choice: Choice): ModelPlan {
  return {
    primary: assignment(choice.primary),
    ...(choice.fallback && available(choice.fallback) ? { fallback: assignment(choice.fallback) } : {})
  };
}

export function catalog(custom: Verified[] = [], lifecycle: Record<string, Lifecycle> = {}) {
  const ids = new Set(Object.keys(labels));
  const entries: TaskInfo[] = tasks.map(id => {
    const [label, primary, fallback] = options[id];
    const primaryOptions = new Set(primary);
    const fallbackOptions = new Set(fallback);
    for (const row of custom) {
      if (row.capability !== taskCapability[id] || !capabilities(row.id).includes(row.capability)) continue;
      if (id === 'infographic') {
        // Image tasks run via KIE jobs. Only the infographic backup uses Google directly.
        (row.id.startsWith('kie:') ? primaryOptions : fallbackOptions).add(row.id);
      } else {
        primaryOptions.add(row.id);
        if (fallback.length) fallbackOptions.add(row.id);
      }
      ids.add(row.id);
    }
    const choice = defaults(id);
    ids.add(choice.primary);
    if (choice.fallback) ids.add(choice.fallback);
    return { id, label, defaults: choice, primaryOptions: Array.from(primaryOptions), fallbackOptions: Array.from(fallbackOptions) };
  });
  const models: Model[] = Array.from(ids, id => ({
    id, label: labels[id] ?? assignment(id).model, provider: assignment(id).provider,
    available: available(id) && lifecycle[id]?.status !== 'retired', builtin: id in labels,
    capabilities: Array.from(new Set(entries.filter(entry =>
      entry.primaryOptions.includes(id) || entry.fallbackOptions.includes(id)
    ).map(entry => taskCapability[entry.id])))
  }));
  return { tasks: entries, models, availableProviders: availableProviders() };
}
