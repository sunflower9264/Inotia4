import type { Bag } from '../domain/bag.ts';
import { equipmentLevel, type ChaosTier } from '../domain/chaos-equipment.ts';
import { DEFAULT_EQUIPMENT_GRADE, THOUSANDTHS_PER_PERCENT, enhancementBonus, equipmentPower, type CharacterStatsCatalog, type EquipmentNumbers, type Modifier } from '../domain/character-stats.ts';
import { equipmentModifierTotals } from '../domain/equipment-modifiers.ts';
import type { ItemDefinition, ItemInstance } from '../domain/items.ts';
import type { ShopCatalog } from '../domain/shop.ts';
import type { DescriptionTextPart } from '../domain/description-text.ts';
import { equipmentColor, equipmentGrade } from './item-name-color.ts';
import { TEXT_COLORS } from './text-style.ts';

const GEM_MODIFIER_COLOR = TEXT_COLORS.gemModifier;
const EQUIPMENT_MODIFIER_COLOR = '#7878ff';
const DESCRIPTION_COLOR = '#00b4ff';
const COMPARISON_INCREASE_COLOR = '#00ff00';
const COMPARISON_DECREASE_COLOR = '#ff0000';

export interface EquipmentComparison {
  numbers: { label: string; delta: number }[];
  attributes: { label: string; change: 'changed' | 'added' | 'missing'; delta?: number; percent: boolean }[];
  traits: { text: string; change: 'added' | 'missing' }[];
}

export interface EquipmentComparisonSide {
  item: ItemDefinition;
  entry: ItemInstance;
  numbers?: EquipmentNumbers;
}

export interface EquipmentComparisonOption {
  current?: EquipmentComparisonSide;
}

export type ItemDescriptionRow = { parts: DescriptionTextPart[] };
interface ItemDescriptionBody {
  title: string;
  color?: string;
  rows: ItemDescriptionRow[];
}

function modifierValueText(value: number, percent: boolean): string {
  return percent ? `${(value / THOUSANDTHS_PER_PERCENT).toFixed(1)}%` : String(value);
}

function signedModifierText(value: number, percent: boolean): string {
  const text = modifierValueText(value, percent);
  return value > 0 ? `+${text}` : text;
}

function equipmentAttributeLines(catalog: CharacterStatsCatalog, entry: ItemInstance,
  standaloneGem = false, gemNames?: (string | undefined)[]): DescriptionTextPart[] {
  const result: DescriptionTextPart[] = [];
  const add = (modifiers: Modifier[], color: string) => {
    for (const modifier of modifiers) {
      const descriptor = catalog.modifiers[modifier.stat];
      const value = modifierValueText(modifier.value, descriptor.percent);
      if (result.length) result.push({text:'\n'});
      result.push({text:`${descriptor.label}: ${value}`, color});
    }
  };
  if (standaloneGem) {
    add(entry.numbers?.modifiers ?? [], GEM_MODIFIER_COLOR);
    return result;
  }
  add(entry.numbers?.modifiers ?? [], EQUIPMENT_MODIFIER_COLOR);
  const gems = entry.numbers?.gemModifiers ?? [];
  if ((entry.gems?.length ?? 0) !== gems.length) {
    if (result.length) result.push({text:'\n'});
    result.push({text:'宝石数据不完整', color:TEXT_COLORS.danger});
    return result;
  }
  if (!gems.length) return result;
  if (result.length) result.push({text:'\n'});
  result.push({text:'镶嵌效果', color:TEXT_COLORS.white});
  gems.forEach((modifier, index) => {
    const descriptor = catalog.modifiers[modifier.stat];
    const signed = signedModifierText(modifier.value, descriptor.percent);
    const name = gemNames?.[index];
    result.push({text:'\n'});
    result.push({text:`${name ? `${name}：` : ''}${descriptor.label} ${signed}`, color:GEM_MODIFIER_COLOR});
  });
  return result;
}

function traitLines(item: ItemDefinition | undefined): string[] {
  return (item?.equipment?.description?.classAttributes ?? [])
    .flatMap(part => part.text.split('\n'))
    .filter(line => line.trim().length > 0);
}

export function compareEquipment(catalog: CharacterStatsCatalog, viewed: EquipmentComparisonSide,
  current?: EquipmentComparisonSide): EquipmentComparison {
  const powerOf = (side: EquipmentComparisonSide | undefined) => {
    if (!side) return { attack: 0, magicAttack: 0, defense: 0 };
    const numbers = side.numbers ?? catalog.equipment[side.entry.item];
    return numbers ? equipmentPower(numbers, side.entry) : { attack: 0, magicAttack: 0, defense: 0 };
  };
  const viewedPower = powerOf(viewed), currentPower = powerOf(current);
  const powerLabels = [
    ['attack', '物理攻击'],
    ['magicAttack', '魔法攻击'],
    ['defense', '防御力'],
  ] as const;
  const numbers = powerLabels.flatMap(([key, label]) => {
    const delta = viewedPower[key] - currentPower[key];
    return delta === 0 ? [] : [{ label, delta }];
  });

  const viewedTotals = equipmentModifierTotals([viewed.entry]);
  const currentTotals = current ? equipmentModifierTotals([current.entry]) : undefined;
  const viewedStats = [...viewedTotals].filter(([, value]) => value !== 0);
  const viewedKeys = new Set(viewedStats.map(([stat]) => stat));
  const descriptorFor = (stat: string) => catalog.modifiers[stat] ?? { label: stat, percent: false };
  const attributes: EquipmentComparison['attributes'] = [];
  for (const [stat, value] of viewedStats) {
    const descriptor = descriptorFor(stat);
    const otherValue = currentTotals?.get(stat) ?? 0;
    if (otherValue === 0) {
      attributes.push({ label: descriptor.label, change: 'added', percent: descriptor.percent });
      continue;
    }
    const delta = value - otherValue;
    if (delta !== 0) attributes.push({ label: descriptor.label, change: 'changed', delta, percent: descriptor.percent });
  }
  for (const [stat, value] of currentTotals ?? []) {
    if (value === 0 || viewedKeys.has(stat)) continue;
    const descriptor = descriptorFor(stat);
    attributes.push({ label: descriptor.label, change: 'missing', percent: descriptor.percent });
  }

  const viewedTraits = traitLines(viewed.item), currentTraits = traitLines(current?.item);
  const viewedTraitSet = new Set(viewedTraits), currentTraitSet = new Set(currentTraits);
  const traits: EquipmentComparison['traits'] = [];
  const seenTraits = new Set<string>();
  for (const text of viewedTraits) {
    if (currentTraitSet.has(text) || seenTraits.has(text)) continue;
    seenTraits.add(text);
    traits.push({ text, change: 'added' });
  }
  for (const text of currentTraits) {
    if (viewedTraitSet.has(text) || seenTraits.has(text)) continue;
    seenTraits.add(text);
    traits.push({ text, change: 'missing' });
  }
  return { numbers, attributes, traits };
}

function comparisonParts(catalog: CharacterStatsCatalog, item: ItemDefinition, entry: ItemInstance,
  numbers: EquipmentNumbers | undefined, option: EquipmentComparisonOption): DescriptionTextPart[] | undefined {
  const comparison = compareEquipment(catalog, { item, entry, numbers }, option.current);
  if (!comparison.numbers.length && !comparison.attributes.length && !comparison.traits.length) return undefined;
  const parts: DescriptionTextPart[] = [{ text: '与当前装备对比', color: TEXT_COLORS.primary }];
  const addLine = (...runs: DescriptionTextPart[]) => {
    parts.push({ text: '\n' }, ...runs);
  };
  for (const { label, delta } of comparison.numbers) {
    addLine(
      { text: `${label} `, color: TEXT_COLORS.white },
      { text: signedModifierText(delta, false), color: delta > 0 ? COMPARISON_INCREASE_COLOR : COMPARISON_DECREASE_COLOR },
    );
  }
  for (const attribute of comparison.attributes) {
    if (attribute.change === 'changed') {
      const delta = attribute.delta!;
      addLine(
        { text: `${attribute.label} `, color: TEXT_COLORS.white },
        { text: signedModifierText(delta, attribute.percent), color: delta > 0 ? COMPARISON_INCREASE_COLOR : COMPARISON_DECREASE_COLOR },
      );
    } else {
      const added = attribute.change === 'added';
      addLine({ text: `${added ? '+' : '-'}${attribute.label}`, color: added ? COMPARISON_INCREASE_COLOR : COMPARISON_DECREASE_COLOR });
    }
  }
  for (const trait of comparison.traits) {
    const added = trait.change === 'added';
    addLine({ text: `${added ? '+' : '-'}${trait.text}`, color: added ? COMPARISON_INCREASE_COLOR : COMPARISON_DECREASE_COLOR });
  }
  return parts;
}

export function equipmentComparisonTarget(bag: Bag, ownerId: string,
  member: { classId: string; level: number } | undefined, entry: ItemInstance,
  item: ItemDefinition): EquipmentComparisonOption | undefined {
  if (!member || !item.equipment) return undefined;
  const equipment = bag.equipmentFor(ownerId);
  if (Object.values(equipment).includes(entry.id)) return undefined;
  const slots = bag.equippableSlotsFor(entry, ownerId, member.classId, member.level);
  if (!slots.length) return undefined;
  const slot = slots.find(candidate => !equipment[candidate]) ?? slots[0]!;
  const currentId = equipment[slot];
  if (!currentId) return { current: undefined };
  const current = bag.get(currentId);
  if (!current) return undefined;
  return { current: { item: bag.catalog.items[current.item], entry: current } };
}

export function itemDescriptionBody(options: {
  item: ItemDefinition;
  entry: ItemInstance;
  numbers: EquipmentNumbers | undefined;
  catalog: CharacterStatsCatalog;
  grades: ShopCatalog['grades'];
  member?: { classId: string; level: number };
  classNames?: Record<string, string>;
  gemNames?: (string | undefined)[];
  skill?: { name: string; className: string };
  concealed?: boolean;
  chaosTier?: ChaosTier;
  comparison?: EquipmentComparisonOption;
}): ItemDescriptionBody {
  const {item, entry, numbers, catalog, grades, member, classNames, gemNames, skill} = options;
  if (options.concealed) return {title:`${item.typeName}（未鉴定）`, color:TEXT_COLORS.muted, rows:[]};
  const equipment = item.equipment, grade = equipmentGrade(entry.numbers, numbers);
  const prefix = equipment && grade !== DEFAULT_EQUIPMENT_GRADE ? item.priceKind === 'weapon' ? grades[grade]?.name : grades[grade]?.armorName ?? grades[grade]?.name : '';
  const title = `${prefix ? prefix + ' ' : ''}${item.name}${equipment && entry.enhancement ? '+' + entry.enhancement : ''}`;
  const color = equipment ? equipmentColor(entry.numbers, numbers, grades, options.chaosTier) : undefined;
  const parts: DescriptionTextPart[] = [];
  if(entry.locked)parts.push({text:'已锁定\n',color:TEXT_COLORS.primary});
  if (equipment) {
    const typeName = equipment.twoHanded ? '双手武器' : item.typeName;
    parts.push({text:typeName, color:member && !equipment.classes.includes(member.classId) ? TEXT_COLORS.requirementUnmet : TEXT_COLORS.white},
      {text:'\n等级 '}, {text:String(equipmentLevel(item,entry)), color:member && member.level < equipmentLevel(item,entry) ? TEXT_COLORS.requirementUnmet : TEXT_COLORS.white});
    if (classNames) {
      const all = Object.keys(classNames);
      const universal = all.length > 0 && equipment.classes.length === all.length
        && all.every(id => equipment.classes.includes(id));
      parts.push({text:`\n适合职业：${universal ? '全部职业' : equipment.classes.map(id => classNames[id] ?? id).join('、')}`});
    }
    if (equipment.description?.showEnhancementUses ?? (item.priceKind === 'weapon' || item.priceKind === 'armor'))
      parts.push({text:`\n强化耐久度 ${entry.numbers?.enhancementUses ?? 0}`});
    parts.push({text:`\n宝石孔数量 ${entry.numbers?.sockets ?? 0}`});
    if (equipment.description?.attackSpeed) parts.push({text:`\n${equipment.description.attackSpeed}`});
    if (numbers) {
      const power = equipmentPower(numbers, entry);
      if (item.priceKind === 'weapon') parts.push({text:`\n\n物理攻击 ${power.attack}\n魔法攻击 ${power.magicAttack}`});
      else if (item.priceKind === 'armor') parts.push({text:`\n\n防御力 ${power.defense}`});
    }
    if (entry.enhancement > 0 && entry.numbers?.enhancementRule) {
      const stat = item.priceKind === 'weapon' ? '攻击' : item.priceKind === 'armor' ? '防御' : undefined;
      if (stat) parts.push({text:`\n强化效果：+${entry.enhancement}（${stat} +${enhancementBonus(entry)}）`});
    }
    if (equipment.description?.classAttributes.length)
      parts.push({text:'\n'}, ...equipment.description.classAttributes);
  }
  const attributes = equipmentAttributeLines(catalog, entry, item.use?.kind === 'socket', gemNames);
  if (attributes.length) {
    if (parts.length) parts.push({text:'\n\n'});
    parts.push(...attributes);
  }
  if (options.comparison) {
    const comparison = comparisonParts(catalog, item, entry, numbers, options.comparison);
    if (comparison) {
      if (parts.length) parts.push({text:'\n\n'});
      parts.push(...comparison);
    }
  }
  if (skill) {
    if (parts.length) parts.push({text:'\n'});
    parts.push({text:`${skill.name}(${skill.className})`});
  }
  const description = item.descriptionParts ?? (item.description ? [{text:item.description, color:DESCRIPTION_COLOR}] : []);
  if (description.length) {
    if (parts.length) parts.push({text:'\n\n'});
    parts.push(...description);
  }
  return {title, color, rows:parts.length ? [{parts}] : []};
}
