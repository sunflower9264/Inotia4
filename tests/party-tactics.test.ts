import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { skillClips } from '../src/domain/skill-action.ts';
import { choosePartyAction } from '../src/domain/party-tactics.ts';
import type { PartyPort } from '../src/domain/party-ai.ts';
import { CombatCooldownStore } from '../src/domain/combat-cooldowns.ts';
import { CombatController, type Combatant } from '../src/domain/combat.ts';
import type { BattleCatalog, SkillAction } from '../src/domain/battle.ts';
import type { CompanionCatalog } from '../src/domain/party.ts';

const read=(name:string)=>JSON.parse(readFileSync(new URL('../public/content/'+name+'.json',import.meta.url),'utf8'));
const battle:BattleCatalog=read('battle'), companions:CompanionCatalog=read('companions');
const character=(id:string,team:string,x:number):Combatant=>({id,team,position:{x,y:80},bounds:{x:-8,y:-8,width:16,height:16}});
function fixture(...ids:string[]){
  const actor=character('mercenary','party',0), ally=character('leader','party',56);
  const enemy=character('enemy','enemy',48), second=character('second','enemy',780);
  const people=[actor,ally,enemy,second], vitals=new Map<string,{health:number;maxHealth:number;mana:number;maxMana:number}>();
  for(const person of [actor,ally])vitals.set(person.id,{health:100,maxHealth:100,mana:1000,maxMana:1000});
  const attackers=new Map<string,string>(),buffs=new Set<string>(), bosses=new Set<string>(),summons:Combatant[]=[];
  const skills=ids.map(id=>({id,name:id,clips:skillClips(id),level:1,frequency:1,manaCost:battle.skills[id].ranks[0].manaCost,action:battle.skills[id].action!}));
  const slots=()=>[actor,ally].map(actor=>({actor,hasDisplay:true,active:(vitals.get(actor.id)?.health??0)>0}));
  const port={
    skills:()=>skills,skillUses:(id:string)=>companions.autoSkills[id].uses,actor:(id:string)=>people.find(p=>p.id===id),
    targetOf:(id:string)=>attackers.get(id),attacking:(id:string)=>attackers.has(id),
    candidates:()=>people,attackRange:()=>11,partySlots:slots,
    healCandidates:()=>slots().map(slot=>({...slot,score:vitals.get(slot.actor.id)!.health})),
    isBoss:(id:string)=>bosses.has(id),ownedSummons:()=>summons,hasBuff:(id:string,buff:string)=>buffs.has(id+':'+buff),
    canSpendMana:(cost:number)=>vitals.get(actor.id)!.mana>=cost,vitals:(id:string)=>vitals.get(id)
  } satisfies Parameters<typeof choosePartyAction>[2];
  const choose=()=>choosePartyAction(actor,enemy,port,{skillReady:()=>true,canSelectSkill:()=>true});
  const skill=()=>{const action=choose();return action&&'skill' in action?action.skill.id:undefined;};
  return {actor,ally,enemy,second,vitals,attackers,buffs,bosses,summons,skills,port,choose,skill};
}

test('one ordinary target, a pack and an isolated boss favour different hunter actions',()=>{
  const h=fixture('rampage','multiple-shot');
  assert.equal(h.skill(),undefined);
  h.second.position.x=64;h.attackers.set('second','leader');
  assert.equal(h.skill(),'rampage');
  h.second.position.x=780;h.bosses.add('enemy');
  assert.equal(h.skill(),'multiple-shot');
  h.bosses.clear();h.skills[1].frequency=2;
  assert.equal(h.skill(),'multiple-shot');
  h.skills[1].frequency=0;
  assert.equal(h.skill(),undefined);
});

test('a warrior disarms an attacker at full party health; self block protects only its caster',()=>{
  const h=fixture('weapon-hitback','blade-deflection');
  h.enemy.position.x=32;h.attackers.set('enemy','leader');
  assert.equal(h.skill(),'weapon-hitback');
  h.attackers.set('enemy','mercenary');
  assert.equal(h.skill(),'blade-deflection');
  h.buffs.add('mercenary:blade-deflection');
  assert.equal(h.skill(),'weapon-hitback');
  h.buffs.add('enemy:weapon-hitback');
  assert.equal(h.skill(),undefined);
});

test('holy flash heals a group in one action; recovery plans a short rescue just outside true healing reach',()=>{
  const h=fixture('prayer-of-recovery','blinding-flash');
  h.vitals.get('leader')!.health=15;h.vitals.get('mercenary')!.health=25;
  assert.equal(h.skill(),'blinding-flash');
  h.vitals.get('mercenary')!.health=100;
  h.skills[1].frequency=0;h.ally.position.x=112;
  const action=h.choose();assert.ok(action&&'rescue' in action);
  assert.equal(action.rescue.id,'leader');assert.equal(action.range,11);
  const bonus:Pick<PartyPort,'rangeBonusUnits'>={rangeBonusUnits:()=>4};
  Object.assign(h.port,bonus);
  assert.equal(h.skill(),'prayer-of-recovery');
});

test('ordinary attacks preserve enough mana for recovery and release that reserve against a boss',()=>{
  const h=fixture('prayer-of-recovery','multiple-shot');
  h.skills[1].frequency=2;
  h.vitals.get('mercenary')!.mana=h.skills[1].manaCost;
  assert.equal(h.skill(),undefined);
  h.bosses.add('enemy');assert.equal(h.skill(),'multiple-shot');
  h.vitals.get('mercenary')!.mana=0;
  assert.equal(h.skill(),undefined);
});

test('self buffs and summons start only in usable range, even on high frequency with a focused boss',()=>{
  for(const id of ['molten-armor','beast-companion']){
    const h=fixture(id);h.skills[0].frequency=2;h.bosses.add('enemy');
    h.enemy.position.x=400;
    assert.equal(h.skill(),undefined);
    h.enemy.position.x=48;h.attackers.set('enemy','mercenary');
    assert.equal(h.skill(),id);
    h.summons.push(character('hound','party',32));h.buffs.add('mercenary:molten-armor');
    assert.equal(h.skill(),undefined);
  }
});

test('recovering mana by spending health and refreshing regeneration have observable beneficiaries',()=>{
  const mana=fixture('pain-overture');mana.skills[0].frequency=2;
  assert.equal(mana.skill(),undefined);
  mana.vitals.get('mercenary')!.mana=100;assert.equal(mana.skill(),'pain-overture');
  mana.vitals.get('mercenary')!.health=20;assert.equal(mana.skill(),undefined);
  const hot=fixture('light-command');
  hot.vitals.get('leader')!.health=40;assert.equal(hot.skill(),'light-command');
  hot.enemy.position.x=400;hot.skills[0].frequency=2;hot.vitals.get('leader')!.health=20;
  assert.equal(hot.skill(),undefined,'持续增益即使在高频档也等交战进入有效距离');
  hot.enemy.position.x=48;assert.equal(hot.skill(),'light-command');
  hot.buffs.add('leader:light-command');assert.equal(hot.skill(),undefined);
});

test('light command evaluates engagement within its own healing radius',()=>{
  const h=fixture('light-command');
  h.port.attackRange=()=>4;
  h.attackers.set(h.enemy.id,h.ally.id);
  h.vitals.get(h.ally.id)!.health=30;
  h.enemy.position.x=48;
  assert.equal(h.skill(),'light-command');
  h.enemy.position.x=96;
  assert.equal(h.skill(),undefined);
});

test('ambush waits for a basic shot even when rampage reaches the enemy',()=>{
  const h=fixture('ambush','rampage');
  h.port.attackRange=()=>12;
  h.skills[0].frequency=2;
  h.enemy.position.x=112;
  h.attackers.set('enemy','leader');
  assert.equal(h.skill(),undefined);
  h.enemy.position.x=96;
  assert.equal(h.skill(),'ambush');
});

for(const id of ['shield-bash','dark-attack']){
  test(id+' rates enemies from the reachable landing point',()=>{
    const h=fixture(id);
    h.skills[0].action=battle.skills[id].companion!.action!;
    h.skills[0].frequency=2;
    h.actor.position.x=320;
    h.enemy.position.x=392;
    h.enemy.facing='west';
    h.bosses.add(h.enemy.id);
    let open=true;
    Object.assign(h.port,{canPlaceBody:()=>open});
    assert.equal(h.skill(),id);
    open=false;
    assert.equal(h.skill(),undefined);
  });
}

test('close shield bash rates the enemies actually hit after returning from its lunge',()=>{
  for(const extraX of [368,360]){
    const h=fixture('shield-bash');
    h.skills[0].action=battle.skills['shield-bash'].companion!.action!;
    h.actor.position.x=320; h.enemy.position.x=336; h.second.position.x=extraX;
    const third=character('third','enemy',extraX+4);
    h.port.candidates().push(third);
    for(const enemy of [h.second,third])h.attackers.set(enemy.id,h.ally.id);
    Object.assign(h.port,{canPlaceBody:()=>true});
    const choice=h.skill();
    const hits:string[]=[];
    let advance: (index:number)=>void = ()=>assert.fail('missing playback');
    const combat=new CombatController(h.actor.id,null,{
      ...h.port,canPlaceBody:()=>true,canStand:()=>true,canSelectSkill:()=>true,
      cooldowns:new CombatCooldownStore(()=>0).forActor(h.actor.id),facing:()=>'east',
      moveToward(){},stop(){},clearEffects(){},relocate:position=>{h.actor.position=position;},
      play:(_action,frame)=>{advance=frame;return ()=>{};},
      frame:(action,index,_contact,ready)=>{
        for(const event of action.skill!.action.events)
          if(event.kind==='units'&&event.frame===index)ready({batchId:Symbol('batch'),event,selectedTargetId:h.enemy.id});
      },
      unit:hit=>{if(hit.cueIndex===0)hits.push(hit.targetId);return 'success';}
    });
    assert.equal(combat.request(h.skills[0],h.enemy.id),'started');
    advance(3);
    assert.deepEqual(hits,extraX===368?[h.enemy.id]:[h.enemy.id,h.second.id,third.id]);
    assert.equal(choice,hits.length===1?undefined:'shield-bash');
  }
});

test('monster scream needs an engaged enemy in the summoned creature’s actual shout',()=>{
  const tanks=new Set<string>();
  const h=fixture('monster-s-scream');
  Object.assign(h.port,{isTank:(id:string)=>tanks.has(id)});
  h.skills[0].action=battle.skills['monster-s-scream'].companion!.action!;
  const command=battle.enemies.find(enemy=>enemy.id==='enemy-hell-s-pawn-1')!.commandAction!;
  const pawn={...character('pawn','party',136),commandAction:command.companionAction!};
  h.summons.push(pawn);
  assert.equal(h.skill(),undefined,'88px from the pawn is outside its shout');
  pawn.position.x=120;
  assert.equal(h.skill(),'monster-s-scream','the focused unengaged enemy is within 72px even with isTank wired');

  pawn.position.x=560;
  h.second.position.x=600;
  Object.assign(h.port,{nearbyCandidates:(circles:readonly {x:number;radius:number}[])=>
    h.port.candidates().filter(actor=>circles.some(circle=>Math.abs(circle.x-actor.position.x)<=circle.radius))});
  assert.equal(h.skill(),undefined,'an idle bystander alone does not justify a shout');
  h.attackers.set('second','leader');
  assert.equal(h.skill(),'monster-s-scream','another engaged enemy attacking a non-tank ally triggers a rescue shout');
  tanks.add('leader');
  assert.equal(h.skill(),undefined,'summon shout does not steal an enemy already held by a tank ally');
});

test('AI taunt discipline: non-tanks skip direct taunts, main tank AI uses hybrid skills on bosses/packs, and off-tank AI never steals from tank player',()=>{
  const tanks=new Set<string>();
  const buffs=new Set<string>();
  const h=fixture('shouts-of-threat');
  Object.assign(h.port,{
    isTank:(id:string)=>tanks.has(id),
    hasBuff:(id:string,buff:string)=>buffs.has(`${id}:${buff}`),
  });
  h.enemy.position.x=32;
  h.attackers.set('enemy','leader');

  assert.equal(h.skill(),undefined);

  tanks.add('mercenary');
  tanks.add('leader');
  assert.equal(h.skill(),undefined);

  tanks.delete('leader');
  const chosen=h.choose();
  assert.ok(chosen&&'skill' in chosen);
  assert.equal(chosen.skill.id,'shouts-of-threat');
  assert.equal(chosen.urgent,true);

  h.attackers.set('enemy','mercenary');
  buffs.add('enemy:shouts-of-threat');
  assert.equal(h.skill(),undefined);

  for(const skillId of ['phantom-clash','curse-of-screams','sword-of-hell'] as const){
    const dk=fixture(skillId);
    dk.enemy.position.x=32;
    Object.assign(dk.port,{isTank:(id:string)=>id==='mercenary',isBoss:()=>true});
    assert.equal(dk.skill(),skillId,`${skillId} 在主坦先手开 Boss 时正常释放`);
    dk.attackers.set('enemy','mercenary');
    assert.equal(dk.skill(),skillId,`${skillId} 在主坦稳住 Boss 仇恨期间正常释放`);
    Object.assign(dk.port,{isTank:()=>true});
    dk.attackers.set('enemy','leader');
    assert.equal(dk.skill(),undefined,`${skillId} 在玩家主坦扛 Boss 时绝不抢仇恨`);
  }
});

function runSkillUnitsOnce(
  h: ReturnType<typeof fixture>,
  skillIndex: number,
  targetId: string,
  unitFrame: number,
  extraPort: Partial<ConstructorParameters<typeof CombatController>[2]> = {},
): string[] {
  const hits: string[] = [];
  let advance: (index: number) => void = () => assert.fail('missing playback');
  const combat = new CombatController(h.actor.id, null, {
    ...h.port,
    canPlaceBody: () => true,
    canStand: () => true,
    canSelectSkill: () => true,
    cooldowns: new CombatCooldownStore(() => 0).forActor(h.actor.id),
    facing: () => h.actor.facing ?? 'south',
    face: direction => { h.actor.facing = direction; },
    moveToward() {},
    stop() {},
    clearEffects() {},
    relocate: position => { h.actor.position = position; },
    play: (_action, frame) => { advance = frame; return () => {}; },
    frame: (action, index, _contact, ready) => {
      for (const event of action.skill!.action.events) {
        if (event.kind === 'units' && event.frame === index) {
          ready({ batchId: Symbol('batch'), event, selectedTargetId: action.target?.id });
        }
      }
    },
    unit: hit => { if (hit.cueIndex === 0) hits.push(hit.targetId); return 'success'; },
    ...extraPort,
  });
  assert.equal(combat.request(h.skills[skillIndex]!, targetId), 'started');
  advance(unitFrame);
  return hits;
}

test('directional lancer areaShape skills score against the cast-start facing toward target rather than stale actor.facing', () => {
  for (const skillId of ['dragon-pierce', 'dragon-slam', 'flurry-thrust', 'whirl-sweep'] as const) {
    const h = fixture(skillId);
    h.actor.position = { x: 100, y: 100 };
    h.actor.facing = 'south';
    h.enemy.position = { x: 100, y: 48 }; // 52px north: attackDistance=6 (in approach for all 4; >46px so whirl-sweep relies on cue #3 sector)
    h.bosses.add(h.enemy.id);
    assert.equal(h.skill(), skillId, `${skillId} should select when facing south with in-range enemy to the north`);

    // Out of approach range to the north stays skipped
    h.enemy.position = { x: 100, y: 20 }; // 80px north: attackDistance=10 > max approach 7
    assert.equal(h.skill(), undefined, `${skillId} should stay skipped when enemy is out of approach range`);

    // Blocked line of attack stays skipped even when in range
    h.enemy.position = { x: 100, y: 48 };
    Object.assign(h.port, { hasLineOfAttack: () => false });
    assert.equal(h.skill(), undefined, `${skillId} should stay skipped when line of attack is blocked`);
  }

  // whirl-sweep cue #3 (190° sector r=68) lifts a 2-enemy north pack above basic-attack baseline even at frequency 1 (non-boss)
  const sweepPack = fixture('whirl-sweep');
  sweepPack.actor.position = { x: 100, y: 100 };
  sweepPack.actor.facing = 'south';
  sweepPack.enemy.position = { x: 100, y: 60 }; // 40px north (in 46px circle & 68px sector)
  sweepPack.second.position = { x: 100, y: 44 }; // 56px north (outside 46px circle, inside 68px sector)
  sweepPack.attackers.set('second', 'leader');
  assert.equal(sweepPack.skill(), 'whirl-sweep');
});

test('charge and rearTeleport directional skills align impact facing from their landing point toward target', () => {
  const directionalSector = { kind: 'sector' as const, radiusPx: 48, angleDeg: 90, backSlackPx: 4 };
  const withDirectionalCue = (base: SkillAction): SkillAction => ({
    ...base,
    events: base.events.map(event =>
      event.kind === 'units'
        ? { ...event, cues: event.cues.map((cue, index) => index === 0 ? { ...cue, areaShape: directionalSector } : cue) }
        : event,
    ),
  });

  // Charge forced to land north of target (392, 56): both stale 'west' and start-to-target 'east' would miss;
  // only landing-to-target 'south' hits, matching CombatController.
  const chargeFixture = fixture('shield-bash');
  chargeFixture.skills[0].action = withDirectionalCue(battle.skills['shield-bash'].companion!.action!);
  chargeFixture.actor.position = { x: 320, y: 80 };
  chargeFixture.actor.facing = 'west';
  chargeFixture.enemy.position = { x: 392, y: 80 };
  chargeFixture.bosses.add(chargeFixture.enemy.id);
  const northLandingOnly = (point: { x: number; y: number }) => point.x < 368 || point.y <= 56;
  Object.assign(chargeFixture.port, { canPlaceBody: northLandingOnly });
  assert.equal(chargeFixture.skill(), 'shield-bash');
  assert.deepEqual(
    runSkillUnitsOnce(chargeFixture, 0, chargeFixture.enemy.id, 3, { canPlaceBody: northLandingOnly }),
    [chargeFixture.enemy.id],
  );
  assert.equal(chargeFixture.actor.position.x, 392);
  assert.equal(chargeFixture.actor.position.y, 56);

  // Rear teleport lands behind west-facing enemy (east of enemy at x=408): pre-teleport 'east' points away from enemy;
  // only post-teleport facing 'west' hits, matching CombatController.
  const rearFixture = fixture('dark-attack');
  rearFixture.skills[0].action = withDirectionalCue(battle.skills['dark-attack'].companion!.action!);
  rearFixture.actor.position = { x: 320, y: 80 };
  rearFixture.actor.facing = 'east';
  rearFixture.enemy.position = { x: 392, y: 80 };
  rearFixture.enemy.facing = 'west';
  rearFixture.bosses.add(rearFixture.enemy.id);
  Object.assign(rearFixture.port, { canPlaceBody: () => true });
  assert.equal(rearFixture.skill(), 'dark-attack');
  assert.deepEqual(
    runSkillUnitsOnce(rearFixture, 0, rearFixture.enemy.id, 8, { canPlaceBody: () => true }),
    [rearFixture.enemy.id],
  );
  assert.ok(rearFixture.actor.position.x > rearFixture.enemy.position.x);
  assert.equal(rearFixture.actor.facing, 'west');
});

test('non-targeted directional skills keep actor.facing without turning, and zero-distance targeted casts match CombatController', () => {
  // Real requiresTarget:false Lancer skills remain selectable regardless of facing
  for (const skillId of ['spin-storm', 'sovereign-pierce'] as const) {
    const h = fixture(skillId);
    h.actor.position = { x: 100, y: 100 };
    h.actor.facing = 'south';
    h.enemy.position = { x: 100, y: 48 };
    h.bosses.add(h.enemy.id);
    assert.equal(h.skill(), skillId, `${skillId} (requiresTarget:false) should remain unaffected`);
  }

  // Synthetic requiresTarget:false directional line skill must NOT turn to face enemy or aim-assist toward enemy
  const noTarget = fixture('dragon-pierce');
  noTarget.skills[0].action = { ...battle.skills['dragon-pierce'].action!, requiresTarget: false };
  noTarget.actor.position = { x: 100, y: 100 };
  noTarget.actor.facing = 'south';
  noTarget.enemy.position = { x: 100, y: 48 }; // north of south-facing caster
  noTarget.bosses.add(noTarget.enemy.id);
  assert.deepEqual(runSkillUnitsOnce(noTarget, 0, noTarget.enemy.id, 5), []);
  assert.equal(noTarget.skill(), undefined, 'requiresTarget:false directional skill must not turn toward target behind actor.facing');

  // Diagonal enemy in front of south-facing caster has no selected target in CombatController (no diagonal aim-assist)
  noTarget.enemy.position = { x: 130, y: 130 };
  assert.deepEqual(runSkillUnitsOnce(noTarget, 0, noTarget.enemy.id, 5), []);
  assert.equal(noTarget.skill(), undefined, 'requiresTarget:false directional skill must not use selected target diagonal aim-assist');

  // Enemy straight south (aligned with actor.facing) is hit and selected
  noTarget.enemy.position = { x: 100, y: 148 };
  assert.deepEqual(runSkillUnitsOnce(noTarget, 0, noTarget.enemy.id, 5), [noTarget.enemy.id]);
  assert.equal(noTarget.skill(), 'dragon-pierce');

  // Zero-distance targeted directional skill: CombatController calls faceTarget(pos, pos) -> 'south'
  const zeroDistSouth = fixture('dragon-pierce');
  zeroDistSouth.actor.position = { x: 100, y: 100 };
  zeroDistSouth.actor.facing = 'north';
  zeroDistSouth.enemy.position = { x: 100, y: 100 };
  zeroDistSouth.second.position = { x: 100, y: 144 }; // south
  zeroDistSouth.attackers.set('second', 'leader');
  assert.deepEqual(runSkillUnitsOnce(zeroDistSouth, 0, zeroDistSouth.enemy.id, 5), ['enemy', 'second']);
  zeroDistSouth.actor.facing = 'north';
  assert.equal(zeroDistSouth.skill(), 'dragon-pierce');

  const zeroDistNorth = fixture('dragon-pierce');
  zeroDistNorth.actor.position = { x: 100, y: 100 };
  zeroDistNorth.actor.facing = 'north';
  zeroDistNorth.enemy.position = { x: 100, y: 100 };
  zeroDistNorth.second.position = { x: 100, y: 56 }; // north: missed by faceTarget(pos, pos)='south'
  zeroDistNorth.attackers.set('second', 'leader');
  assert.deepEqual(runSkillUnitsOnce(zeroDistNorth, 0, zeroDistNorth.enemy.id, 5), ['enemy']);
  zeroDistNorth.actor.facing = 'north';
  assert.equal(zeroDistNorth.skill(), undefined);
});
