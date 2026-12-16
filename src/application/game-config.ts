import rawGameConfig from '../../config/game.config.json' with { type: 'json' };

export interface GameConfigStorage {
  readonly prefix: string;
  readonly saveDbName: string;
  readonly packDbName: string;
  readonly shellCachePrefix: string;
}

export interface GameConfigAndroid {
  readonly applicationId: string;
  readonly appName: string;
  readonly contentHost: string;
  readonly rootProjectName: string;
}

export interface GameConfig {
  readonly schema: number;
  readonly appId: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly lang: string;
  readonly themeColor: string;
  readonly backgroundColor: string;
  readonly storage: GameConfigStorage;
  readonly android: GameConfigAndroid;
}

export const GAME_CONFIG: GameConfig = rawGameConfig;

const STORAGE_PREFIX = GAME_CONFIG.storage.prefix;

export const SAVE_DB_NAME = GAME_CONFIG.storage.saveDbName;
export const DEFAULT_SAVE_PREFIX = `${STORAGE_PREFIX}.story.v1`;
export const CROSS_TAB_CHANNEL_PREFIX = `${SAVE_DB_NAME}-sync:`;
export const PACK_DB_NAME = GAME_CONFIG.storage.packDbName;
export const SHELL_CACHE_PREFIX = GAME_CONFIG.storage.shellCachePrefix;
export const SHELL_CACHE_NAME = `${SHELL_CACHE_PREFIX}v1`;
export const KEY_BINDINGS_STORAGE_KEY = `${STORAGE_PREFIX}.keys.v1`;
export const DISPLAY_SETTINGS_STORAGE_KEY = `${STORAGE_PREFIX}.display.v1`;
export const CONTROL_SETTINGS_STORAGE_KEY = `${STORAGE_PREFIX}.control.style.v1`;
export const CONTROL_LAYOUT_STORAGE_KEY = `${STORAGE_PREFIX}-control-layout`;
export const AUDIO_SETTINGS_STORAGE_KEY = `${STORAGE_PREFIX}.audio.v1`;
export const CLOUD_SESSION_STORAGE_KEY = `${STORAGE_PREFIX}.cloud.v1.session`;
export const ANDROID_CONTENT_HOST = GAME_CONFIG.android.contentHost;
export const CACHE_HEADER_NAME = 'X-Game-Cache';
