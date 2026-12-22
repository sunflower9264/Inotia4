import type Phaser from 'phaser';
import type { AssetLease } from '../application/assets.ts';
import type { StoryContext } from '../application/ports.ts';
import type { SaveWorldResult, StoryWorldViewSnapshot } from '../application/world-snapshot.ts';
import type { ActorDefinition, ClipName, EntityPlacement, ExitFacing, Facing, TravelDestination, WorldMap } from '../domain/content.ts';
import { freezeSnapshot, storyDevMode } from '../domain/dev-mode.ts';
import { resolveMapActors } from '../domain/map-placement.ts';
import { storyConditionReferences } from '../domain/story-condition.ts';
import { isWorldEntityVisible } from '../domain/world-entity-visibility.ts';
import { actorWorldPlacement, type SceneActorState, type SceneSnapshot } from '../domain/scene-snapshot.ts';
import type { SpringCatalog } from '../domain/springs.ts';
import type { StoryStageSnapshot } from '../domain/story-performance.ts';
import type { BasicAttackRepeat } from '../domain/basic-attack-repeat.ts';
import { characterAnimationState, type CharacterVisual } from '../rendering/characters.ts';
import { characterAssets, characterSceneClips } from '../rendering/combat-asset-descriptors.ts';
import type { MovementWorld } from '../rendering/movement-world.ts';
import type { PendingAsset } from '../rendering/scene-assets.ts';
import type { PickupMessages } from '../rendering/pickup-messages.ts';
import type { MinimapInteraction, MinimapTask } from '../ui/hud/story-minimap.ts';
import type { WorldHud } from '../ui/world-hud.ts';
import type { CheckpointCaptureReason } from './world-checkpoint.ts';
import type { WorldCombat, WorldCombatState } from './world-combat.ts';
import { hasQuestIcon, type WorldCharacter, type WorldInteractionCoordinator } from './world-interactions.ts';
import type { WorldLootCoordinator } from './world-loot.ts';
import type { WorldOutfits } from './world-outfits.ts';
import type { WorldTriggerCoordinator } from './world-triggers.ts';

export function filterVisibleWorldEntities(
  session: StoryContext['session'],
  actors: StoryContext['world']['actors'],
  mapId: string,
  entities: readonly EntityPlacement[],
  isFadingOut: (entityId: string) => boolean = () => false,
): EntityPlacement[] {
  return entities.filter(entity => {
    const appearanceId = session.storyWorld.actorAppearance(entity.actor);
    const actor = actors[appearanceId];
    return isWorldEntityVisible(session, { mapId, entity, actor, isFadingOut: isFadingOut(entity.id) });
  });
}

export interface WorldRestartOptions {
  map: string;
  x: number;
  y: number;
  facing?: ExitFacing;
  checkpoint?: WorldCombatState;
  generatedEntities?: EntityPlacement[];
  silentEntry?: boolean;
  preparedScene?: SceneSnapshot;
  triggerContacts?: StoryWorldViewSnapshot['triggerContacts'];
}

export interface WorldStoryProjectionHost {
  readonly app: StoryContext;
  readonly map?: WorldMap;
  readonly player?: WorldCharacter;
  readonly movement?: MovementWorld;
  readonly combat?: WorldCombat;
  readonly worldHud?: WorldHud;
  readonly springCatalog?: SpringCatalog;
  readonly pickupMessages?: PickupMessages;
  readonly autoAttack: BasicAttackRepeat;
  readonly outfits: WorldOutfits;
  readonly triggers: WorldTriggerCoordinator;
  readonly loot: WorldLootCoordinator<CharacterVisual>;
  readonly interactions: WorldInteractionCoordinator;
  readonly storyEntityAssets: AssetLease[];
  readonly projectedActorIds: Set<string>;
  readonly chestFades: Map<string, Phaser.Tweens.Tween>;
  readonly loadingWorld: boolean;
  readonly destroyed: boolean;
  readonly worldObjectsReady: boolean;
  facing: Facing;
  characters: WorldCharacter[];
  entities: EntityPlacement[];
  baseEntities: EntityPlacement[];
  charactersRevision: number;
  interactionRevision: number;
  lastProjectedLocation?: string;
  checkpointPending: boolean;
  pendingCheckpointReason: CheckpointCaptureReason;
  stageWorldCovered(): boolean;
  worldReady(): boolean;
  recoverWorld(signal?: AbortSignal): Promise<void>;
  restartStoryWorld(
    location: TravelDestination,
    signal: AbortSignal,
    options: Pick<WorldRestartOptions, 'checkpoint' | 'generatedEntities' | 'silentEntry' | 'preparedScene' | 'triggerContacts'>,
  ): Promise<void>;
  loadAssets(needed: PendingAsset[]): Promise<AssetLease>;
  createActor(entity: EntityPlacement): WorldCharacter;
  setClip(character: WorldCharacter, name: ClipName): void;
  drainSpring(character: WorldCharacter): void;
  syncQuestMarker(character: WorldCharacter): void;
  createQuestMarker(character: WorldCharacter): void;
  removeQuestMarker(character: WorldCharacter): void;
  noticeQuestChanges(): void;
  refreshLoadout(): void;
  refreshState(): void;
  rebuildInteractionIndex(): void;
  rebuildTriggerIndex(): void;
  syncHud(): void;
  syncControlledCharacter(resetExitTrigger?: boolean): void;
  discardWorldWork(): void;
  projectEquipment(signal: AbortSignal): Promise<void>;
  resetPeriodicCheckpointBaseline(): void;
  captureStoryScene(includeActorAppearance?: boolean): SceneSnapshot;
  captureStoryWorld(includeActorAppearance?: boolean): StoryWorldViewSnapshot;
  restoreScenePositions(snapshot: SceneSnapshot): void;
  restoreTriggerContacts(contacts: StoryWorldViewSnapshot['triggerContacts']): void;
  projectStoryWorld(
    stage: StoryStageSnapshot | undefined,
    signal: AbortSignal,
    restoredLocation?: TravelDestination,
    options?: { restoring?: boolean },
  ): Promise<void>;
}

/** Coordinates formal world projection, snapshot capture/restoration, and player unstuck rescue. */
export class WorldStoryProjectionSync {
  private readonly host: WorldStoryProjectionHost;
  private refreshStateSignatureValue?: string;
  private refreshLoadoutSignatureValue?: string;
  private managedEntities = false;
  private assetLoadGeneration = 0;
  private readonly pendingAssetActorIds = new Set<string>();
  private readonly pendingActorAssetLoads = new Map<string, Promise<void>>();
  private mapConditionDepsCache?: {
    mapId: string;
    campaign: StoryContext['campaign'] | undefined;
    baseEntities: readonly EntityPlacement[];
    charactersRevision: number;
    tracksBag: boolean;
    tracksMoney: boolean;
  };

  constructor(host: WorldStoryProjectionHost) {
    this.host = host;
  }

  markManagedEntities(): void {
    this.managedEntities = true;
  }

  resetSignature(): void {
    this.refreshStateSignatureValue = undefined;
    this.refreshLoadoutSignatureValue = undefined;
    this.managedEntities = false;
    this.assetLoadGeneration++;
    this.pendingAssetActorIds.clear();
    this.pendingActorAssetLoads.clear();
    this.mapConditionDepsCache = undefined;
  }

  private hasManagedWorldEntities(): boolean {
    const host = this.host;
    if (!host.map || !host.app.campaign) return false;
    return this.managedEntities || host.baseEntities.length > 0;
  }

  private appearanceIdOf(entity: Pick<EntityPlacement, 'actor'>): string {
    return this.host.app.session.storyWorld.actorAppearance(entity.actor);
  }

  private drainedSpringActorId(mapId: string, entity: Pick<EntityPlacement, 'id' | 'actor' | 'spring'>): string | undefined {
    if (!entity.spring) return undefined;
    const empty = this.host.springCatalog?.empty;
    if (!empty || !this.host.app.session.springs?.isEmpty?.(mapId, entity.id)) return undefined;
    return empty;
  }

  private expectedActorId(mapId: string, entity: EntityPlacement): string {
    return this.drainedSpringActorId(mapId, entity) ?? this.appearanceIdOf(entity);
  }

  private projectedWorldEntities(): EntityPlacement[] {
    const host = this.host;
    const map = host.map!;
    const campaign = host.app.campaign;
    const session = host.app.session;
    const resolved = resolveMapActors({
      base: host.baseEntities,
      map,
      campaign,
      active: entity => session.visible(entity),
    });
    return session.storyWorld.projectEntities(map.id, resolved, campaign.placements ?? []);
  }

  private filterVisibleEntities(mapId: string, entities: readonly EntityPlacement[]): EntityPlacement[] {
    const host = this.host;
    return filterVisibleWorldEntities(
      host.app.session,
      host.app.world?.actors ?? {},
      mapId,
      entities,
      entityId => host.chestFades.has(entityId),
    );
  }

  private needsActorAssets(appearanceId: string, actor: ActorDefinition): boolean {
    return !this.host.projectedActorIds.has(appearanceId)
      && characterAssets(actor, characterSceneClips(actor)).length > 0;
  }

  private scheduleActorAssetLoad(actorIds: ReadonlySet<string>): void {
    const host = this.host;
    const actors = host.app.world?.actors;
    const toLoad = [...actorIds].filter(
      id => Boolean(actors?.[id]) && !host.projectedActorIds.has(id) && !this.pendingAssetActorIds.has(id),
    );
    if (!toLoad.length) return;
    const assets = toLoad.flatMap(id => characterAssets(actors![id], characterSceneClips(actors![id])));
    if (!assets.length) return;
    for (const id of toLoad) this.pendingAssetActorIds.add(id);
    const generation = this.assetLoadGeneration;
    const mapId = host.map?.id;
    let settle!: () => void;
    const pending = new Promise<void>(resolve => { settle = resolve; });
    for (const id of toLoad) this.pendingActorAssetLoads.set(id, pending);
    const clearPending = () => {
      if (this.assetLoadGeneration !== generation) return;
      for (const id of toLoad) {
        this.pendingAssetActorIds.delete(id);
        this.pendingActorAssetLoads.delete(id);
      }
    };
    void host.loadAssets(assets).then(
      lease => {
        clearPending();
        if (host.destroyed || this.assetLoadGeneration !== generation || host.map?.id !== mapId) {
          lease.release();
          settle();
          return;
        }
        const missingIds = toLoad.filter(id => !host.projectedActorIds.has(id));
        if (!missingIds.length) {
          lease.release();
          settle();
          return;
        }
        host.storyEntityAssets.push(lease);
        for (const id of missingIds) host.projectedActorIds.add(id);
        this.refreshStateSignatureValue = undefined;
        settle();
        host.refreshState();
      },
      error => {
        clearPending();
        if (this.assetLoadGeneration === generation) this.refreshStateSignatureValue = undefined;
        console.error(error);
        settle();
      },
    );
  }

  private mapConditionDeps(): { tracksBag: boolean; tracksMoney: boolean } {
    const host = this.host;
    const mapId = host.map?.id ?? '';
    const campaign = host.app.campaign;
    const cached = this.mapConditionDepsCache;
    if (
      cached &&
      cached.mapId === mapId &&
      cached.campaign === campaign &&
      cached.baseEntities === host.baseEntities &&
      cached.charactersRevision === host.charactersRevision
    ) {
      return cached;
    }
    let tracksBag = false;
    let tracksMoney = false;
    const inspect = (condition: EntityPlacement['condition']) => {
      if (!condition || (tracksBag && tracksMoney)) return;
      const refs = storyConditionReferences(condition);
      if (refs.items.size > 0) tracksBag = true;
      if (refs.money) tracksMoney = true;
    };
    for (const character of host.characters) inspect(character.entity.condition);
    for (const entity of host.baseEntities) inspect(entity.condition);
    if (campaign && mapId) {
      for (const placement of campaign.placements ?? []) if (placement.map === mapId) inspect(placement.condition);
      for (const rule of campaign.entityRules ?? []) if (rule.map === mapId) inspect(rule.condition);
      for (const event of campaign.events ?? []) if (event.source === 'near' && (!event.map || event.map === mapId)) inspect(event.condition);
    }
    this.mapConditionDepsCache = {
      mapId,
      campaign,
      baseEntities: host.baseEntities,
      charactersRevision: host.charactersRevision,
      tracksBag,
      tracksMoney,
    };
    return this.mapConditionDepsCache;
  }

  refreshStateSignature(): string {
    const host = this.host;
    const session = host.app.session;
    const deps = this.mapConditionDeps();
    return [
      host.map?.id ?? '',
      host.combat?.controlledId ?? 'player',
      host.charactersRevision,
      host.chestFades?.size ?? 0,
      session.questBook?.version ?? 0,
      session.storyWorld?.revision ?? 0,
      session.chests?.revision ?? 0,
      session.legendaryWeapons?.revision ?? 0,
      deps.tracksBag ? (session.bag?.revision ?? 0) : 0,
      deps.tracksMoney ? (session.money ?? 0) : 0,
      session.party?.activeRevision ?? 0,
      session.runtimeRevision ?? (session.runtimeState?.sequence ?? 0) + (session.runtimeState?.completedEvents?.length ?? 0),
      session.restorationVersion ?? 0,
    ].join('|');
  }

  private refreshLoadoutSignature(): string {
    const host = this.host;
    const session = host.app.session;
    const controlledMember = host.combat?.controlledMember;
    const skills = controlledMember && 'skills' in controlledMember ? controlledMember.skills : session.skills;
    const mana = (controlledMember?.player ?? session.hero?.player ?? session.player)?.mana ?? 0;
    return [
      host.combat?.controlledId ?? 'player',
      skills?.version ?? 0,
      session.bag?.revision ?? 0,
      mana,
      session.recovery?.cooldown?.remainingMs ?? 0,
      session.restorationVersion ?? 0,
    ].join('|');
  }

  private destroyCharacter(character: WorldCharacter): void {
    const host = this.host;
    const fade = host.chestFades.get(character.entity.id);
    if (fade) {
      fade.stop();
      host.chestFades.delete(character.entity.id);
    }
    host.movement?.remove(character);
    host.removeQuestMarker(character);
    character.container.destroy();
    const index = host.characters.indexOf(character);
    if (index >= 0) host.characters.splice(index, 1);
  }

  private syncMaterializedEntities(): boolean {
    if (!this.hasManagedWorldEntities()) return false;
    const host = this.host;
    const map = host.map!;
    const desiredVisible = this.filterVisibleEntities(map.id, this.projectedWorldEntities());
    const desiredById = new Map(desiredVisible.map(entity => [entity.id, entity]));
    const missingActorIds = new Set<string>();
    const existingById = new Map<string, WorldCharacter>();
    const moved: { visual: WorldCharacter; position: { x: number; y: number }; enabled: boolean }[] = [];
    let changed = false;

    for (const character of [...host.characters]) {
      const entity = desiredById.get(character.entity.id);
      if (!entity) {
        this.destroyCharacter(character);
        changed = true;
        continue;
      }
      const expected = this.expectedActorId(map.id, entity);
      if (character.actor.id !== expected) {
        const nextActor = host.app.world?.actors?.[expected];
        if (nextActor && this.needsActorAssets(expected, nextActor)) {
          missingActorIds.add(expected);
          existingById.set(character.entity.id, character);
          continue;
        }
        if (nextActor) {
          this.destroyCharacter(character);
          changed = true;
          continue;
        }
      }
      const previous = character.entity;
      const movedPosition = previous.x !== entity.x || previous.y !== entity.y;
      const flipChanged = previous.flip !== entity.flip;
      const facingChanged = (previous.facing ?? undefined) !== (entity.facing ?? undefined);
      character.entity = entity;
      if (facingChanged || flipChanged) {
        const stored = host.app.session.storyWorld.entity(entity.id);
        const facing = stored?.map === map.id ? stored.facing : entity.facing;
        if (facing) host.setClip(character, `idle-${facing}`);
        if (flipChanged) host.movement?.refreshShape(character);
      }
      if (movedPosition) {
        moved.push({
          visual: character,
          position: { x: entity.x, y: entity.y },
          enabled: !host.interactions.chestOpened(character) && !host.interactions.legendarySwordConsumed(character),
        });
      }
      if (movedPosition || facingChanged || flipChanged) changed = true;
      existingById.set(character.entity.id, character);
    }

    const added: { visual: WorldCharacter; position: { x: number; y: number }; enabled: boolean }[] = [];
    let addedSpring = false;
    for (const entity of desiredVisible) {
      if (existingById.has(entity.id)) continue;
      const appearanceId = this.appearanceIdOf(entity);
      const actor = host.app.world?.actors?.[appearanceId];
      if (!actor) continue;
      let missing = false;
      if (this.needsActorAssets(appearanceId, actor)) {
        missingActorIds.add(appearanceId);
        missing = true;
      }
      const emptySpring = entity.spring ? host.springCatalog?.empty : undefined;
      const emptyActor = emptySpring ? host.app.world?.actors?.[emptySpring] : undefined;
      if (emptySpring && emptyActor && this.needsActorAssets(emptySpring, emptyActor)) {
        missingActorIds.add(emptySpring);
        missing = true;
      }
      if (missing) continue;
      const character = host.createActor(entity);
      if (!host.characters.includes(character)) host.characters.push(character);
      existingById.set(entity.id, character);
      added.push({
        visual: character,
        position: { x: entity.x, y: entity.y },
        enabled: !host.interactions.chestOpened(character) && !host.interactions.legendarySwordConsumed(character),
      });
      if (entity.spring) addedSpring = true;
      changed = true;
    }

    if (missingActorIds.size > 0) this.scheduleActorAssetLoad(missingActorIds);
    if (!changed) return false;
    if (addedSpring) host.interactions.restoreDrainedSprings(c => host.drainSpring(c));
    const placements = [...moved, ...added];
    if (placements.length) {
      host.movement?.placeAll(placements, { evictOccupied: true, displaceable: host.player ? [host.player] : [] });
    }
    host.entities = host.characters.map(character => character.entity);
    host.charactersRevision++;
    host.rebuildTriggerIndex();
    return true;
  }

  refreshState(): void {
    const host = this.host;
    const { session } = host.app;
    session.refresh?.();
    const loadoutSignature = this.refreshLoadoutSignature();
    if (loadoutSignature !== this.refreshLoadoutSignatureValue) {
      this.refreshLoadoutSignatureValue = loadoutSignature;
      host.refreshLoadout();
    }
    host.noticeQuestChanges();
    const stateSignature = this.refreshStateSignature() + (host.worldHud?.minimap ? '|minimap' : '');
    if (stateSignature === this.refreshStateSignatureValue) return;
    this.refreshStateSignatureValue = stateSignature;
    if (this.syncMaterializedEntities()) {
      this.refreshStateSignatureValue = this.refreshStateSignature() + (host.worldHud?.minimap ? '|minimap' : '');
    }
    host.interactionRevision++;
    const taskMarkers: MinimapTask[] = [];
    const interactionMarkers: MinimapInteraction[] = [];
    for (const character of host.characters) {
      const fading = host.chestFades.has(character.entity.id);
      const opened = host.interactions.chestOpened(character);
      const consumed = host.interactions.legendarySwordConsumed(character);
      const visible = isWorldEntityVisible(session, {
        mapId: host.map?.id,
        entity: character.entity,
        actor: character.actor,
        isFadingOut: fading,
      });
      character.container.setVisible(visible);
      if (
        visible &&
        !opened &&
        !fading &&
        typeof character.container.alpha === 'number' &&
        character.container.alpha !== 1
      ) {
        character.container.setAlpha?.(1);
      }
      host.movement?.setEnabled(character, visible && !opened && !consumed);
      const status = session.marker(character.entity.actor, character.entity.characterId, character.entity.id);
      const hasIcon = hasQuestIcon(status);
      const talkBubble =
        character.entity.id !== 'player' &&
        visible &&
        !opened &&
        !consumed &&
        !hasIcon &&
        (status === 'talk' || !!session.hasNearEvent?.(character.entity, host.map?.id));
      const markerFile =
        hasIcon
          ? host.app.storyInterface.assets[`minimap-${status}`]
          : talkBubble
            ? host.app.storyInterface.assets['minimap-talk']
            : undefined;
      if (character.entity.id !== 'player' && !character.marker && markerFile) {
        host.createQuestMarker(character);
      }
      if (character.marker) {
        character.marker.setFile(markerFile);
        host.syncQuestMarker(character);
      }
      if (character.entity.id !== 'player' && visible && hasIcon) {
        taskMarkers.push({ id: character.entity.id, x: character.container.x, y: character.container.y, status });
      }
      if (host.worldHud?.minimap && host.interactions.showsInteractionMarker(character, status, opened, consumed)) {
        interactionMarkers.push({ id: character.entity.id, x: character.container.x, y: character.container.y });
      }
    }
    if (!host.map || !host.worldHud?.minimap) return;
    if (host.player) host.worldHud.minimap.updatePlayer((host.combat?.controlledVisual ?? host.player).container);
    host.worldHud.minimap.updateTasks(taskMarkers);
    host.worldHud.minimap.updateInteractions(interactionMarkers);
  }

  captureStoryScene(includeActorAppearance = true): SceneSnapshot {
    const host = this.host;
    if (!host.worldReady()) throw new Error('正式地图尚未就绪');
    const map = host.map!;
    const movement = host.movement!;
    const { session } = host.app;
    const materializedIds = new Set<string>();
    const actors: SceneActorState[] = [host.player!, ...host.characters.filter(character => character !== host.player)].map(character => {
      const player = character === host.player;
      if (!player) materializedIds.add(character.entity.id);
      const visible = isWorldEntityVisible(session, {
        mapId: map.id,
        entity: character.entity,
        actor: character.actor,
      });
      const facing = player ? host.facing : character.facing ?? undefined;
      const animation = characterAnimationState(character);
      return {
        id: player ? 'player' : `entity:${character.entity.id}`,
        ref: player
          ? { source: 'party', memberId: 'player' }
          : { source: 'world', map: map.id, entityId: character.entity.id },
        actor: character.entity.actor,
        characterId: character.entity.characterId,
        authority: player ? undefined : character.entity.authority ?? 'story',
        townPose: player ? host.outfits.playerTownPose : undefined,
        ...movement.position(character),
        facing: facing ?? 'south',
        visible,
        flip: character.entity.flip,
        ...(includeActorAppearance ? { appearance: storyDevMode() ? freezeSnapshot(character.actor) : character.actor } : {}),
        clip: character.clipName ?? undefined,
        alpha: character.container.alpha,
        animationProgress: animation.progress,
        animationPlaying: animation.playing,
      };
    });
    if (this.hasManagedWorldEntities()) {
      for (const entity of this.projectedWorldEntities()) {
        if (materializedIds.has(entity.id)) continue;
        const appearanceId = this.appearanceIdOf(entity);
        const original = host.app.world?.actors?.[appearanceId];
        const emptySpring = this.drainedSpringActorId(map.id, entity);
        const appearance = (emptySpring ? host.app.world?.actors?.[emptySpring] : undefined) ?? original;
        const visible = isWorldEntityVisible(session, {
          mapId: map.id,
          entity,
          actor: original,
        });
        const facing =
          session.storyWorld.entity(entity.id)?.facing ??
          entity.facing ??
          (entity.flip && appearance?.clips?.['idle-east'] ? 'east' : 'south');
        actors.push({
          id: `entity:${entity.id}`,
          ref: { source: 'world', map: map.id, entityId: entity.id },
          actor: entity.actor,
          characterId: entity.characterId,
          authority: entity.authority ?? 'story',
          x: entity.x,
          y: entity.y,
          facing,
          visible,
          flip: entity.flip,
          ...(includeActorAppearance && appearance
            ? { appearance: storyDevMode() ? freezeSnapshot(appearance) : appearance }
            : {}),
        });
      }
    }
    const visit = host.combat?.captureStoryVisit();
    return {
      map: map.id,
      actors: [...actors, ...(host.combat?.captureStoryActors(includeActorAppearance, map.id) ?? [])],
      ...(visit ? { visit: { generatedEntities: structuredClone(host.baseEntities), ...visit } } : {}),
    };
  }

  captureStoryWorld(includeActorAppearance = true): StoryWorldViewSnapshot {
    const host = this.host;
    if (!host.worldReady()) throw new Error('正式地图尚未就绪');
    return {
      location: { map: host.map!.id, ...host.movement!.position(host.player!), facing: host.facing },
      world: host.combat?.captureState(),
      generatedEntities: structuredClone(host.baseEntities),
      triggerContacts: host.triggers.captureContacts(),
      scene: host.captureStoryScene(includeActorAppearance),
      audio: host.app.audio?.captureStoryAudio(),
    };
  }

  captureSaveWorld(): SaveWorldResult {
    const host = this.host;
    if (!host.worldObjectsReady || host.destroyed) return { ok: false, reason: 'not-ready' };
    if (host.loadingWorld || host.app.ui.loadingState) return { ok: false, reason: 'loading' };
    if (!host.app.session.hasLivingMember) {
      globalThis.storyDiagnostics?.record('save-refused-no-survivor', { map: host.map!.id });
      return { ok: false, reason: 'no-survivors' };
    }
    // 手动存档时菜单仍开着：结算击杀会排进自动剧情触发，若此刻起演会被菜单挡在背后。
    // 暂挂到菜单关闭再补演，存档本身照常结算并落盘。
    if (host.app.storyUI?.menuOpen) host.app.director.deferAutomaticTriggers();
    host.combat?.settleForSave();
    return { ok: true, map: { id: host.map!.id, name: host.map!.name }, world: host.captureStoryWorld(false) };
  }

  restoreScenePositions(snapshot: SceneSnapshot): void {
    const host = this.host;
    if (snapshot.map !== host.map?.id || !host.movement) return;
    const pose = snapshot.actors.find(actor => actor.id === 'player')?.townPose;
    host.outfits.adoptSceneTownPose(pose);
    const placements: { visual: WorldCharacter; position: { x: number; y: number }; enabled: boolean }[] = [];
    for (const actor of snapshot.actors) {
      const placement = actorWorldPlacement(actor);
      if (!placement || actor.removed || actor.unpositioned || actor.stageHidden) continue;
      const character = host.characters.find(entry => entry.entity.id === placement.entityId);
      if (!character) continue;
      if (actor.appearance) {
        character.actor = structuredClone(actor.appearance);
        host.movement.refreshShape(character);
      }
      host.setClip(character, `idle-${actor.facing}`);
      character.container.setAlpha(actor.alpha ?? 1).setVisible(actor.visible);
      placements.push({ visual: character, position: { x: actor.x, y: actor.y }, enabled: actor.visible });
    }
    host.movement.placeAll(placements, { evictOccupied: true, displaceable: host.player ? [host.player] : [] });
    host.interactionRevision++;
    host.rebuildInteractionIndex();
    host.interactions.refreshMinimapInteractions();
  }

  async restoreStoryWorld(snapshot: unknown, signal: AbortSignal): Promise<void> {
    const host = this.host;
    const state = snapshot as StoryWorldViewSnapshot;
    if (!state?.location?.map) throw new Error('正式剧情世界快照无效');
    signal.throwIfAborted();
    host.discardWorldWork();
    host.triggers.encounterResults.clear();
    if (host.map?.id === state.location.map && !host.loadingWorld) {
      for (const tween of host.chestFades.values()) tween.stop();
      host.chestFades.clear();
      host.autoAttack.release();
      host.pickupMessages?.clear();
      host.baseEntities = structuredClone(state.generatedEntities);
      this.managedEntities = true;
      await host.projectStoryWorld(undefined, signal, state.location, { restoring: !!state.world });
      if (state.world) await host.combat?.restoreState(state.world, signal, state.scene?.visit?.breakableRolls);
      if (state.scene) {
        host.restoreScenePositions(state.scene);
        await host.projectEquipment(signal);
      }
      if (host.app.session) {
        for (const character of host.characters) {
          if (character.actor.chest && !host.interactions.chestOpened(character)) {
            character.container.setAlpha(1);
            host.interactions.bindChestInteraction(character);
          }
        }
        this.refreshStateSignatureValue = undefined;
        host.refreshState();
        host.loot.refresh();
      }
      host.syncControlledCharacter(true);
      host.restoreTriggerContacts(state.triggerContacts);
      host.checkpointPending = false;
      host.pendingCheckpointReason = 'entry';
      if (host.app.session) host.resetPeriodicCheckpointBaseline();
      signal.throwIfAborted();
      if (state.audio) host.app.audio?.restoreStoryAudio(state.audio);
      return;
    }
    await host.restartStoryWorld(state.location, signal, {
      checkpoint: state.world,
      generatedEntities: state.generatedEntities,
      preparedScene: state.scene,
      triggerContacts: state.triggerContacts,
    });
    signal.throwIfAborted();
    if (state.audio) host.app.audio?.restoreStoryAudio(state.audio);
  }

  locationProjectionSignature(): string {
    const { currentLocation, locationRevision } = this.host.app.session.storyWorld;
    return locationRevision !== undefined
      ? `rev:${locationRevision}:${JSON.stringify(currentLocation)}`
      : JSON.stringify(currentLocation);
  }

  async projectStoryWorld(
    stage: StoryStageSnapshot | undefined,
    signal: AbortSignal,
    restoredLocation?: TravelDestination,
    options?: { restoring?: boolean },
  ): Promise<void> {
    const host = this.host;
    signal.throwIfAborted();
    const location = host.app.session.storyWorld.currentLocation;
    const signature = this.locationProjectionSignature();
    if (location && location.map !== host.map?.id) {
      signal.throwIfAborted();
      const covered = host.stageWorldCovered();
      if (!covered) {
        host.app.ui.setWorldRebuildCover(true);
        globalThis.storyDiagnostics?.record('story-rebuild-cover', { map: location.map });
      }
      const prepared = stage?.scene.map === location.map ? stage.scene : undefined;
      try {
        host.combat?.finishMapVisit();
        await host.restartStoryWorld(location, signal, { silentEntry: true, preparedScene: prepared });
      } catch (error) {
        if (!covered) host.app.ui.setWorldRebuildCover(false);
        throw error;
      }
      return;
    }
    if (location && !host.worldReady()) await host.recoverWorld(signal);
    if (!host.worldReady()) throw new Error('正式地图尚未就绪');
    host.app.director.onSkipProgress?.('assets-start');
    const projected = this.filterVisibleEntities(host.map!.id, this.projectedWorldEntities());
    const projectedActors = projected.map(entity => host.app.session.storyWorld.actorAppearance(entity.actor));
    if (projected.some(entity => entity.spring) && host.springCatalog) projectedActors.push(host.springCatalog.empty);
    const needed = [...new Set(projectedActors)].filter(id => !host.projectedActorIds.has(id));
    const pendingLoads = [...new Set(
      needed.map(id => this.pendingActorAssetLoads.get(id)).filter((load): load is Promise<void> => load !== undefined),
    )];
    if (pendingLoads.length) await Promise.all(pendingLoads);
    if (signal.aborted || host.destroyed) {
      signal.throwIfAborted();
      throw new Error('正式地图已经关闭');
    }
    const stillNeeded = needed.filter(id => !host.projectedActorIds.has(id));
    if (stillNeeded.length) {
      const lease = await host.loadAssets(
        stillNeeded.flatMap(id => {
          const actor = host.app.world.actors[id];
          if (!actor) throw new Error(`剧情角色资源缺失：${id}`);
          return characterAssets(actor, characterSceneClips(actor));
        }),
      );
      if (signal.aborted || host.destroyed) {
        lease.release();
        signal.throwIfAborted();
        throw new Error('正式地图已经关闭');
      }
      host.storyEntityAssets.push(lease);
      for (const id of stillNeeded) host.projectedActorIds.add(id);
    }
    const projectedIds = new Set(projected.map(entity => entity.id));
    for (const character of [...host.characters]) {
      if (!projectedIds.has(character.entity.id)) {
        this.destroyCharacter(character);
      }
    }
    for (const entity of projected) {
      const old = host.characters.find(character => character.entity.id === entity.id);
      if (old && old.actor.id !== host.app.session.storyWorld.actorAppearance(entity.actor)) {
        this.destroyCharacter(old);
      }
      const character = host.characters.find(entry => entry.entity.id === entity.id) ?? host.createActor(entity);
      if (!host.characters.includes(character)) host.characters.push(character);
      character.entity = { ...entity };
      const stored = host.app.session.storyWorld.entity(entity.id);
      const facing = stored?.map === host.map!.id ? stored.facing : entity.facing;
      if (facing) host.setClip(character, `idle-${facing}`);
    }
    host.charactersRevision++;
    host.interactions.restoreDrainedSprings(c => host.drainSpring(c));
    const positions = host.characters.map(character => ({
      visual: character,
      position: { x: character.entity.x, y: character.entity.y },
      enabled: isWorldEntityVisible(host.app.session, {
        mapId: host.map!.id,
        entity: character.entity,
        actor: character.actor,
      }),
    }));
    const playerLocation = restoredLocation ?? (location && signature !== host.lastProjectedLocation ? location : undefined);
    if (playerLocation) positions.push({ visual: host.player!, position: playerLocation, enabled: true });
    host.movement!.placeAll(positions, { evictOccupied: true, displaceable: [host.player!] });
    if (playerLocation) {
      host.facing = playerLocation.facing;
      host.setClip(host.player!, `idle-${host.facing}`);
      host.lastProjectedLocation = signature;
    }
    const previousControl = host.combat?.syncedControlledMemberId;
    host.entities = projected;
    await host.combat?.projectStoryEnemies(signal, options);
    host.app.director.onSkipProgress?.('assets-ready');
    const nextTownPose =
      stage && stage.scene.map === host.map?.id
        ? stage.scene.actors.find(actor => actor.id === 'player')?.townPose
        : host.outfits.playerTownPose;
    host.outfits.adoptSceneTownPose(nextTownPose);
    await host.projectEquipment(signal);
    host.app.director.onSkipProgress?.('outfit-ready');
    signal.throwIfAborted();
    const controlChanged = previousControl !== undefined && previousControl !== (host.combat?.controlledId ?? 'player');
    const allyBlocked = !restoredLocation && !!host.combat?.hasAllyInBlockedStoryRegion?.();
    const stageEnded = !!stage && stage.scene.map === host.map!.id;
    const shouldResetControlled = !!(playerLocation || (!restoredLocation && (controlChanged || allyBlocked)));
    if (!restoredLocation && (playerLocation || controlChanged || allyBlocked || stageEnded)) {
      host.combat?.regroupPartyAroundHero(!!(playerLocation || controlChanged) || stageEnded);
    }
    if (stage?.scene.map === host.map!.id) host.combat?.adoptStoryPositions(stage.scene.actors);
    host.syncControlledCharacter(shouldResetControlled);
    host.rebuildTriggerIndex();
    host.refreshState();
    host.syncHud();
  }

  rescuePlayer(): { ok: boolean; reason?: string; from?: { x: number; y: number }; to?: { x: number; y: number }; moved?: boolean } {
    const host = this.host;
    const visual = host.combat?.controlledVisual ?? host.player;
    if (!visual || !host.movement || !host.map) return { ok: false, reason: '地图尚未加载' };
    const actor = host.movement.actor(visual);
    const shape = actor.shape();
    const navigation = host.movement.navigation;
    const from = host.movement.position(visual);
    const exit = host.map.exits[0];
    const anchor = exit ? { x: exit.x + exit.width / 2, y: exit.y + exit.height / 2 } : undefined;
    const inMain = !anchor || navigation.sameTerrainRegion(from, anchor);
    if (navigation.terrainFree(from) && navigation.bodyTerrainFree(shape, from) && navigation.canStand(actor, from) && inMain) {
      return { ok: true, moved: false, from };
    }
    const recovered = host.movement.recoverContent(visual);
    if (recovered && (!anchor || navigation.sameTerrainRegion(recovered.to, anchor))) {
      host.combat?.stopMoving();
      host.syncControlledCharacter(true);
      return { ok: true, moved: true, from: recovered.from, to: recovered.to };
    }
    const landing = anchor
      ? navigation.nearestSettledBody(shape, anchor, actor, [], point => navigation.sameTerrainRegion(anchor, point))
      : navigation.nearestBody(shape, from, actor) ?? navigation.nearestReachableBody(shape, from, undefined, actor);
    if (!landing) return { ok: false, reason: '附近没有可站的整盒落点', from };
    try {
      host.movement.place(visual, landing);
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error), from };
    }
    host.combat?.stopMoving();
    host.syncControlledCharacter(true);
    return { ok: true, moved: true, from, to: landing };
  }
}
