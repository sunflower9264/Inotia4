import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { itemDescriptionBody, type EquipmentComparisonOption } from '../src/ui/item-detail-lines.ts';
import { itemNameColor } from '../src/ui/item-name-color.ts';
import { plainDescription } from '../src/domain/description-text.ts';
import { layoutDescriptionText } from '../src/ui/description-text-layout.ts';
import type { ItemCatalog, ItemInstance } from '../src/domain/items.ts';
import type { CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ChaosTier } from '../src/domain/chaos-equipment.ts';
import { parseItemCatalog, parseShops, parseCharacterStats } from '../src/application/content-validation.ts';

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(new URL(`../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
const items = read<ItemCatalog>('items'), stats = read<CharacterStatsCatalog>('character-stats'), shops = parseShops(read('shops'));
const keyOf = (name: string) => Object.entries(items.items).find(([, value]) => value.name === name)![0];
const entry = (name:string, grade=7):ItemInstance => ({id:'instance',item:keyOf(name),quantity:1,enhancement:3,gems:[],
  numbers:{modifiers:[],gemModifiers:[],magicPercent:20,sockets:3,enhancementUses:7,grade,baseAttack:300,baseDefense:50}});
const describe = (value:ItemInstance, member?:{classId:string;level:number}, concealed=false, classNames?:Record<string,string>, chaosTier?:ChaosTier, comparison?:EquipmentComparisonOption) => itemDescriptionBody({
  item:items.items[value.item],entry:value,numbers:stats.equipment[value.item],catalog:stats,grades:shops.grades,member,classNames,
  gemNames:value.gems.map(id=>items.items[id]?.name),concealed,chaosTier,comparison});
const partsOf = (body:ReturnType<typeof describe>) => (body.rows[0] as {parts:{text:string;color?:string}[]}).parts;
const compared = (viewed:ItemInstance, current?:ItemInstance, member={classId:'warrior',level:105}) =>
  describe(viewed,member,false,undefined,undefined,{current:current?{item:items.items[current.item],entry:current}:undefined});
const classNames = Object.fromEntries((read<{classes:{id:string;name:string}[]}>('story-classes').classes).map(value => [value.id, value.name]));
const bodyText = (body:ReturnType<typeof describe>) => body.rows.map(row=>typeof row==='string'?row:plainDescription(row.parts)).join('\n');

test('weapon descriptions use native type, durability, speed and separate attack lines',()=>{
  const value=entry('短剑'),body=describe(value,{classId:'dark-knight',level:105});
  assert.equal(body.title,'钢铁 短剑+3');assert.equal(body.color,'#00b4ff');
  assert.equal(bodyText(body),`短剑\n等级 ${items.items[value.item].level}\n强化耐久度 7\n宝石孔数量 3\n快\n\n物理攻击 300\n魔法攻击 60`);
});

test('equipment details list the suitable classes and collapse the full roster',()=>{
  const dagger=describe(entry('短剑'),{classId:'dark-knight',level:105},false,classNames);
  assert(bodyText(dagger).includes('适合职业：黑暗骑士、忍者、祭司、狂战士'));
  const bow=describe(entry('基础弓'),{classId:'warrior',level:105},false,classNames);
  assert(bodyText(bow).includes('适合职业：暗影猎手'));
  assert(bodyText(bow).startsWith('双手武器\n'));
  assert(bodyText(describe(entry('双手剑'))).startsWith('双手武器\n'));
  const armor=describe(entry('皮甲'),{classId:'warrior',level:105},false,classNames);
  assert(bodyText(armor).includes('适合职业：全部职业'));
});

test('armor uses its own grade prefix and only native armor class attributes',()=>{
  const leather=describe(entry('皮甲'),{classId:'dark-knight',level:105});
  assert.equal(leather.title,'高级 皮甲+3');
  assert(bodyText(leather).includes('防御力 50\n暴击率: 10.0%\n左手攻击概率: 5.0%'));
  assert(!bodyText(leather).includes('物理攻击'));
  const cloth=Object.entries(items.items).find(([,item])=>item.typeName==='布甲')![0];
  const value=entry('短剑');value.item=cloth;
  assert(bodyText(describe(value)).includes('魔法攻击增加率: 12.0%'));
  const accessory=Object.entries(items.items).find(([,item])=>item.typeName==='项链')![0];value.item=accessory;
  assert(!bodyText(describe(value)).includes('强化耐久度'));
});

test('native condition colors use the viewed member and retain modifier and introduction colors',()=>{
  const value=entry('短剑');
  const restricted=Object.entries(items.items).find(([,item])=>item.equipment&&!item.equipment.classes.includes('priest'))!;
  value.item=restricted[0];value.numbers!.modifiers=[{stat:'strength',value:8}];value.gems=['novice-jewel'];value.numbers!.gemModifiers=[{stat:'intelligence',value:4}];
  const body=describe(value,{classId:'priest',level:0}),parts=(body.rows[0] as {parts:{text:string;color?:string}[]}).parts;
  assert.equal(parts[0].color,'#ff0000');assert.equal(parts.find(part=>part.text===String(items.items[value.item].level))!.color,'#ff0000');
  assert(parts.some(part=>part.text==='力量: 8'&&part.color==='#7878ff'));
  assert(parts.some(part=>part.text==='镶嵌效果'&&part.color==='#ffffff'));
  assert(parts.some(part=>part.text==='低级宝石：智力 +4'&&part.color==='#bf0000'));
  const potion=Object.entries(items.items).find(([,item])=>item.name==='恢复药水（小）')![0];
  const plain:ItemInstance={id:'potion',item:potion,quantity:4,enhancement:0,gems:[]};
  const description=describe(plain);
  assert.equal(bodyText(description),'恢复2400~3200的生命值。');
  assert.equal((description.rows[0] as {parts:{color?:string}[]}).parts[0].color,'#00b4ff');
});

test('equipment descriptions show the enhancement bonus and named gem effects',()=>{
  const value=entry('短剑');
  value.numbers!.enhancementRule={step:1,threshold:10,extra:1};
  value.gems=['novice-jewel'];
  value.numbers!.gemModifiers=[{stat:'strength',value:3}];
  const text=bodyText(describe(value));
  assert(text.includes('强化效果：+3（攻击 +3）'));
  assert(text.includes('镶嵌效果'));
  assert(text.includes('低级宝石：力量 +3'));
});

test('equipment descriptions guard incomplete gem data',()=>{
  const value=entry('短剑');value.gems=['novice-jewel'];
  assert(bodyText(describe(value)).includes('宝石数据不完整'));
});

test('all fifteen grades retain native colors, including unnamed rare and epic equipment',()=>{
  const colors=[undefined,'#4eff00','#00b4ff','#ffe600','#9c00ff'];
  for(let grade=0;grade<15;grade++){
    const body=describe(entry('短剑',grade));assert.equal(body.color,colors[shops.grades[grade].rarity]);
  }
  assert.equal(describe(entry('短剑',10)).title,'短剑+3');assert.equal(describe(entry('短剑',10)).color,'#ffe600');
  assert.equal(describe(entry('短剑',14)).color,'#9c00ff');
  assert.equal(itemNameColor(4,'chaos'),'#0000ff');assert.equal(itemNameColor(4,'epic-chaos'),'#ff6c00');
});

test('crafting preview takes the selected chaos tier instead of the current grade',()=>{
  const purple=entry('短剑',14);
  assert.equal(describe(purple).color,'#9c00ff');
  assert.equal(describe(purple,undefined,false,undefined,'chaos').color,'#0000ff');
  assert.equal(describe(purple,undefined,false,undefined,'epic-chaos').color,'#ff6c00');
  const normalChaos=entry('短剑');
  normalChaos.numbers!.chaos={tier:'chaos'} as NonNullable<ItemInstance['numbers']>['chaos'];
  assert.equal(describe(normalChaos).color,'#0000ff');
  assert.equal(describe(normalChaos,undefined,false,undefined,'epic-chaos').color,'#ff6c00');
});

test('concealed stock changes its title and hides values until purchase without rerolling',()=>{
  const value=entry('短剑'),before=structuredClone(value);
  assert.deepEqual(describe(value,undefined,true),{title:'短剑（未鉴定）',color:'#808080',rows:[]});
  assert.deepEqual(value,before);assert(bodyText(describe(value)).includes('强化耐久度 7'));
});

test('color runs keep the same measured Chinese and Unicode line breaks',()=>{
  const parts=[{text:'魔法',color:'#ff0000'},{text:'消耗😀\n下一等级',color:'#00b4ff'}];
  const lines=layoutDescriptionText(parts,3,text=>Array.from(text).length);
  assert.deepEqual(lines.map(line=>line.runs.map(run=>run.text).join('')),['魔法消','耗😀','下一等','级']);
  assert.deepEqual(lines[0].runs,[{text:'魔法',color:'#ff0000',x:0},{text:'消',color:'#00b4ff',x:2}]);
});

test('equipment comparison shows signed numeric and modifier deltas with increase and decrease colors',()=>{
  const viewed=entry('短剑'),current=entry('短剑');
  viewed.numbers={modifiers:[{stat:'strength',value:3},{stat:'vitality',value:3},{stat:'criticalRate',value:40},{stat:'evasionBonus',value:10}],
    gemModifiers:[{stat:'strength',value:2}],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:300,baseDefense:50};
  viewed.gems=['novice-jewel'];
  current.numbers={modifiers:[{stat:'strength',value:2},{stat:'vitality',value:3},{stat:'criticalRate',value:50},{stat:'hitBonus',value:20}],
    gemModifiers:[],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:288,baseDefense:55};
  const body=compared(viewed,current),parts=partsOf(body);
  assert.equal(bodyText(body).includes('与当前装备对比'),false,'对比区不再绘制标题');
  const next=(label:string)=>{const index=parts.findIndex(part=>part.text===label);assert.ok(index>=0,`缺少 ${label}`);return parts[index+1]!;};
  assert.deepEqual(parts.find(part=>part.text==='物理攻击 '),{text:'物理攻击 ',color:'#ffffff'});
  assert.deepEqual(next('物理攻击 '),{text:'+12',color:'#00ff00'});
  assert.deepEqual(next('防御力 '),{text:'-5',color:'#ff0000'});
  assert.equal(parts.some(part=>part.text==='魔法攻击 '),false,'相同魔法攻击不显示');
  assert.deepEqual(next('力量 '),{text:'+3',color:'#00ff00'});
  assert.deepEqual(next('暴击率 '),{text:'-1.0%',color:'#ff0000'});
  assert.deepEqual(parts.find(part=>part.text==='+回避率'),{text:'+回避率',color:'#00ff00'});
  assert.deepEqual(parts.find(part=>part.text==='-命中率'),{text:'-命中率',color:'#ff0000'});
  assert.equal(parts.some(part=>part.text==='体力 '),false,'相同属性不显示');
});

test('equipment comparison against an empty slot lists only green gains',()=>{
  const viewed=entry('短剑');
  viewed.numbers={modifiers:[{stat:'strength',value:4},{stat:'criticalRate',value:50}],gemModifiers:[],magicPercent:20,
    sockets:3,enhancementUses:7,grade:7,baseAttack:300,baseDefense:50};
  const body=compared(viewed),parts=partsOf(body);
  assert.equal(bodyText(body).includes('与当前装备对比'),false,'对比区不再绘制标题');
  assert.deepEqual(parts.find(part=>part.text==='物理攻击 '),{text:'物理攻击 ',color:'#ffffff'});
  assert.deepEqual(parts[parts.findIndex(part=>part.text==='物理攻击 ')+1],{text:'+300',color:'#00ff00'});
  assert.deepEqual(parts[parts.findIndex(part=>part.text==='魔法攻击 ')+1],{text:'+60',color:'#00ff00'});
  assert.deepEqual(parts[parts.findIndex(part=>part.text==='防御力 ')+1],{text:'+50',color:'#00ff00'});
  assert.deepEqual(parts.find(part=>part.text==='+力量'),{text:'+力量',color:'#00ff00'});
  assert.deepEqual(parts.find(part=>part.text==='+暴击率'),{text:'+暴击率',color:'#00ff00'});
  assert.equal(parts.some(part=>part.color==='#ff0000'),false);
});

test('equipment comparison lists trait line differences and stays hidden when nothing differs',()=>{
  const viewed=entry('皮甲'),current=entry('长袍');
  viewed.numbers={modifiers:[],gemModifiers:[],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:0,baseDefense:15};
  current.numbers={modifiers:[],gemModifiers:[],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:0,baseDefense:4};
  const parts=partsOf(compared(viewed,current));
  assert.deepEqual(parts.find(part=>part.text==='+暴击率: 10.0%'),{text:'+暴击率: 10.0%',color:'#00ff00'});
  assert.deepEqual(parts.find(part=>part.text==='+左手攻击概率: 5.0%'),{text:'+左手攻击概率: 5.0%',color:'#00ff00'});
  assert.deepEqual(parts.find(part=>part.text==='-魔法攻击增加率: 12.0%'),{text:'-魔法攻击增加率: 12.0%',color:'#ff0000'});

  const same=entry('皮甲');
  same.numbers=structuredClone(viewed.numbers);
  const hidden=compared(same,structuredClone(same));
  assert.equal(partsOf(hidden).some(part=>part.text==='物理攻击 '||part.text==='防御力 '),false,'完全相同不显示对比行');

  const shared=entry('皮甲'),other=entry('皮甲');
  shared.numbers={...structuredClone(viewed.numbers),modifiers:[{stat:'strength',value:2}]};
  other.numbers={...structuredClone(viewed.numbers),modifiers:[]};
  const sharedParts=partsOf(compared(shared,other));
  assert.deepEqual(sharedParts.find(part=>part.text==='+力量'),{text:'+力量',color:'#00ff00'},'词条差异仍显示对比行');
  assert.equal(bodyText(compared(shared,other)).includes('与当前装备对比'),false,'对比区不绘制标题');
  assert.equal(sharedParts.some(part=>part.text.startsWith('+暴击率')||part.text.startsWith('-暴击率')),false,'相同固有属性不显示');
});

test('equipment comparison counts gem modifiers together with native modifiers',()=>{
  const viewed=entry('短剑'),current=entry('短剑');
  viewed.gems=['novice-jewel'];
  viewed.numbers={modifiers:[],gemModifiers:[{stat:'criticalRate',value:50}],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:300,baseDefense:50};
  current.numbers={modifiers:[{stat:'criticalRate',value:30}],gemModifiers:[],magicPercent:0,sockets:3,enhancementUses:7,grade:7,baseAttack:300,baseDefense:50};
  const parts=partsOf(compared(viewed,current));
  assert.deepEqual(parts.find(part=>part.text==='暴击率 '),{text:'暴击率 ',color:'#ffffff'});
  assert.deepEqual(parts[parts.findIndex(part=>part.text==='暴击率 ')+1],{text:'+2.0%',color:'#00ff00'});
});

test('content validation rejects invalid native presentation colors and grades',()=>{
  const badItems=structuredClone(items);badItems.items[keyOf('短剑')].descriptionParts=[{text:'条件',color:'#not-rgb'}];
  assert.throws(()=>parseItemCatalog(badItems),/RGB/);
  const badStats=structuredClone(stats);badStats.equipment[keyOf('短剑')].defaultGrade=15;
  assert.throws(()=>parseCharacterStats(badStats),/品级/);
});
