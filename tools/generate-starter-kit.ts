import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateUiAssets } from './starter-kit/assets-ui.ts';
import { generateWorldAssets } from './starter-kit/assets-world.ts';
import { generateUiAndEconomyContent } from './starter-kit/content-ui-and-economy.ts';
import { generateWorldAndBattleContent } from './starter-kit/content-world-and-battle.ts';

export async function generateStarterKit(rootDir: string): Promise<void> {
  await generateUiAssets(rootDir);
  await generateWorldAssets(rootDir);
  generateUiAndEconomyContent(rootDir);
  generateWorldAndBattleContent(rootDir);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  await generateStarterKit(root);
  console.log('[starter-kit] generated zero-copyright starter assets and content catalogs.');
}
