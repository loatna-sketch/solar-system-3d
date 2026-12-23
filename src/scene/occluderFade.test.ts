import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FADED_OPACITY, hidesTarget, setFaded } from './occluderFade';

describe('hidesTarget', () => {
  const target = new THREE.Vector3(0, 0, 0);
  const eye = new THREE.Vector3(10, 0, 0);
  const sphere = (x: number, y: number, radius = 1) => ({ center: new THREE.Vector3(x, y, 0), radius });

  it.each([
    ['zwischen Auge und Ziel', sphere(5, 0), true],
    ['Ziel in der Kugel', sphere(-0.5, 0), true],
    ['Auge in der Kugel', sphere(10.5, 0), true],
    ['hinter dem Ziel', sphere(-2, 0), false],
    ['knapp hinter dem Ziel, Rand zählt nicht', sphere(-1.05, 0), false],
    ['hinter dem Auge', sphere(12, 0), false],
    ['neben der Sichtlinie', sphere(5, 1.5), false],
    ['ausgeblendeter Körper (Radius 0)', sphere(5, 0, 0), false],
  ])('%s', (_name, s, expected) => {
    expect(hidesTarget(eye, target, 0.1, s)).toBe(expected);
  });

  it('rechnet den Rand um die Sonde mit', () => {
    expect(hidesTarget(eye, target, 0.1, sphere(5, 1.05))).toBe(true);
    expect(hidesTarget(eye, target, 0, sphere(5, 1.05))).toBe(false);
  });
});

describe('setFaded', () => {
  it('blendet aus und stellt den Grundzustand wieder her', () => {
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1), material);
    setFaded(mesh, true);
    expect([material.opacity, material.transparent, material.depthWrite]).toEqual([FADED_OPACITY, true, false]);
    setFaded(mesh, false);
    expect([material.opacity, material.transparent, material.depthWrite]).toEqual([1, false, true]);
  });

  it('lässt transparente Ringe transparent', () => {
    const material = new THREE.MeshStandardMaterial({ transparent: true });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(1, 2), material);
    setFaded(mesh, true, true);
    setFaded(mesh, false, true);
    expect([material.opacity, material.transparent]).toEqual([1, true]);
  });
});
