import type { Lifecycle } from './types';

export const googleSchedule = 'https://aistudio.google.com/docs/deprecations';
export const kieIndex = 'https://docs.kie.ai/llms.txt';

const modelName = /\bgemini-[a-z0-9]+(?:[.-][a-z0-9]+)*\b/i;

function clean(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim();
}

function isoDate(value: string) {
  if (!/^(?:[A-Z][a-z]+ \d{1,2}, \d{4}|\d{4}-\d\d-\d\d)$/.test(value)) return;
  const time = Date.parse(value + ' UTC');
  if (Number.isFinite(time)) return new Date(time).toISOString().slice(0, 10);
}

// Google's English Markdown page embeds HTML tables. Dates in the schedule
// are earliest possible shutdown dates. A passed date alone is not retirement.
export function googleLifecycle(document: string): Record<string, Lifecycle> {
  const result: Record<string, Lifecycle> = {};
  let retired = false;
  for (const match of Array.from(document.matchAll(/^#{2,3} [^\n]+|<h[23]\b[^>]*>[\s\S]*?<\/h[23]>|<table\b[^>]*>[\s\S]*?<\/table>/gim))) {
    const section = match[0];
    if (!/^<table/i.test(section)) {
      retired = /deprecated models/i.test(clean(section));
      continue;
    }
    const rows = Array.from(section.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), row =>
      Array.from(row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi), cell => clean(cell[1])));
    const header = rows.shift() ?? [];
    const shutdown = header.findIndex(label => /shutdown date/i.test(label));
    const target = header.findIndex(label => /replacement/i.test(label));
    if (shutdown < 0 || !/^model/i.test(header[0])) continue;
    for (const cells of rows) {
      const name = cells[0]?.match(modelName)?.[0];
      if (!name || !cells[shutdown]) continue;
      const notes = cells[target] ?? '';
      const replacement = notes.match(modelName)?.[0];
      const date = isoDate(cells[shutdown]);
      const redirected = /automatically routes?|route to|rerouted to/i.test(notes);
      const status = redirected ? 'redirected' : retired ? 'retired' : date ? 'scheduled'
        : /no shutdown date announced/i.test(cells[shutdown]) ? 'active' : undefined;
      if (status) result['gemini:' + name] = {
        status, date, source: googleSchedule,
        replacement: replacement && replacement !== name ? 'gemini:' + replacement : undefined
      };
    }
  }
  return result;
}

// Only construct links to the known documentation host. The public index
// contains localized duplicates, OpenAI chat proxies and unrelated products.
export function kieSpecs(index: string): string[] {
  const paths = index.matchAll(/https:\/\/docs\.kie\.ai\/market\/(chat\/gpt-[\w-]+|gemini\/gemini-[\w-]+|google\/(?:pro-image-to-image|nano-?banana[\w-]*)|gpt\/gpt-image-[\w-]+text-to-image)\.md\)/g);
  const links = new Set<string>();
  for (const [, path] of Array.from(paths)) {
    if (/openai|upscale|segment|layer|edit/.test(path)) continue;
    links.add('https://docs.kie.ai/market/' + path + '.md');
  }
  return Array.from(links).sort((a, b) => Number(!/\/chat\/|\/gemini\//.test(a)) - Number(!/\/chat\/|\/gemini\//.test(b)));
}

export function kieLifecycle(source: string, spec: string): [string, Lifecycle] | undefined {
  const slug = source.split('/').at(-1)?.replace(/\.md$/, '');
  let name: string | undefined;
  if (spec.includes('/codex/v1/responses:') && slug?.startsWith('gpt-')) name = slug;
  else if (spec.includes('/api/v1/jobs/createTask:')) {
    name = spec.match(/\bdefault:\s*['"]?((?:nano-banana|gpt-image)[a-z0-9.-]*(?:\/(?:economy|sunburst|flare)-text-to-image)?)['"]?(?=\s|$)/i)?.[1];
  } else name = spec.match(/\/gemini\/v1\/models\/(gemini-[\w-]+):streamGenerateContent:/)?.[1];
  if (!name) return;

  // Some retired operations still have deprecated:false in KIE OpenAPI.
  const intro = clean(spec.split('operationId:', 1)[0].slice(0, 2500));
  const retired = /no longer available|has been retired|requests to this endpoint will fail/i.test(intro);
  const redirected = /auto-redirected|now served by/i.test(intro);
  const deprecated = /deprecated: true|has been deprecated/i.test(intro);
  const status = retired ? 'retired' : redirected ? 'redirected' : deprecated ? 'deprecated' : 'active';
  const replacement = status === 'active' ? undefined :
    intro.match(/https:\/\/docs\.kie\.ai\/market\/(?:chat|gemini)\/((?:gemini|gpt)-[a-z0-9-]+)/)?.[1];
  return ['kie:' + name, { status, source, replacement: replacement && 'kie:' + replacement }];
}
