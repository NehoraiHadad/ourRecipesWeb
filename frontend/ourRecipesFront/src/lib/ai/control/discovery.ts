import { capabilities } from './families';
import { googleLifecycle, googleSchedule, kieIndex, kieLifecycle, kieSpecs } from './lifecycle';
import type { Discovery } from './types';

const googleList = 'https://generativelanguage.googleapis.com/v1beta/models';
const kieList = 'https://api.kie.ai/openai/v1/models';

// Never follow redirects with provider credentials. Documentation requests
// use no headers, no cookies and only the fixed official origins.
async function read(url: string, signal: AbortSignal, headers?: Record<string, string>) {
  const response = await fetch(url, {
    headers, signal, cache: 'no-store', redirect: 'error', credentials: 'omit'
  });
  if (!response.ok) throw new Error('Model discovery request failed');
  return response;
}

async function googleModels(key: string, signal: AbortSignal, ids: Set<string>, imageOnly: boolean) {
  const url = new URL(googleList);
  url.searchParams.set('pageSize', '1000');
  for (let page = 0; page < 5; page++) {
    const response = await read(url.href, signal, { 'x-goog-api-key': key });
    const body = await response.json();
    if (!Array.isArray(body?.models)) throw new Error('Invalid Google model list');
    for (const entry of body.models) {
      if (typeof entry?.name !== 'string' || !entry.name.startsWith('models/gemini-') ||
          !Array.isArray(entry.supportedGenerationMethods) ||
          !entry.supportedGenerationMethods.includes('generateContent')) continue;
      const id = 'gemini:' + entry.name.slice('models/'.length);
      if (!imageOnly || capabilities(id).includes('infographic')) ids.add(id);
    }
    if (!body.nextPageToken) return;
    if (typeof body.nextPageToken !== 'string' || url.searchParams.get('pageToken') === body.nextPageToken) break;
    url.searchParams.set('pageToken', body.nextPageToken);
  }
  throw new Error('Incomplete Google model list');
}

// KIE documents this authenticated listing for the Responses API. Gemini
// native and Jobs use different endpoints, discovered via OpenAPI below.
async function kieModels(key: string, signal: AbortSignal, ids: Set<string>) {
  const response = await read(kieList, signal, { Authorization: 'Bearer ' + key });
  const body = await response.json();
  if (!Array.isArray(body?.data)) throw new Error('Invalid KIE model list');
  for (const entry of body.data) {
    if (typeof entry?.id !== 'string' || !/^gpt-\d/.test(entry.id)) continue;
    const name = entry.id.replace(/\./g, '-');
    // KIE exposes 5.2 on chat/completions only.
    if (name !== 'gpt-5-2') ids.add('kie:' + name);
  }
}

// directory.ts owns the snapshot TTL and concurrent refresh deduplication.
export async function discoverModels(): Promise<Discovery> {
  const google = process.env.GOOGLE_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
  const image = process.env.GOOGLE_API_KEY_NANO_BANANA?.trim() || '';
  const kie = process.env.KIE_API_KEY?.trim() || '';
  let partial = false;
  const ids = new Set<string>();
  const lifecycle: Discovery['lifecycle'] = {};
  const warnings: string[] = [];
  const signal = AbortSignal.timeout(8500);

  async function check(work: Promise<void>, warning: string) {
    try { await work; } catch { partial = true; warnings.push(warning); }
  }
  async function googleDocs() {
    const html = await (await read(googleSchedule + '.md', signal)).text();
    const entries = googleLifecycle(html);
    if (!Object.keys(entries).length) throw new Error('Missing Google shutdown table');
    Object.assign(lifecycle, entries);
  }
  async function kieDocs() {
    const links = kieSpecs(await (await read(kieIndex, signal)).text());
    if (!links.length) throw new Error('Missing KIE documentation');
    const queue = links.slice(0, 36);
    let incomplete = queue.length !== links.length;
    async function worker() {
      while (queue.length && !signal.aborted) {
        const source = queue.shift()!;
        try {
          const spec = await (await read(source, signal)).text();
          const entry = kieLifecycle(source, spec);
          if (entry) {
            lifecycle[entry[0]] = entry[1];
            ids.add(entry[0]);
          } else if (!spec.includes('openapi:')) incomplete = true;
        } catch { incomplete = true; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
    if (queue.length || incomplete) {
      partial = true;
      warnings.push('חלק ממפרטי המודלים של KIE לא נבדקו.');
    }
  }

  if (!google) warnings.push('חסר מפתח Google לרשימת מודלי הטקסט.');
  if (!kie) warnings.push('חסר מפתח KIE. המידע על המודלים מבוסס על התיעוד הציבורי בלבד.');
  await Promise.all([
    google && check(googleModels(google, signal, ids, false), 'רשימת המודלים של Google לא התקבלה במלואה.'),
    image && image !== google && check(googleModels(image, signal, ids, true), 'רשימת מודלי התמונות של Google לא התקבלה במלואה.'),
    kie && check(kieModels(kie, signal, ids), 'רשימת GPT של KIE לא התקבלה. נעשה שימוש בתיעוד הציבורי כשזמין.'),
    check(googleDocs(), 'לא ניתן לאמת את מועדי הפסקת התמיכה של Google.'),
    check(kieDocs(), 'לא ניתן לאמת את המודלים ואת מצב התמיכה בתיעוד KIE.')
  ]);
  const candidates = Array.from(ids).filter(id => {
    const status = lifecycle[id]?.status;
    return capabilities(id).length && (!status || status === 'active' || status === 'scheduled');
  }).sort();
  if (candidates.some(id => !lifecycle[id])) warnings.push('לחלק מהמודלים אין מידע מאומת על מועד הפסקת התמיכה.');
  return { ids: candidates, lifecycle, warnings, partial, checkedAt: new Date().toISOString() };
}
