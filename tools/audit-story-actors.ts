import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mapPlacementCandidates } from '../src/domain/map-placement.ts';

type Row = Record<string, unknown>;
type CastMember = {
  id?: string;
  worldEntityId?: string;
  memberId?: string;
  enemyId?: string;
  characterId?: string;
  actor?: string;
  unpositioned?: boolean;
  visible?: boolean;
  [key: string]: unknown;
};
type Stage = { map: string; cast?: CastMember[] };
type PresentationAction = { type?: string } & Partial<Stage>;
type Node = { id: string; presentation?: PresentationAction[]; stage?: Stage };
type Script = { nodes: Node[] };
type MapDocument = { id: string; entities: { id?: string }[] };
type CampaignDocument = {
  placements?: { id?: string; map: string; characterId?: string }[];
  mapEntryPlacements?: { id?: string; map: string; characterId?: string }[];
  scripts: Record<string, Script>;
};
type WorldDocument = { maps: { id: string; file: string }[] };

const DEFAULT_ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL('../tests/fixtures/story-actor-ledger.json', import.meta.url));

export function auditStoryActors(root = DEFAULT_ROOT) {
  const read = <T = Row>(file: string) => JSON.parse(readFileSync(root + file, 'utf8')) as T;
  const readBytes = (file: string) => readFileSync(root + file);
  const campaign = read<CampaignDocument>('content/campaign.json');
  const world = read<WorldDocument>('content/world.json');
  const maps = new Map<string, MapDocument>();
  for (const reference of world.maps) {
    maps.set(reference.id, JSON.parse(readFileSync(`${root}${reference.file}`, 'utf8')) as MapDocument);
  }
  const sourcePaths = ['content/campaign.json', 'content/world.json', ...world.maps.map(reference => reference.file)].sort();
  const sourceDigest = createHash('sha256');
  for (const file of sourcePaths) {
    sourceDigest.update(`${file}\0`);
    sourceDigest.update(readBytes(file));
    sourceDigest.update('\0');
  }
  const sourceHash = sourceDigest.digest('hex');

  const stages: { script: string; node: string; stage: Stage }[] = [];
  const castRows: { script: string; node: string; stage: Stage; member: CastMember }[] = [];
  const placeIds = new Set<string>();
  const placeMaps = new Map<string, Set<string>>();
  const placeCharacters = new Map<string, Set<string>>();
  const entityMaps = new Map<string, Set<string>>();
  const remember = (target: Map<string, Set<string>>, id: string, value: string) => {
    if (!id || !value) return;
    const values = target.get(id);
    if (values) values.add(value); else target.set(id, new Set([value]));
  };
  for (const map of maps.values()) for (const entity of map.entities) if (entity.id) remember(entityMaps, entity.id, map.id);
  for (const entity of campaign.placements ?? []) if (entity.id) remember(entityMaps, entity.id, entity.map);
  for (const entity of campaign.mapEntryPlacements ?? []) if (entity.id) remember(entityMaps, entity.id, entity.map);
  for (const entity of [...campaign.placements ?? [], ...campaign.mapEntryPlacements ?? []]) {
    if (!entity.id) continue;
    placeIds.add(entity.id);
    remember(placeMaps, entity.id, entity.map);
    if (entity.characterId) remember(placeCharacters, entity.id, entity.characterId);
  }

  const scripts = Object.entries(campaign.scripts);
  for (const [scriptName, script] of scripts) {
    for (const node of script.nodes) {
      const presentation = node.presentation ?? [];
      const nodeStages: Stage[] = [
        ...(node.stage ? [node.stage] : []),
        ...presentation.filter((action): action is Stage => action.type === 'stage' && typeof action.map === 'string'),
      ];
      for (const stage of nodeStages) {
        stages.push({ script: scriptName, node: node.id, stage });
        for (const member of stage.cast ?? []) castRows.push({ script: scriptName, node: node.id, stage, member });
      }
    }
  }

  const selectorCounts = { worldEntityId: 0, memberId: 0, enemyId: 0, characterId: 0, actor: 0 };
  const multipleSelectors: Row[] = [];
  const characterOnly: Row[] = [];
  const templates: Row[] = [];
  const explicitWorldRefs: Row[] = [];
  const ambiguous: Row[] = [];

  for (const row of castRows) {
    const { script, node, stage, member } = row;
    for (const key of Object.keys(selectorCounts) as (keyof typeof selectorCounts)[])
      if (member[key]) selectorCounts[key]++;
    const instanceSelectors = ['worldEntityId', 'memberId', 'enemyId'].filter(key => member[key]);
    if (instanceSelectors.length > 1) multipleSelectors.push({ script, node, map: stage.map, alias: member.id, selectors: instanceSelectors });
    if (!instanceSelectors.length && member.characterId) characterOnly.push({ script, node, map: stage.map, alias: member.id, characterId: member.characterId });
    if (member.unpositioned && member.visible === false && !member.worldEntityId) templates.push({ script, node, map: stage.map, alias: member.id, characterId: member.characterId });
    if (member.worldEntityId) {
      explicitWorldRefs.push({ script, node, map: stage.map, alias: member.id, worldEntityId: member.worldEntityId });
      const homes = entityMaps.get(member.worldEntityId);
      if (homes && homes.size > 1 && !homes.has(stage.map)) ambiguous.push({ kind: 'world-ref-cross-map', script, node, map: stage.map, alias: member.id, worldEntityId: member.worldEntityId, homes: [...homes] });
    }
    const map = maps.get(stage.map);
    if (!map) continue;
    if (member.memberId || member.enemyId) continue;
    const candidates = mapPlacementCandidates(map as never, campaign as never);
    const matches = member.worldEntityId
      ? candidates.filter(entity => entity.id === member.worldEntityId)
      : member.characterId
        ? candidates.filter(entity => entity.characterId === member.characterId)
        : candidates.filter(entity => entity.actor === member.actor);
    if (matches.length > 1) ambiguous.push({ kind: 'cast-ambiguous', script, node, map: stage.map, alias: member.id, selector: member.characterId ?? member.actor, candidates: matches.map(entity => entity.id) });
  }
  const duplicatePlaceIds = [...placeMaps].filter(([, mapsForId]) => mapsForId.size > 1).map(([id, mapsForId]) => ({ id, maps: [...mapsForId] }));
  const duplicatePlaceCharacters = [...placeCharacters].filter(([, ids]) => ids.size > 1).map(([id, ids]) => ({ id, characterIds: [...ids] }));
  const prefix = (value: string) => value.startsWith('story-character-') ? 'story-character'
    : value.startsWith('story-npc-') ? 'story-npc'
    : value.startsWith('quest-npc-located-') ? 'quest-npc-located' : value.startsWith('story-') ? 'story-other' : 'other';
  const placePrefixes: Record<string, number> = {};
  for (const id of placeIds) placePrefixes[prefix(id)] = (placePrefixes[prefix(id)] ?? 0) + 1;

  const summary = {
    maps: maps.size,
    scripts: scripts.length,
    stages: stages.length,
    castMembers: castRows.length,
    placeIds: placeIds.size,
  };
  const body = {
    schema: 1,
    source: {
      campaign: createHash('sha256').update(readBytes('content/campaign.json')).digest('hex').slice(0, 16),
      world: createHash('sha256').update(readBytes('content/world.json')).digest('hex').slice(0, 16),
    },
    sourceHash,
    summary,
    selectors: selectorCounts,
    identity: {
      multipleSelectors,
      characterOnly: characterOnly.length,
      templates,
      explicitWorldRefs: explicitWorldRefs.length,
    },
    places: {
      uniqueIds: placeIds.size,
      prefixes: placePrefixes,
      duplicateAcrossMaps: duplicatePlaceIds,
      duplicateCharacterIds: duplicatePlaceCharacters,
    },
    ambiguous,
  };
  const identityBody = { schema: body.schema, summary: body.summary, selectors: body.selectors, identity: body.identity, places: body.places, ambiguous: body.ambiguous };
  return { ...body, reportHash: createHash('sha256').update(JSON.stringify(identityBody)).digest('hex') };
}

function baselineFromReport(report: ReturnType<typeof auditStoryActors>) {
  return {
    schema: report.schema,
    sourceHash: report.sourceHash,
    summary: report.summary,
    expected: {
      characterOnly: report.identity.characterOnly,
      templates: report.identity.templates.length,
      explicitWorldRefs: report.identity.explicitWorldRefs,
      placeIds: report.places.uniqueIds,
    },
    reportHash: report.reportHash,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = auditStoryActors();
  if (process.argv.slice(2).includes('--update')) {
    writeFileSync(FIXTURE_PATH, `${JSON.stringify(baselineFromReport(report), null, 2)}\n`);
    console.log(`已更新演员台账基线：${FIXTURE_PATH}`);
  } else {
    console.log(JSON.stringify(report, null, 2));
  }
}
