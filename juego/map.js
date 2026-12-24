// Dungeon Crawler Carl — mapa: zonas, puertas, elementos y enemigos.
// Datos estáticos, sin llamadas de red. El motor (juego/game.js) los
// interpreta con el esquema: ZONES: [{ id, name, xMin, xMax, zMin, zMax,
// safe, floor: [color1, color2] }]; DOORS: huecos en el borde (edge) de
// la zona, entre from..to a lo largo del borde. DOOR_RECTS y los huecos
// de muro se derivan en game.js, no se escriben a mano aquí.
// ELEMENTS: [{ kind: 'crate'|'pillar'|'table', x, z, hw, hd }], obstáculos
// con centro x/z y medio ancho/fondo hw/hd. SPAWNS: [{ zone, type, x, z }],
// enemigos que aparecen la primera vez que se entra en la zona (type es una
// clave de ENEMY_TYPES). NPC, jefes, barreras y apariciones de guion siguen
// en game.js.
//
// Editable con editor/ (pestaña «Mapa»): descarga «map.js» desde el
// editor y sustituye este archivo. Sin guardado automático en disco.

// --- Mapa: 7 rects, puertas como huecos en el muro ---
export const ZONES = [
  { id: 'entrada', name: 'Entrada', xMin: -9, xMax: -3, zMin: -3, zMax: 3, safe: false, floor: ['#5d6b52', '#4b5842'] },
  { id: 'gremio', name: 'Gremio Tutorial', xMin: -3, xMax: 3, zMin: -3.5, zMax: 3.5, safe: false, floor: ['#6b5d52', '#584a42'] },
  { id: 'pasillo', name: 'Pasillo', xMin: 3, xMax: 11, zMin: -1.25, zMax: 1.25, safe: false, floor: ['#4b5842', '#3e4a38'] },
  { id: 'sala', name: 'Sala de combate', xMin: 11, xMax: 17, zMin: -4, zMax: 4, safe: false, floor: ['#6b4a4a', '#573e3e'] },
  { id: 'taller', name: 'Taller goblin', xMin: 11, xMax: 17, zMin: 4, zMax: 8, safe: false, floor: ['#6b6a52', '#57543e'] },
  { id: 'cafeteria', name: 'Restaurante de comida rápida segura', xMin: 3, xMax: 11, zMin: 1.25, zMax: 6.5, safe: true, floor: ['#6b5d4a', '#584c3c'] },
  { id: 'refugio', name: 'Refugio Meadow Lark', xMin: -9, xMax: -3, zMin: 3, zMax: 7.5, safe: true, floor: ['#4a6b5d', '#3d584c'] },
  { id: 'acaparadora', name: 'Sala oscura de la Acaparadora', xMin: 3, xMax: 11, zMin: 6.5, zMax: 11.5, safe: false, floor: ['#33262a', '#241a1e'] },
  // Paso E (§11): gimnasio de The Juicer, al norte de la entrada, antes de la escalera.
  { id: 'gimnasio', name: 'Gimnasio de The Juicer', xMin: -9, xMax: -3, zMin: -7, zMax: -3, safe: false, floor: ['#6b5a3a', '#57452e'] },
  // Paso F (§12): arena de la Bola de Jabalíes, al norte del gimnasio,
  // tras la puerta de la escalera (meadowlarkEvacuated + juicerDefeated).
  { id: 'arena', name: 'Guarida de la Bola de Jabalíes', xMin: -9, xMax: -3, zMin: -11, zMax: -7, safe: false, floor: ['#5a4a3a', '#4a3a2e'] },
];
// door: hueco en el borde (edge) de la zona, entre from..to a lo largo del borde.
export const DOORS = [
  { zone: 'entrada', edge: 'east', from: -0.8, to: 0.8 },
  { zone: 'gremio', edge: 'west', from: -0.8, to: 0.8 },
  { zone: 'gremio', edge: 'east', from: -0.8, to: 0.8 },
  { zone: 'pasillo', edge: 'west', from: -0.8, to: 0.8 },
  { zone: 'pasillo', edge: 'east', from: -0.8, to: 0.8 },
  { zone: 'pasillo', edge: 'south', from: 6, to: 8 },
  { zone: 'sala', edge: 'west', from: -0.8, to: 0.8 },
  { zone: 'sala', edge: 'south', from: 13, to: 15 },
  { zone: 'taller', edge: 'north', from: 13, to: 15 },
  { zone: 'cafeteria', edge: 'north', from: 6, to: 8 },
  { zone: 'entrada', edge: 'south', from: -6, to: -4 },
  { zone: 'refugio', edge: 'north', from: -6, to: -4 },
  { zone: 'cafeteria', edge: 'south', from: 6, to: 8 },
  { zone: 'acaparadora', edge: 'north', from: 6, to: 8 },
  { zone: 'entrada', edge: 'north', from: -6, to: -4 },
  { zone: 'gimnasio', edge: 'south', from: -6, to: -4 },
  { zone: 'gimnasio', edge: 'north', from: -6, to: -4 },
  { zone: 'arena', edge: 'south', from: -6, to: -4 },
];
// Obstáculos: cajas, pilares y mesas (el orden es el de creación).
export const ELEMENTS = [
  { kind: 'crate', x: -7.5, z: -2, hw: 0.4, hd: 0.4 },
  { kind: 'crate', x: -4.5, z: 2, hw: 0.4, hd: 0.4 },
  { kind: 'pillar', x: 0, z: -2.5, hw: 0.4, hd: 0.4 },
  { kind: 'crate', x: 2, z: 2.4, hw: 0.4, hd: 0.4 },
  { kind: 'crate', x: 14, z: -2.5, hw: 0.45, hd: 0.45 },
  { kind: 'crate', x: 16, z: 2.5, hw: 0.45, hd: 0.45 },
  { kind: 'table', x: 13, z: 6, hw: 0.5, hd: 0.35 },
  { kind: 'crate', x: 15.5, z: 6.5, hw: 0.4, hd: 0.4 },
  { kind: 'table', x: 6, z: 4, hw: 0.6, hd: 0.4 },
  { kind: 'crate', x: 9, z: 4.5, hw: 0.4, hd: 0.4 },
  { kind: 'table', x: -6, z: 6, hw: 0.6, hd: 0.4 },
  { kind: 'crate', x: -7.5, z: 4.5, hw: 0.4, hd: 0.4 },
  // Montones de basura de la Acaparadora (cajas reutilizadas como obstáculo).
  { kind: 'crate', x: 4.5, z: 10, hw: 0.45, hd: 0.45 },
  { kind: 'crate', x: 9.5, z: 10, hw: 0.45, hd: 0.45 },
];
// Enemigos por zona. La entrada queda vacía a propósito: el primer goblin
// está en el pasillo, se llega sin cruzar ninguna puerta bloqueada.
export const SPAWNS = [
  { zone: 'pasillo', type: 'goblin', x: 8, z: 0 },
  { zone: 'sala', type: 'flame', x: 14, z: 0 },
  { zone: 'sala', type: 'goblin', x: 13, z: -2 },
  { zone: 'sala', type: 'goblin', x: 15, z: 2 },
  { zone: 'taller', type: 'explosive', x: 13, z: 6 },
  { zone: 'taller', type: 'goblin', x: 15.5, z: 6.5 },
];
