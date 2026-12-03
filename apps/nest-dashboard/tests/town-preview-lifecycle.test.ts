import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Mesh, MeshBasicMaterial, Scene, Texture } from 'three';
import { disposeTownGraphics } from '../src/interactive-town/lifecycle.js';

test('reset releases shared scene resources once and releases the GPU context last', () => {
  const scene = new Scene();
  const geometry = new BoxGeometry();
  const texture = new Texture();
  const material = new MeshBasicMaterial({ map: texture });
  scene.add(new Mesh(geometry, material), new Mesh(geometry, material));
  const disposed: string[] = [];
  geometry.addEventListener('dispose', () => disposed.push('geometry'));
  material.addEventListener('dispose', () => disposed.push('material'));
  texture.addEventListener('dispose', () => disposed.push('texture'));
  const composer = { passes: [{ dispose: () => disposed.push('pass') }], dispose: () => disposed.push('composer') };
  const renderer = { dispose: () => disposed.push('renderer'), forceContextLoss: () => disposed.push('context') };
  disposeTownGraphics(scene, composer, renderer);
  for (const resource of ['geometry', 'material', 'texture', 'pass', 'composer', 'renderer', 'context']) {
    assert.equal(disposed.filter((item) => item === resource).length, 1, resource);
  }
  assert.equal(disposed.at(-1), 'context');
});
