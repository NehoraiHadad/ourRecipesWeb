import { config } from 'dotenv';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
// Production deploys apply additive changes before compiling the application.
// Local builds and preview deploys must not mutate a shared production database.
if (process.argv.includes('--on-deploy') && process.env.VERCEL_ENV !== 'production') {
  console.log('Skipping deployment schema setup outside Vercel production.');
  process.exit(0);
}
config({ path: '.env.local', quiet: true });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query(await readFile('prisma/sql/timer-push.sql', 'utf8'));
  console.log('Applied the Timer Push schema.');
  if (!process.argv.includes('--timer-push-only')) {
    await client.query(await readFile('prisma/sql/menu-save.sql', 'utf8'));
    console.log('Applied the menu save schema.');
    await client.query(await readFile('prisma/sql/shopping-access.sql', 'utf8'));
    await client.query(await readFile('prisma/sql/telegram-recipe-photos.sql', 'utf8'));
    console.log('Applied the Telegram recipe photo schema.');
    await client.query(await readFile('prisma/sql/ai-control.sql', 'utf8'));
    console.log('Applied the AI settings and usage schema.');
  }
} finally { await client.end(); }
