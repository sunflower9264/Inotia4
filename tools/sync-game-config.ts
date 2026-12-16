import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface GameConfigFile {
  schema: number;
  appId: string;
  title: string;
  shortTitle: string;
  lang: string;
  themeColor: string;
  backgroundColor: string;
  android: {
    applicationId: string;
    appName: string;
    contentHost: string;
    rootProjectName: string;
  };
}

function escapeXmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", "\\'");
}

function writeIfChanged(filePath: string, content: string): boolean {
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : undefined;
  if (existing === content) return false;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

export function syncGameConfig(rootDir: string): { changed: string[] } {
  const configPath = path.join(rootDir, 'config', 'game.config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as GameConfigFile;
  const changed: string[] = [];

  const manifestPath = path.join(rootDir, 'public', 'manifest.webmanifest');
  const existingManifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    : {};
  const nextManifest = {
    id: './',
    ...existingManifest,
    name: config.title,
    short_name: config.shortTitle,
    lang: config.lang,
    start_url: existingManifest.start_url ?? './',
    scope: existingManifest.scope ?? './',
    display: existingManifest.display ?? 'standalone',
    orientation: existingManifest.orientation ?? 'landscape',
    background_color: config.backgroundColor,
    theme_color: config.themeColor,
    icons: existingManifest.icons ?? [
      { src: 'assets/ui/app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'assets/ui/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'assets/ui/app-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  };
  if (writeIfChanged(manifestPath, JSON.stringify(nextManifest) + '\n')) {
    changed.push('public/manifest.webmanifest');
  }

  const stringsPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (fs.existsSync(stringsPath)) {
    const stringsXml = fs.readFileSync(stringsPath, 'utf8');
    const appNameTag = `<string name="app_name">${escapeXmlText(config.android.appName)}</string>`;
    const pattern = /<string\s+name="app_name">[\s\S]*?<\/string>/;
    if (!pattern.test(stringsXml)) {
      throw new Error(`strings.xml 缺少 app_name 条目：${stringsPath}`);
    }
    const nextStringsXml = stringsXml.replace(pattern, appNameTag);
    if (writeIfChanged(stringsPath, nextStringsXml)) {
      changed.push('android/app/src/main/res/values/strings.xml');
    }
  }

  return { changed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { changed } = syncGameConfig(root);
  if (changed.length > 0) {
    console.log(`sync-game-config: updated ${changed.join(', ')}`);
  } else {
    console.log('sync-game-config: already up to date');
  }
}
