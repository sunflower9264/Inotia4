import test from 'node:test';
import assert from 'node:assert/strict';
import type { CharacterVisual } from '../src/rendering/characters.ts';
import { applyCharacterStealth, setCharacterStealth } from '../src/rendering/character-stealth.ts';

const layer = (alpha = 1) => ({ alpha, setAlpha(value: number) { this.alpha = value; return this; } });

test('stealth multiplies body opacity, preserves death fades and restores original layer opacity', () => {
  const first = layer(0.8), second = layer(), container = { alpha: 0.3 };
  const character = { layers: [first, second], container } as unknown as CharacterVisual;
  setCharacterStealth(character, true);
  assert.deepEqual([first.alpha, second.alpha, container.alpha], [0.4, 0.5, 0.3]);
  setCharacterStealth(character, true);
  assert.deepEqual([first.alpha, second.alpha], [0.4, 0.5]);
  setCharacterStealth(character, false);
  assert.deepEqual([first.alpha, second.alpha, container.alpha], [0.8, 1, 0.3]);
});

test('replacement animation layers inherit stealth without changing another character', () => {
  const character = { layers: [layer()] } as unknown as CharacterVisual;
  const other = { layers: [layer(0.7)] } as unknown as CharacterVisual;
  setCharacterStealth(character, true);
  character.layers = [layer()] as unknown as CharacterVisual['layers'];
  applyCharacterStealth(character);
  applyCharacterStealth(other);
  assert.equal(character.layers[0].alpha, 0.5);
  assert.equal(other.layers[0].alpha, 0.7);
  setCharacterStealth(character, false);
  assert.equal(character.layers[0].alpha, 1);
});

test('reused sprite layer restores its original alpha when applied to a non-stealthed character', () => {
  const reused = layer(0.8);
  const stealthed = { layers: [reused] } as unknown as CharacterVisual;
  const visible = { layers: [reused] } as unknown as CharacterVisual;
  setCharacterStealth(stealthed, true);
  assert.equal(reused.alpha, 0.4);
  applyCharacterStealth(visible);
  assert.equal(reused.alpha, 0.8);
});
