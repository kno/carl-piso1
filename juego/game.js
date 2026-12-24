import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DIALOGS, SCENES } from './story.js?v=20261224g';
// map.js se pide siempre sin caché: al sustituirlo por uno exportado basta con
// recargar. Uno antiguo, sin ELEMENTS ni SPAWNS, vale con listas vacías.
const { ZONES, DOORS, ELEMENTS = [], SPAWNS = [] } = await import(`./map.js?t=${Date.now()}`);

// Motor del piso 1: mapa multi-zona, diálogo, inventario, XP, audiencia y
// guardado. Los diálogos están en story.js.

// --- Constantes ---
const SAVE_KEY = 'dcc-juego-save-v1';
const ASSETS = {
  carl: '../assets/cutouts/carl.webp',
  donut: '../assets/cutouts/donut-v1.webp',
  donut_v2: '../assets/cutouts/donut-v2.webp',
  goblin: '../assets/cutouts/goblin.webp',
  dozer: '../assets/cutouts/murder-dozer.webp',
  hoarder: '../assets/cutouts/hoarder.webp',
};
// Solo la Acaparadora (enemiga) usa un GLB. Carl y Dónut usan un
// único rig procedural animado con AnimationMixer (ver buildRig).
const GLB_URLS = {
  hoarder: '../assets/3d/hoarder-sf3d.glb',
};
const SPRITE_HEIGHTS = { carl: 1.0, donut: 0.85, goblin: 0.85, explosive: 0.85, dozer: 1.6, flame: 1.1, hoarder: 2.6 };
const WALL_HEIGHT = 2.0;
const PLAYER_RADIUS = 0.35;
const CAM_BASE_DIST = 17;
const CAM_OFFSET = new THREE.Vector3(10, 12, 10).normalize();
const ZOOM_MIN = 0.7, ZOOM_MAX = 1.4;
let MAX_LEVEL = 8;
let XP_THRESHOLDS = [30, 70, 110, 150, 190, 230, 270, 310]; // subir al alcanzar; solo 1-3 aquí

// ZONES, DOORS, ELEMENTS y SPAWNS se cargan de './map.js' (editable con
// editor/, pestaña «Mapa»). Aquí solo se deriva zoneById de esas constantes.
const zoneById = Object.fromEntries(ZONES.map((z) => [z.id, z]));
// Rects de puerta: puente de colisión entre rects adyacentes.
// Derivados de DOORS/ZONES (no escritos a mano): el eje de cruce se
// extiende DOOR_CROSS_EXTEND a cada lado de la frontera compartida y
// el eje a lo largo conserva el hueco from..to (mínimo DOOR_MIN_ALONG,
// para que el ancho encogido sea >= 0.6). DOOR_CROSS_EXTEND debe ser
// > 2*PLAYER_RADIUS (0.7): con solo 0.6, tras el encogimiento de
// insideRect() quedaba un hueco de 0.1 entre el rect de la puerta y
// el de cada zona y tryMove() no cruzaba. Con 0.8 el solape encogido
// es de 0.1 en cada lado. Los huecos de muro (edgeSegments) usan el
// mismo from..to de DOORS, así que quedan alineados con estos rects.
const DOOR_CROSS_EXTEND = 0.8;
const DOOR_MIN_ALONG = 1.3; // >= 1.2 total y ancho encogido >= 0.6 (1.3 - 2*0.35)
function doorKey(door) {
  const zone = zoneById[door.zone];
  const crossX = door.edge === 'east' || door.edge === 'west';
  const edge = crossX ? (door.edge === 'east' ? zone.xMax : zone.xMin)
                      : (door.edge === 'north' ? zone.zMin : zone.zMax);
  return `${crossX ? 'x' : 'z'}:${edge}:${door.from}:${door.to}`;
}
function buildDoorRects() {
  const seen = new Set();
  const rects = [];
  const byKey = new Map();
  for (const door of DOORS) {
    const key = doorKey(door);
    if (seen.has(key)) continue;
    seen.add(key);
    const zone = zoneById[door.zone];
    const crossX = door.edge === 'east' || door.edge === 'west';
    const edge = crossX ? (door.edge === 'east' ? zone.xMax : zone.xMin)
                        : (door.edge === 'north' ? zone.zMin : zone.zMax);
    let from = door.from, to = door.to;
    if (to - from < DOOR_MIN_ALONG) {
      const mid = (from + to) / 2;
      from = mid - DOOR_MIN_ALONG / 2; to = mid + DOOR_MIN_ALONG / 2;
    }
    // Ancho a lo largo: el rect se extiende PLAYER_RADIUS a cada lado
    // del hueco visual (from..to) porque insideRect() encoge el rect
    // en PLAYER_RADIUS. Sin esto el corredor transitable quedaba en
    // from+0.35..to-0.35 (0.9 en vez de 1.6) y un personaje que se
    // aproximaba dentro del hueco visual (p. ej. z=0.7) chocaba con el
    // muro en vez de cruzar. Con la ampliación, el corredor encogido
    // coincide exactamente con el hueco from..to de DOORS.
    from -= PLAYER_RADIUS; to += PLAYER_RADIUS;
    const rect = crossX
      ? { xMin: edge - DOOR_CROSS_EXTEND, xMax: edge + DOOR_CROSS_EXTEND, zMin: from, zMax: to, axis: 'x', zones: [door.zone] }
      : { xMin: from, xMax: to, zMin: edge - DOOR_CROSS_EXTEND, zMax: edge + DOOR_CROSS_EXTEND, axis: 'z', zones: [door.zone] };
    byKey.set(key, rect); rects.push(rect);
  }
  // DOORS tiene una entrada por cada lado de la puerta: completa la
  // vecindad (zones) para que los marcadores se muestren si se visita
  // cualquiera de las dos zonas conectadas.
  for (const door of DOORS) {
    const rect = byKey.get(doorKey(door));
    if (rect && !rect.zones.includes(door.zone)) rect.zones.push(door.zone);
  }
  return rects;
}
const DOOR_RECTS = buildDoorRects();

// --- Catálogo de objetos (S5: nombres Munchkin, 5 rarezas) ---
const RARITY_COLORS = { comun: '#9aa0a6', bueno: '#37c26a', excelente: '#4da3ff', epico: '#b45cff', legendario: '#f0a832' };
const ITEMS = {
  galleta_mascota: { name: 'Galleta para mascotas', rarity: 'comun', kind: 'consumable', desc: 'Cura 30 a Dónut. Con {Q|🍪}.' },
  pocion: { name: 'Poción de Carl', rarity: 'bueno', kind: 'consumable', desc: 'Cura 40 al personaje activo. Con {Q|🍪}, a quien más lo necesite.' },
  cuchillo_cumpleanos: { name: 'Cuchillo de cumpleaños +1', rarity: 'comun', kind: 'arma', damage: 1, desc: 'Arma: +1 de daño.' },
  backstabby: { name: 'Backstabby el cuchillo traidor +2', rarity: 'excelente', kind: 'arma', damage: 2, desc: 'Arma: +2 de daño. Traiciona a quien sea.' },
  espada_donuts: { name: 'Espada de donuts +3', rarity: 'bueno', kind: 'arma', damage: 3, desc: 'Arma: +3 de daño. Huele a azúcar.' },
  amuleto_pies: { name: 'Amuleto de los pies de Carl', rarity: 'epico', kind: 'amuleto', maxHp: 10, desc: 'Amuleto: +10 de vida máxima. El Sistema lo adora.' },
  corona_patrocinador: { name: 'Corona de patrocinador', rarity: 'legendario', kind: 'amuleto', maxHp: 15, desc: 'Regalo del Sistema al llenar la audiencia. +15 de vida.' },
  dynamite: { name: 'Dinamita goblin', rarity: 'bueno', kind: 'consumable', desc: 'Úsala junto a la sala oscura ({E o Usar|botón dorado o Usar}) para despertar a la Acaparadora.' },
  estimulo_vapor: { name: 'Estímulo de vapor', rarity: 'bueno', kind: 'quest', desc: 'Botín de misión: entrégalo a Rory y Lorelai en el taller a cambio de la moto de carbón con sidecar.' },
  relicia_acaparadora: { name: 'Reliquia de la Acaparadora', rarity: 'epico', kind: 'amuleto', maxHp: 10, desc: 'Amuleto épico: +10 de vida máxima. Recuerdo de una persona real, no de un monstruo.' },
};
const LOOT_TABLE = ['pocion', 'galleta_mascota', 'cuchillo_cumpleanos', 'espada_donuts', 'backstabby', 'amuleto_pies', 'estimulo_vapor'];
const ENEMY_TYPES = {
  goblin: { name: 'Goblin', path: ASSETS.goblin, height: SPRITE_HEIGHTS.goblin, maxHp: 50, damage: 8, cooldown: 1.1, speed: 2.6, xp: 12, attackRange: 1.1, chaseRange: 7 },
  explosive: { name: 'Goblin explosivo', path: ASSETS.goblin, height: SPRITE_HEIGHTS.explosive, maxHp: 30, damage: 6, cooldown: 1.0, speed: 3.0, xp: 10, attackRange: 1.0, chaseRange: 8, explosive: true },
  dozer: { name: 'Murder Dozer', path: ASSETS.dozer, height: SPRITE_HEIGHTS.dozer, maxHp: 150, damage: 18, cooldown: 1.4, speed: 3.2, xp: 40, attackRange: 1.5, chaseRange: 14 },
  flame: { name: 'Llama de lava', meshKind: 'flame', height: SPRITE_HEIGHTS.flame, maxHp: 40, damage: 10, cooldown: 1.6, speed: 1.8, xp: 15, attackRange: 3.2, chaseRange: 9 },
  hoarder: { name: 'La Acaparadora', path: ASSETS.hoarder, height: SPRITE_HEIGHTS.hoarder, maxHp: 220, damage: 18, cooldown: 1.6, speed: 1.2, xp: 80, attackRange: 2.2, chaseRange: 14, boss: true, vomitRange: 7 },
  // Paso E (§11): jefe de gimnasio, reptil hipermusculado. Malla primitiva (meshKind 'juicer').
  juicer: { name: 'The Juicer', meshKind: 'juicer', height: 2.2, maxHp: 320, damage: 22, cooldown: 1.2, speed: 2.0, xp: 120, attackRange: 1.8, chaseRange: 14, boss: true },
  // Paso F (§12): Bola de Jabalíes. hp = BALL_PIG_COUNT * 30; solo se
  // daña en estado 'jammed' (ver damageEnemy / updateBall).
  ball: { name: 'La Bola de Jabalíes', meshKind: 'ball', height: 2.2, maxHp: 240, damage: 18, cooldown: 1.0, speed: 5.0, xp: 150, attackRange: 1.4, chaseRange: 99, boss: true },
};
// Zonas de combate: spawns en la primera entrada (una sola vez), agrupados
// desde SPAWNS (map.js). Un tipo desconocido se omite con aviso.
const ZONE_SPAWNS = {};
for (const s of SPAWNS) {
  if (!Object.hasOwn(ENEMY_TYPES, s.type)) { console.warn(`map.js: tipo de enemigo desconocido «${s.type}», se omite.`); continue; }
  (ZONE_SPAWNS[s.zone] ??= []).push({ type: s.type, x: s.x, z: s.z });
}

// --- Overrides opcionales (editor) ---
// Al arrancar, si existe juego/overrides.json se aplican sus umbrales de XP
// y las estadísticas (maxHp, damage, speed, xp) de ENEMY_TYPES. Si no existe
// o es inválido, se mantienen los valores por defecto sin cambiar nada más.
try {
  const overridesModule = await import('../juego/overrides.json', { with: { type: 'json' } });
  const overrides = overridesModule.default ?? overridesModule;
  if (overrides && typeof overrides === 'object') {
    if (Number.isInteger(overrides.maxLevel) && overrides.maxLevel > 0) MAX_LEVEL = overrides.maxLevel;
    if (Array.isArray(overrides.xpThresholds) && overrides.xpThresholds.length > 0
        && overrides.xpThresholds.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      XP_THRESHOLDS = overrides.xpThresholds.slice();
    }
    const enemyOverrides = overrides.enemyTypes ?? overrides.ENEMY_TYPES;
    if (enemyOverrides && typeof enemyOverrides === 'object') {
      for (const [type, stats] of Object.entries(enemyOverrides)) {
        const target = ENEMY_TYPES[type];
        if (!target || !stats || typeof stats !== 'object') continue;
        for (const key of ['maxHp', 'damage', 'speed', 'xp']) {
          if (typeof stats[key] === 'number' && Number.isFinite(stats[key])) target[key] = stats[key];
        }
      }
    }
  }
} catch {
  // Sin overrides.json (o inválido): se usan los valores por defecto.
}

// --- Estado ---
const $ = (id) => document.getElementById(id);
const container = $('game-container');
// Textos con dos versiones, «{con teclado|con táctil}»: se elige según la
// última entrada usada (clase «tactil» de <html>, ver index.html).
function inputText(text) {
  const touch = document.documentElement.classList.contains('tactil');
  return text.replace(/\{([^{|}]*)\|([^{|}]*)\}/g, (_, keys, taps) => (touch ? taps : keys));
}
// Avisos: hasta tres a la vez (dos en pantallas bajas, para no llegar a los
// botones táctiles), cada uno con su tiempo; el resto espera turno. Uno del mismo `topic` (por defecto, el mismo texto) sustituye al
// anterior en su sitio: así no se acumulan repeticiones ni avisos superados.
const lowScreen = matchMedia('(max-height: 500px)');
const TOAST_SECONDS = 2.8;
const TOAST_MIN_SECONDS = 1.8; // si hay otros esperando
const toasts = []; // { text, topic, left, line }
function toast(msg, topic = msg) {
  const text = inputText(msg), current = toasts.find((t) => t.topic === topic);
  if (!current) { toasts.push({ text, topic, left: TOAST_SECONDS, line: null }); return; }
  current.text = text; current.left = TOAST_SECONDS;
  if (current.line) current.line.textContent = text;
}
function updateToasts(dt) {
  // Con un diálogo, el mapa, la pausa o el resumen delante, los avisos esperan.
  const held = dialogOpen || mapOpen || paused || !$('ending-overlay').hidden;
  $('toast').hidden = held;
  if (held) return;
  const lines = lowScreen.matches ? 2 : 3;
  for (const t of toasts.slice(0, lines)) {
    if (!t.line) { t.line = document.createElement('div'); t.line.textContent = t.text; $('toast').append(t.line); }
    t.left -= dt;
    if (t.left <= (toasts.length > lines ? TOAST_SECONDS - TOAST_MIN_SECONDS : 0)) { t.line.remove(); toasts.splice(toasts.indexOf(t), 1); }
  }
}
function clearToasts() { toasts.length = 0; $('toast').textContent = ''; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
const clock = new THREE.Clock();
function nowSeconds() { return clock.elapsedTime; }

const state = {
  flags: {}, inventory: {}, equipped: { arma: null, amuleto: null },
  audience: 0, visitedZones: {}, currentZone: null, lastAudienceSource: {},
  started: false, titleVisible: true, survivors: 5214,
  // Paso G (§13): pico de audiencia y audiencia final del piso 1.
  // flags.floor1Complete es la marca de piso completo en el guardado.
  audiencePeak: 0, finalAudience: null,
};
function resetStateData() {
  state.flags = {}; state.inventory = {}; state.equipped = { arma: null, amuleto: null };
  state.audience = 0; state.visitedZones = {}; state.currentZone = null; state.lastAudienceSource = {};
  state.survivors = 5214; state.audiencePeak = 0; state.finalAudience = null;
}

// --- Renderer / escena ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a120c);
scene.fog = new THREE.Fog(0x0a120c, 15, 32); // niebla corta: solo la zona actual y las vecinas visitadas quedan nítidas
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 120);
const cameraFocus = new THREE.Vector3(-6, 0, 1);
let zoomFactor = 1.0;
scene.add(new THREE.AmbientLight(0xbfd4a8, 0.65));
const sun = new THREE.DirectionalLight(0xfff2c4, 1.6);
sun.position.set(8, 18, 6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 20;
sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -10;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 50; sun.shadow.bias = -0.0004;
scene.add(sun);
// Luz propia de una zona: apagada hasta visitarla. Se apaga con intensidad 0,
// no con visible, para no recompilar los materiales al entrar.
const zoneLights = [];
function addZoneLight(light, zoneId) { scene.add(light); zoneLights.push({ light, zoneId, intensity: light.intensity }); }
for (const z of ['cafeteria', 'refugio']) {
  const r = zoneById[z];
  const light = new THREE.PointLight(0xffd9a0, 18, 12, 1.6);
  light.position.set((r.xMin + r.xMax) / 2, 2.6, (r.zMin + r.zMax) / 2);
  addZoneLight(light, z);
}
// Sala oscura de la Acaparadora: luz roja tenue, no sala segura.
const hoarderLight = new THREE.PointLight(0xff4433, 8, 12, 1.6);
hoarderLight.position.set(7, 2.6, 9);
addZoneLight(hoarderLight, 'acaparadora');
// Paso F (§12): luz cálida tenue para la arena de la Bola.
const arenaLight = new THREE.PointLight(0xffd9a0, 12, 12, 1.6);
arenaLight.position.set(-6, 2.6, -9);
addZoneLight(arenaLight, 'arena');

// --- Suelos y paredes ---
function makeFloorTexture(pair) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const tiles = [[pair[0], pair[1]], [pair[1], pair[0]]];
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    ctx.fillStyle = tiles[ty][tx]; ctx.fillRect(tx * 128, ty * 128, 128, 128);
  }
  ctx.fillStyle = '#232a20';
  ctx.fillRect(0, 0, 256, 4); ctx.fillRect(0, 0, 4, 256); ctx.fillRect(0, 128, 256, 4);
  ctx.fillRect(128, 0, 4, 256); ctx.fillRect(0, 252, 256, 4); ctx.fillRect(252, 0, 4, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 60; i++) ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const floorMeshes = [];
for (const z of ZONES) {
  const w = z.xMax - z.xMin, d = z.zMax - z.zMin;
  const tex = makeFloorTexture(z.floor); tex.repeat.set(w / 2, d / 2);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, transparent: true }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((z.xMin + z.xMax) / 2, 0, (z.zMin + z.zMax) / 2);
  mesh.receiveShadow = true; mesh.userData.zoneId = z.id;
  scene.add(mesh); floorMeshes.push(mesh);
}
const wallMeshes = [];
function addWall(x, z, w, d, zoneId = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_HEIGHT, d),
    new THREE.MeshStandardMaterial({ color: 0x71806a, roughness: 0.9, transparent: true }));
  mesh.position.set(x, WALL_HEIGHT / 2, z);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.isWall = true;
  mesh.userData.zoneId = zoneId;
  scene.add(mesh); wallMeshes.push(mesh); return mesh;
}
function edgeSegments(zone, edge, lo, hi) {
  const gaps = DOORS.filter((d) => d.zone === zone.id && d.edge === edge).map((d) => [d.from, d.to]).sort((a, b) => a[0] - b[0]);
  const segs = []; let cur = lo;
  for (const [from, to] of gaps) {
    if (from > cur) segs.push([cur, from]);
    cur = Math.max(cur, to);
  }
  if (cur < hi) segs.push([cur, hi]);
  return segs;
}
for (const z of ZONES) {
  for (const [a, b] of edgeSegments(z, 'north', z.xMin, z.xMax)) addWall((a + b) / 2, z.zMin - 0.2, b - a, 0.4, z.id);
  for (const [a, b] of edgeSegments(z, 'south', z.xMin, z.xMax)) addWall((a + b) / 2, z.zMax + 0.2, b - a, 0.4, z.id);
  for (const [a, b] of edgeSegments(z, 'west', z.zMin, z.zMax)) addWall(z.xMin - 0.2, (a + b) / 2, 0.4, b - a, z.id);
  for (const [a, b] of edgeSegments(z, 'east', z.zMin, z.zMax)) addWall(z.xMax + 0.2, (a + b) / 2, 0.4, b - a, z.id);
}
// Marcadores de puerta visibles: un hueco en el muro (DOOR_RECTS) sin
// marcador se confundía con un muro ciego. Dos pilares + dintel
// luminoso por hueco, sin colisión (quedan sobre la línea del muro,
// fuera del rectángulo transitable). Incluye la puerta del Gremio
// (-3, 0; solo marcador: la barrera física roja ahora cierra el
// bolsillo norte del gremio, z = -1.4, hasta el 1.er goblin)
// y la puerta de la Acaparadora (x 6..8, z 5.7..7.3; mismas pilares
// rojos, la dinamita sigue siendo el desbloqueo).
const doorMarkers = [];
function createDoorMarker(rect) {
  // axis 'z' = cruce en z, hueco a lo largo de x (pared norte/sur);
  // axis 'x' = cruce en x, hueco a lo largo de z (pared este/oeste).
  // No deducir la orientación del aspecto: el rect ya se extiende
  // 0.8 en el eje de cruce y puede ser más ancho que el hueco.
  const horizontal = rect.axis ? rect.axis === 'z' : (rect.xMax - rect.xMin) > (rect.zMax - rect.zMin);
  const cx = (rect.xMin + rect.xMax) / 2, cz = (rect.zMin + rect.zMax) / 2;
  let special = null;
  if (rect.zones && rect.zones.includes('acaparadora')) special = 'acaparadora';
  else if (rect.zones && rect.zones.includes('gremio') && rect.zones.includes('entrada')) special = 'gremio';
  else if (cx === -3 && cz === 0) special = 'gremio';
  else if (cz === 6.5) special = 'acaparadora';
  const pillarMat = new THREE.MeshStandardMaterial({
    color: special ? 0xb03a30 : 0xf0d060, roughness: 0.5,
    emissive: special ? 0xaa2211 : 0xcc9922, emissiveIntensity: 1.1,
  });
  const group = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(0.32, 2.2, 0.32);
  const pillarPos = horizontal
    ? [[rect.xMin - 0.18, cz], [rect.xMax + 0.18, cz]]
    : [[cx, rect.zMin - 0.18], [cx, rect.zMax + 0.18]];
  for (const [px, pz] of pillarPos) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(px, 1.1, pz); pillar.castShadow = true; group.add(pillar);
  }
  const lintel = new THREE.Mesh(
    horizontal ? new THREE.BoxGeometry(rect.xMax - rect.xMin + 0.7, 0.28, 0.36)
               : new THREE.BoxGeometry(0.36, 0.28, rect.zMax - rect.zMin + 0.7),
    pillarMat);
  lintel.position.set(cx, 2.28, cz); lintel.castShadow = true; group.add(lintel);
  group.userData.isDoorMarker = true; group.userData.special = special;
  group.userData.zones = rect.zones ? [...rect.zones] : [];
  group.userData.doorRect = rect;
  scene.add(group); doorMarkers.push(group); return group;
}
for (const rect of DOOR_RECTS) createDoorMarker(rect);
// Objetos fijos (cajas, NPC) que se muestran con la zona en la que están.
const zoneProps = [];
function showWithZone(object, x, z) { zoneProps.push({ object, zoneId: zoneAt(x, z)?.id }); }
// Zonas no visitadas: muros, suelos, objetos, NPC, barreras, luces y
// marcadores de puerta completamente invisibles; se muestran en el
// momento de visitar la zona. Un marcador de puerta solo se muestra si
// al menos una de las dos zonas que conecta fue visitada. updateWalls()
// y updateEnemyVisibility() respetan lo mismo en cada fotograma.
function updateVisitedVisibility() {
  for (const { object, zoneId } of zoneProps) object.visible = !!state.visitedZones[zoneId];
  for (const { light, zoneId, intensity } of zoneLights) light.intensity = state.visitedZones[zoneId] ? intensity : 0;
  guildGateMesh.visible = obstacles.includes(guildGate) && !!state.visitedZones.gremio;
  updateArenaGate();
  for (const mesh of floorMeshes) {
    const visited = !!state.visitedZones[mesh.userData.zoneId];
    mesh.visible = visited;
    mesh.material.opacity = visited ? 1 : 0;
  }
  for (const wall of wallMeshes) {
    const visited = !!state.visitedZones[wall.userData.zoneId];
    wall.visible = visited;
    wall.material.opacity = visited ? 1 : 0;
  }
  for (const marker of doorMarkers) {
    const zones = marker.userData.zones || [];
    marker.visible = zones.length > 0 && zones.some((id) => !!state.visitedZones[id]);
  }
}

// --- Obstáculos (cajas/pilares/mesas) ---
const obstacles = [];
function addObstacle(x, z, hw, hd, kind) {
  obstacles.push({ x, z, hw, hd, type: kind });
  const group = new THREE.Group();
  if (kind === 'table') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.12, hd * 2),
      new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.85 }));
    top.position.y = 0.75; top.castShadow = true; top.receiveShadow = true; group.add(top);
    for (const [lx, lz] of [[-hw + 0.1, -hd + 0.1], [hw - 0.1, -hd + 0.1], [-hw + 0.1, hd - 0.1], [hw - 0.1, hd - 0.1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x6b5227, roughness: 0.9 }));
      leg.position.set(lx, 0.375, lz); leg.castShadow = true; group.add(leg);
    }
  } else if (kind === 'pillar') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 1.8, 12),
      new THREE.MeshStandardMaterial({ color: 0x7d8a73, roughness: 0.9 }));
    m.position.y = 0.9; m.castShadow = true; m.receiveShadow = true; group.add(m);
  } else { // crate
    const m = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, hw * 2, hd * 2),
      new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.85 }));
    m.position.y = hw; m.castShadow = true; m.receiveShadow = true; group.add(m);
  }
  group.position.set(x, 0, z); scene.add(group); showWithZone(group, x, z);
}
// Elementos de map.js; un kind desconocido se omite con aviso.
for (const e of ELEMENTS) {
  if (!['crate', 'pillar', 'table'].includes(e.kind)) { console.warn(`map.js: elemento desconocido «${e.kind}», se omite.`); continue; }
  addObstacle(e.x, e.z, e.hw, e.hd, e.kind);
}
// Puerta del Gremio bloqueada hasta matar al primer goblin (S2).
// Ya no cierra el corredor entrada→gremio→pasillo: el primer goblin
// está en el pasillo, así que cerrarlo dejaría al jugador sin salida.
// Cierra solo el bolsillo norte del gremio (z < -1.4), donde está
// Mordecai; el pasillo queda abierto desde el principio y el gremio
// se abre de verdad al matar al primer goblin (openGuildGate).
const guildGate = { x: 0, z: -1.4, hw: 3.0, hd: 0.25, type: 'gate' };
const guildGateMesh = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.2, 0.3),
  new THREE.MeshStandardMaterial({ color: 0x8a2a2a, roughness: 0.8, emissive: 0x330000 }));
guildGateMesh.position.set(0, 1.1, -1.4); guildGateMesh.castShadow = true; scene.add(guildGateMesh);
obstacles.push(guildGate);
function openGuildGate() {
  if (!obstacles.includes(guildGate)) return;
  obstacles.splice(obstacles.indexOf(guildGate), 1); guildGateMesh.visible = false;
}

// --- Colisión círculo-vs-AABB ---
function insideRect(x, z, r, rect) {
  return x >= rect.xMin + r && x <= rect.xMax - r && z >= rect.zMin + r && z <= rect.zMax - r;
}
function isWalkable(x, z, r = PLAYER_RADIUS) {
  return ZONES.some((z2) => insideRect(x, z, r, z2)) || DOOR_RECTS.some((d) => insideRect(x, z, r, d));
}
function isFree(x, z) {
  return isWalkable(x, z) && !obstacles.some((o) => Math.hypot(
    x - clamp(x, o.x - o.hw, o.x + o.hw), z - clamp(z, o.z - o.hd, o.z + o.hd)) < PLAYER_RADIUS - 0.01);
}
function zoneAt(x, z) {
  return ZONES.find((zone) => x >= zone.xMin && x <= zone.xMax && z >= zone.zMin && z <= zone.zMax) || null;
}
// (x, z) si un personaje cabe ahí; si no, el punto libre más cercano de la zona.
function freeSpot(x, z, zone) {
  if (Number.isFinite(x) && Number.isFinite(z) && isFree(x, z)) return { x, z };
  let best = { x: (zone.xMin + zone.xMax) / 2, z: (zone.zMin + zone.zMax) / 2 }, bestD = Infinity;
  for (let px = zone.xMin + PLAYER_RADIUS; px <= zone.xMax - PLAYER_RADIUS; px += 0.25) {
    for (let pz = zone.zMin + PLAYER_RADIUS; pz <= zone.zMax - PLAYER_RADIUS; pz += 0.25) {
      const d = Math.hypot(px - x, pz - z);
      if (d < bestD && isFree(px, pz)) { bestD = d; best = { x: px, z: pz }; }
    }
  }
  return best;
}
// ¿Cumple `test(x, z)` toda la recta entre dos puntos? El paso es menor que
// el hueco que deja un muro entre dos zonas.
function lineIsFree(from, to, test) {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.1);
  for (let i = 1; i <= steps; i++) {
    if (!test(from.x + (to.x - from.x) * (i / steps), from.z + (to.z - from.z) * (i / steps))) return false;
  }
  return true;
}
// Punto al que caminar en línea recta para llegar a `to` rodeando muros y
// cajas: búsqueda en anchura desde el destino. null si no hay camino.
const PATH_STEP = 0.25;
function pathWaypoint(from, to) {
  if (lineIsFree(from, to, isFree)) return to;
  const cells = [{ i: 0, j: 0, x: to.x, z: to.z, next: null }], seen = new Set(['0,0']);
  for (const cell of cells) {
    if (Math.abs(cell.x - from.x) <= PATH_STEP && Math.abs(cell.z - from.z) <= PATH_STEP && lineIsFree(from, cell, isFree)) {
      let point = cell;
      while (point.next && lineIsFree(from, point.next, isFree)) point = point.next;
      return point;
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = cell.i + di, j = cell.j + dj, x = to.x + i * PATH_STEP, z = to.z + j * PATH_STEP;
      if (seen.has(`${i},${j}`) || !isFree(x, z)) continue;
      seen.add(`${i},${j}`); cells.push({ i, j, x, z, next: cell });
    }
  }
  return null;
}
function resolveObstacles(entity) {
  for (const o of obstacles) {
    const cx = clamp(entity.x, o.x - o.hw, o.x + o.hw);
    const cz = clamp(entity.z, o.z - o.hd, o.z + o.hd);
    const dx = entity.x - cx, dz = entity.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < PLAYER_RADIUS * PLAYER_RADIUS) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        entity.x = cx + (dx / d) * PLAYER_RADIUS; entity.z = cz + (dz / d) * PLAYER_RADIUS;
      } else {
        entity.x = o.x + (entity.x >= o.x ? 1 : -1) * (o.hw + PLAYER_RADIUS);
      }
    }
  }
}
function tryMove(entity, dx, dz) {
  const { x, z } = entity;
  if (dx !== 0 && isWalkable(entity.x + dx, entity.z)) entity.x += dx;
  if (dz !== 0 && isWalkable(entity.x, entity.z + dz)) entity.z += dz;
  resolveObstacles(entity);
  // La esquina de una caja junto a un muro puede empujar fuera de la zona.
  if (!isWalkable(entity.x, entity.z) && isWalkable(x, z)) { entity.x = x; entity.z = z; }
}

// --- Personajes y enemigos (sprites billboard) ---
function makeSprite(path, height) {
  const material = new THREE.SpriteMaterial({ map: null, transparent: true, depthWrite: false, alphaTest: 0.05 });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 1; // tras suelos y muros, que también van en la pasada transparente
  sprite.center.set(0.5, 0.5); sprite.scale.set(height, height, 1);
  sprite.userData.currentPath = path;
  new THREE.TextureLoader().load(path, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    material.map = tex; material.needsUpdate = true;
    if (tex.image) sprite.userData.aspect = tex.image.width / tex.image.height;
  });
  return sprite;
}
function makeInitialsSprite(initials, color) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#f0d060'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(initials, 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  // Su borde inferior queda por encima de cajas y mesas (hasta 0,9 de alto).
  sprite.renderOrder = 1; // como en makeSprite
  sprite.scale.set(0.9, 0.9, 1); sprite.position.y = 1.35;
  return sprite;
}
// --- Rig único de protagonista (Carl / Dónut) ---
// Una sola jerarquía de huesos THREE.Object3D con malla suave por hueso
// (Capsule/Sphere, sin cajas) y UN THREE.AnimationMixer por personaje.
// Todos los estados de gameplay (idle/walk/run/attack/cast/dodge/hit/down)
// los cubren AnimationClips autorados con QuaternionKeyframeTrack; ya no
// hay GLB ni conmutación híbrida para los protagonistas. El grupo mira a
// +Z y la rotación.x positiva lleva el miembro hacia atrás (-Z) y el
// torso hacia delante (+Z), como en el antiguo articulado.
function rigClip(name, duration, keyframes, loop, bones) {
  const keys = new Set();
  for (const kf of keyframes) for (const k of Object.keys(kf.poses)) keys.add(k);
  const times = keyframes.map((kf) => kf.t);
  const tracks = [];
  for (const key of keys) {
    const bone = bones[key];
    if (!bone || !bone.isObject3D) continue;
    let last = [0, 0, 0];
    const quats = [];
    for (const kf of keyframes) {
      if (kf.poses[key]) last = kf.poses[key];
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(last[0], last[1], last[2]));
      quats.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, quats));
  }
  const clip = new THREE.AnimationClip(name, duration, tracks);
  clip.loop = loop ? THREE.LoopRepeat : THREE.LoopOnce;
  return clip;
}
const K = (t, poses) => ({ t, poses });
function buildRig(kind) {
  if (kind !== 'carl' && kind !== 'donut') return null;
  const carl = kind === 'carl';
  const materials = [];
  function mat(color, roughness = 0.85) {
    const m = new THREE.MeshStandardMaterial({ color, roughness });
    materials.push({ material: m, color: m.color.clone() });
    return m;
  }
  function bone(name, parent, x, y, z) {
    const g = new THREE.Group(); g.name = name; g.position.set(x, y, z);
    parent.add(g); return g;
  }
  function capsule(parent, r, len, material, y, rotX = 0) {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), material);
    mesh.castShadow = true; mesh.position.y = y; mesh.rotation.x = rotX;
    parent.add(mesh); return mesh;
  }
  function sphere(parent, r, material, x, y, z, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), material);
    mesh.castShadow = true; mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
    parent.add(mesh); return mesh;
  }
  const group = new THREE.Group();
  const hipY = carl ? 0.53 : 0.42;
  const hips = bone('hips', group, 0, hipY, 0);
  const spine = bone('spine', hips, 0, carl ? 0.06 : 0.05, 0);
  const chest = bone('chest', spine, 0, carl ? 0.18 : 0.15, 0);
  const head = bone('head', chest, 0, carl ? 0.27 : 0.24, 0);
  const bones = { hips, spine, chest, head };
  if (carl) {
    const jacket = mat(0x6e4a2e, 0.8), skin = mat(0xd9a078, 0.9);
    const hair = mat(0x4a2e18, 0.9), shorts = mat(0x23262e, 0.9);
    const croc = mat(0xe85d9e, 0.5), heart = mat(0xff5d7a, 0.7);
    capsule(hips, 0.15, 0.10, shorts, 0); // boxers oscuros
    sphere(hips, 0.05, heart, 0, -0.02, 0.16, 1, 1, 0.4); // corazón del boxer
    capsule(spine, 0.15, 0.12, jacket, 0.08);
    capsule(chest, 0.17, 0.14, jacket, 0.09); // chaqueta de cuero
    sphere(head, 0.115, skin, 0, 0.02, 0);
    sphere(head, 0.125, hair, 0, 0.05, 0, 1.05, 0.75, 1.05); // pelo marrón
    for (const [key, side] of [['L', -1], ['R', 1]]) {
      const shoulder = bone('shoulder' + key, chest, side * 0.24, 0.22, 0);
      const arm = bone('arm' + key, shoulder, 0, 0, 0);
      capsule(arm, 0.06, 0.12, jacket, -0.09); // manga de chaqueta
      const forearm = bone('forearm' + key, arm, 0, -0.20, 0);
      capsule(forearm, 0.05, 0.10, skin, -0.07); // antebrazo de piel
      const hand = bone('hand' + key, forearm, 0, -0.16, 0);
      sphere(hand, 0.06, skin, 0, -0.02, 0);
      const leg = bone('leg' + key, hips, side * 0.11, -0.06, 0);
      capsule(leg, 0.065, 0.12, shorts, -0.12); // muslo de boxer
      const shin = bone('shin' + key, leg, 0, -0.24, 0);
      capsule(shin, 0.05, 0.10, skin, -0.10);
      const foot = bone('foot' + key, shin, 0, -0.20, 0);
      capsule(foot, 0.045, 0.13, croc, 0.01, Math.PI / 2); // crocs rosas hacia +Z
      bones['shoulder' + key] = shoulder; bones['arm' + key] = arm;
      bones['forearm' + key] = forearm; bones['fore' + key] = forearm; bones['hand' + key] = hand;
      bones['leg' + key] = leg; bones['thigh' + key] = leg; bones['shin' + key] = shin; bones['foot' + key] = foot;
    }
    bones.baseScale = 0.88;
  } else {
    const cream = mat(0xfff0c9, 0.95), pink = mat(0xff9eb8, 0.7), snout = mat(0xffd9e2, 0.8);
    capsule(hips, 0.14, 0.10, cream, 0);
    sphere(hips, 0.08, cream, 0, 0.02, -0.20); // cola
    capsule(spine, 0.14, 0.11, cream, 0.07);
    capsule(chest, 0.16, 0.13, cream, 0.08); // cuerpo esponjoso
    sphere(head, 0.11, cream, 0, 0.02, 0);
    sphere(head, 0.055, cream, -0.08, 0.11, 0); // orejas
    sphere(head, 0.055, cream, 0.08, 0.11, 0);
    sphere(head, 0.06, snout, 0, -0.03, 0.09, 1.2, 0.7, 0.7);
    for (const [key, side] of [['L', -1], ['R', 1]]) {
      const shoulder = bone('shoulder' + key, chest, side * 0.22, 0.20, 0);
      const arm = bone('arm' + key, shoulder, 0, 0, 0);
      capsule(arm, 0.055, 0.10, cream, -0.08);
      const forearm = bone('forearm' + key, arm, 0, -0.16, 0);
      capsule(forearm, 0.045, 0.08, cream, -0.06);
      const hand = bone('hand' + key, forearm, 0, -0.14, 0);
      sphere(hand, 0.055, pink, 0, -0.02, 0); // pata rosa
      const leg = bone('leg' + key, hips, side * 0.10, -0.04, 0);
      capsule(leg, 0.06, 0.10, cream, -0.095);
      const shin = bone('shin' + key, leg, 0, -0.19, 0);
      capsule(shin, 0.05, 0.09, cream, -0.085);
      const foot = bone('foot' + key, shin, 0, -0.17, 0);
      capsule(foot, 0.04, 0.10, pink, -0.01, Math.PI / 2); // pie rosa hacia +Z
      bones['shoulder' + key] = shoulder; bones['arm' + key] = arm;
      bones['forearm' + key] = forearm; bones['fore' + key] = forearm; bones['hand' + key] = hand;
      bones['leg' + key] = leg; bones['thigh' + key] = leg; bones['shin' + key] = shin; bones['foot' + key] = foot;
    }
    bones.baseScale = 0.85;
  }
  bones.hipY = hipY;
  group.scale.setScalar(bones.baseScale);
  // Clips: cada una keyframea rotaciones de huesos; la última clave
  // repite la primera en los bucles para un ciclo cerrado.
  const clips = {
    idle: rigClip('idle', 2.0, [
      K(0,   { chest: [0.02, 0, 0], spine: [0.02, 0, 0], head: [0, 0.03, 0], armL: [0.04, 0, 0.05], armR: [-0.04, 0, -0.05], forearmL: [-0.15, 0, 0], forearmR: [-0.15, 0, 0] }),
      K(0.5, { chest: [-0.02, 0, 0], spine: [-0.02, 0, 0], head: [0, -0.03, 0], armL: [-0.04, 0, -0.05], armR: [0.04, 0, 0.05], forearmL: [-0.12, 0, 0], forearmR: [-0.12, 0, 0] }),
      K(1.0, { chest: [0.02, 0, 0], spine: [0.02, 0, 0], head: [0, 0.03, 0], armL: [0.04, 0, 0.05], armR: [-0.04, 0, -0.05], forearmL: [-0.15, 0, 0], forearmR: [-0.15, 0, 0] }),
      K(1.5, { chest: [-0.02, 0, 0], spine: [-0.02, 0, 0], head: [0, -0.03, 0], armL: [-0.04, 0, -0.05], armR: [0.04, 0, 0.05], forearmL: [-0.12, 0, 0], forearmR: [-0.12, 0, 0] }),
      K(2.0, { chest: [0.02, 0, 0], spine: [0.02, 0, 0], head: [0, 0.03, 0], armL: [0.04, 0, 0.05], armR: [-0.04, 0, -0.05], forearmL: [-0.15, 0, 0], forearmR: [-0.15, 0, 0] }),
    ], true, bones),
    walk: rigClip('walk', 0.8, [
      K(0,   { legL: [-0.55, 0, 0], legR: [0.55, 0, 0], shinL: [0.10, 0, 0], shinR: [0.35, 0, 0], armL: [0.45, 0, 0], armR: [-0.45, 0, 0], forearmL: [-0.25, 0, 0], forearmR: [-0.25, 0, 0], chest: [0.12, 0, 0.04], hips: [0, 0, 0.05] }),
      K(0.2, { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0.75, 0, 0], shinR: [0.05, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0.12, 0, -0.04], hips: [0, 0, -0.05] }),
      K(0.4, { legL: [0.55, 0, 0], legR: [-0.55, 0, 0], shinL: [0.05, 0, 0], shinR: [0.10, 0, 0], armL: [-0.45, 0, 0], armR: [0.45, 0, 0], chest: [0.12, 0, -0.04], hips: [0, 0, -0.05] }),
      K(0.6, { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0.35, 0, 0], shinR: [0.75, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0.12, 0, 0.04], hips: [0, 0, 0.05] }),
      K(0.8, { legL: [-0.55, 0, 0], legR: [0.55, 0, 0], shinL: [0.10, 0, 0], shinR: [0.35, 0, 0], armL: [0.45, 0, 0], armR: [-0.45, 0, 0], chest: [0.12, 0, 0.04], hips: [0, 0, 0.05] }),
    ], true, bones),
    run: rigClip('run', 0.55, [
      K(0,    { legL: [-0.9, 0, 0], legR: [0.9, 0, 0], shinL: [0.15, 0, 0], shinR: [0.6, 0, 0], armL: [0.7, 0, 0], armR: [-0.7, 0, 0], forearmL: [-0.4, 0, 0], forearmR: [-0.4, 0, 0], chest: [0.28, 0, 0.07], hips: [0, 0, 0.09] }),
      K(0.14, { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [1.1, 0, 0], shinR: [0.1, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0.28, 0, -0.07], hips: [0, 0, -0.09] }),
      K(0.28, { legL: [0.9, 0, 0], legR: [-0.9, 0, 0], shinL: [0.1, 0, 0], shinR: [0.15, 0, 0], armL: [-0.7, 0, 0], armR: [0.7, 0, 0], chest: [0.28, 0, -0.07], hips: [0, 0, -0.09] }),
      K(0.42, { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0.6, 0, 0], shinR: [1.1, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0.28, 0, 0.07], hips: [0, 0, 0.09] }),
      K(0.55, { legL: [-0.9, 0, 0], legR: [0.9, 0, 0], shinL: [0.15, 0, 0], shinR: [0.6, 0, 0], armL: [0.7, 0, 0], armR: [-0.7, 0, 0], chest: [0.28, 0, 0.07], hips: [0, 0, 0.09] }),
    ], true, bones),
    attack: rigClip('attack', 0.3, [
      K(0,    { armR: [0, 0, 0], armL: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] }),
      K(0.12, { armR: [1.35, 0, 0.2], armL: [-0.4, 0, 0], forearmR: [-0.3, 0, 0], chest: [-0.12, 0, 0], head: [-0.1, 0, 0] }),
      K(0.22, { armR: [-1.85, 0, 0.1], armL: [-0.9, 0, 0], forearmR: [-0.3, 0, 0], chest: [0.35, 0, 0], head: [0.15, 0, 0], legL: [-0.3, 0, 0], legR: [0.25, 0, 0], shinL: [0.3, 0, 0] }),
      K(0.3,  { armR: [-0.6, 0, 0], armL: [0, 0, 0], chest: [0.1, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] }),
    ], false, bones),
    cast: rigClip('cast', 0.3, [
      K(0,    { armL: [0, 0, 0], armR: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] }),
      K(0.13, { armL: [-2.2, 0, 0.25], armR: [-2.2, 0, -0.25], forearmL: [-0.4, 0, 0], forearmR: [-0.4, 0, 0], chest: [-0.28, 0, 0], head: [-0.18, 0, 0], legL: [-0.15, 0, 0], legR: [0.15, 0, 0] }),
      K(0.22, { armL: [-0.9, 0, 0.1], armR: [-0.9, 0, -0.1], forearmL: [-0.3, 0, 0], forearmR: [-0.3, 0, 0], chest: [-0.1, 0, 0], head: [-0.05, 0, 0] }),
      K(0.3,  { armL: [0, 0, 0], armR: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] }),
    ], false, bones),
    dodge: rigClip('dodge', 0.18, [
      K(0,    { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0, 0, 0], shinR: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0, 0, 0], hips: [0, 0, 0] }),
      K(0.06, { legL: [-0.65, 0, 0], legR: [-0.5, 0, 0], shinL: [1.0, 0, 0], shinR: [0.8, 0, 0], armL: [0.55, 0, 0], armR: [0.55, 0, 0], chest: [0.25, 0, 0], hips: [0, 0, 0.15] }),
      K(0.12, { legL: [-0.3, 0, 0], legR: [-0.3, 0, 0], shinL: [0.5, 0, 0], shinR: [0.5, 0, 0], armL: [0.8, 0, 0], armR: [0.8, 0, 0], chest: [0.75, 0, 0], hips: [0, 0, 0.5] }),
      K(0.18, { legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0, 0, 0], shinR: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], chest: [0, 0, 0], hips: [0, 0, 0] }),
    ], false, bones),
    hit: rigClip('hit', 0.22, [
      K(0,    { chest: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] }),
      K(0.08, { chest: [-0.38, 0, 0], head: [-0.3, 0.25, 0], armL: [-0.95, 0, 0], armR: [-0.95, 0, 0], legL: [0.3, 0, 0], legR: [-0.2, 0, 0] }),
      K(0.16, { chest: [-0.15, 0, 0], head: [-0.1, 0.1, 0], armL: [-0.4, 0, 0], armR: [-0.4, 0, 0] }),
      K(0.22, { chest: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] }),
    ], false, bones),
    down: rigClip('down', 0.45, [
      K(0,    { chest: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] }),
      K(0.2,  { chest: [-0.7, 0, 0], head: [-0.3, 0, 0], armL: [0.5, 0, 0], armR: [0.5, 0, 0], legL: [0, 0, 0.25], legR: [0, 0, -0.25] }),
      K(0.45, { chest: [-1.25, 0, 0], head: [-0.45, 0, 0], armL: [0.65, 0, 0], armR: [0.65, 0, 0], legL: [0, 0, 0.35], legR: [0, 0, -0.35], hips: [0, 0, 0.15] }),
    ], false, bones),
  };
  const mixer = new THREE.AnimationMixer(group);
  const actions = {};
  for (const [name, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip);
    if (clip.loop === THREE.LoopOnce) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    else action.setLoop(THREE.LoopRepeat, Infinity);
    actions[name] = action;
  }
  return { group, bones, clips, mixer, actions, materials, currentAction: null, currentClip: null };
}
const BALL_PIG_COUNT = 8; // cerdos que hay que reventar uno a uno
const BALL_PIG_HP = 30; // hp total de la Bola = 8 * 30 = 240 (ENEMY_TYPES.ball)
const BALL_JAM_WINDOW = 6; // segundos atascada contra el Speedbump
// Vértices del circuito, dentro de los límites de clampBall.
const BALL_LOOP = [{ x: -7.6, z: -9.85 }, { x: -3.4, z: -9.85 }, { x: -3.4, z: -7.5 }, { x: -7.6, z: -7.5 }];
const SPEEDBUMP_SPOTS = [{ x: -7.6, z: -9 }, { x: -3.4, z: -9 }, { x: -5.5, z: -10.5 }];
function buildBallMesh() {
  const mesh = new THREE.Group();
  const pigMat = new THREE.MeshStandardMaterial({ color: 0xe89aa8, roughness: 0.8 });
  const snoutMat = new THREE.MeshStandardMaterial({ color: 0xd97f92, roughness: 0.8 });
  const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.4 });
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.1, 24, 18), pigMat);
  core.castShadow = true; mesh.add(core);
  const heads = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 14; i++) {
    const y = 1 - (i / 13) * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const nx = Math.cos(theta) * r, ny = y, nz = Math.sin(theta) * r;
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), pigMat);
    skull.castShadow = true; head.add(skull);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), snoutMat);
    snout.position.set(0, -0.02, 0.2); snout.scale.set(1.1, 0.8, 0.8); head.add(snout);
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 8), tuskMat);
      tusk.position.set(s * 0.14, -0.1, 0.18); tusk.rotation.z = s * 0.5; tusk.rotation.x = -0.6; head.add(tusk);
    }
    head.position.set(nx * 1.08, ny * 1.08, nz * 1.08);
    head.lookAt(nx * 2, ny * 2, nz * 2); // hocico/colmillos hacia fuera
    mesh.add(head); heads.push(head);
  }
  mesh.userData.pigHeads = heads;
  return mesh;
}
function createCharacter(cfg) {
  const group = new THREE.Group();
  let sprite = null, flameMesh = null, juicerMesh = null, ballMesh = null;
  if (cfg.meshKind === 'juicer') {
    // Paso E (§11): reptil hipermusculado de primitivas, sin asset externo.
    juicerMesh = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a8a3a, emissive: 0x1a3300, emissiveIntensity: 0.6, roughness: 0.7 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc9d68a, roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2e5a22, roughness: 0.8 });
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; juicerMesh.add(mesh); return mesh; };
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.7, 6, 14), bodyMat), 0, 1.15, 0); // torso musculoso
    add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), bellyMat), 0, 1.0, 0.32, ).scale.set(1, 1.15, 0.6); // vientre
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 6, 12), bodyMat), -0.85, 1.25, 0); // brazo izq.
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 6, 12), bodyMat), 0.85, 1.25, 0); // brazo der.
    const head = add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), bodyMat), 0, 1.95, 0.1); head.scale.set(1.15, 0.9, 1.25);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.4), darkMat), 0, 1.78, 0.45); // mandíbula
    add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 })), -0.16, 2.08, 0.36);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 })), 0.16, 2.08, 0.36);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 10), darkMat), 0, 1.05, -0.75).rotation.x = Math.PI / 2; // cola
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.35, 6, 12), darkMat), -0.35, 0.35, 0);
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.35, 6, 12), darkMat), 0.35, 0.35, 0);
    juicerMesh.userData.bodyMat = bodyMat;
    group.add(juicerMesh);
  } else if (cfg.meshKind === 'ball') {
    // Paso F (§12): esfera de cerdos con colmillos como primitivas, sin asset.
    ballMesh = buildBallMesh();
    ballMesh.position.y = 1.1;
    group.add(ballMesh);
  } else if (cfg.meshKind === 'flame') {
    flameMesh = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 1.2, roughness: 0.6 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.5, 12), bodyMat);
    base.position.y = 0.25; base.castShadow = true; flameMesh.add(base);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), bodyMat);
    head.position.y = 0.85; head.castShadow = true; flameMesh.add(head);
    flameMesh.userData.bodyMat = bodyMat;
    group.add(flameMesh);
  } else if (cfg.kind !== 'carl' && cfg.kind !== 'donut') {
    // Carl/Dónut: representación única = rig animado (sin sprite ni GLB).
    sprite = makeSprite(cfg.path, cfg.height);
    sprite.position.y = cfg.height / 2; group.add(sprite);
  }
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.45, cfg.height * 0.9, 0.45),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  proxy.position.y = cfg.height * 0.45; proxy.castShadow = true; group.add(proxy);
  // Rig único (Carl/Dónut): padre = group, visible en todos los estados.
  const rig = buildRig(cfg.kind);
  if (rig) group.add(rig.group);
  scene.add(group);
  const entity = { ...cfg, group, sprite, flameMesh, juicerMesh, ballMesh, proxy, rig,
    x: cfg.spawn.x, z: cfg.spawn.z, kx: 0, kz: 0, hp: cfg.maxHp,
    facing: 1, dirX: 1, dirZ: 0, lastAttack: -10, lastDodge: -10, dodgeUntil: -10,
    dodgeDirX: 1, dodgeDirZ: 0, dodgeStart: -10, flashUntil: -10, squashUntil: -10,
    attackUntil: -10, shakeUntil: -10,
    down: false, downAt: -10, bobPhase: Math.random() * 6, spawn: cfg.spawn, alive: true,
    // Máquina de estados de animación procedural (advanceAnimation).
    animState: 'idle', animPrevState: 'idle', animBlend: 1, animStateTime: 0,
    animStepPhase: Math.random() * 6, animLastStep: 0, animSpeed: 0,
    animHitX: 1, animHitZ: 0, animDownStart: -10, animKind: 'swipe', animPrevPose: undefined,
    // Ventanas de pose en tiempo poseNow (hitstop-safe): las ventanas
    // reales (flashUntil/attackUntil/dodgeUntil) quedan para la lógica.
    flashPoseUntil: -10, shakePoseUntil: -10, attackPoseUntil: -10,
    dodgePoseStart: -10, dodgePoseUntil: -10,
    baseWidth: cfg.height, xp: 0, level: 1,
    // 3D (Carl, Dónut y la Acaparadora): modelo activo, modelos por variante y
    // recorte de respaldo visible hasta que el GLB carga o falla.
    model: null, modelByKey: {}, currentModelKey: cfg.kind === 'donut' ? 'donut' : cfg.kind,
    modelHasEmissive: false, modelMaterials: [], modelFailed: {},
    attrs: { ...(cfg.attrs || { Fuerza: 2, Agilidad: 2, Inteligencia: 1, Carisma: 1, Pies: 3 }) },
  };
  group.position.set(entity.x, 0, entity.z);
  return entity;
}
// --- GLB de la Acaparadora (enemiga; los protagonistas usan rig) ---
const gltfLoader = new GLTFLoader();
const glbPending = new Set(Object.keys(GLB_URLS));
function updateGlbNotice() {
  const status = $('glb-status');
  if (!status) return;
  if (glbPending.size === 0) { status.hidden = true; return; }
  status.hidden = false;
  status.textContent = `Cargando modelos 3D… (${Object.keys(GLB_URLS).length - glbPending.size}/${Object.keys(GLB_URLS).length})`;
}
function showGlbError(url, error) {
  console.error('Failed to load GLB', error);
  const box = $('glb-error');
  if (!box) return;
  const detail = $('glb-error-detail');
  if (detail) detail.textContent = `No se pudo cargar ${url} (${error?.message || 'error de red'}). Se usa el sprite recortado de respaldo para ese personaje.`;
  box.hidden = false;
}
// --- Orientación nativa de los GLB SF3D (verdad empírica del navegador) ---
// Verificado en el navegador por el usuario: solo Carl caminaba al
// revés; Dónut iba bien. Ambos modelos tienen proa nativa -Z, así
// que los tres offsets son Math.PI. La heurística de la cabeza
// (detectNativeYawOffset) es poco fiable: props como el bate de
// Carl sesgan el bbox / el centro de masas en Z y pueden hacerla
// proponer +Z para Carl. Por eso la constante manda y puede avisar
// en consola si difiere de la detección: ese aviso es esperado
// para Carl, no un error. prepareModelGroup() sigue recomputando
// la detección en tiempo de carga solo para registrarla/avisar.
// Hoarder: arranque con 0 (sin verificación en navegador todavía);
// si camina al revés, ajustar a Math.PI según el aviso [GLB] de
// prepareModelGroup() y esta misma regla.
// Con rotation.y = atan2(dirX, dirZ), el eje local +Z apunta al
// movimiento, así que un modelo de proa -Z necesita PI extra.
const MODEL_YAW_OFFSET = { carl: Math.PI, donut: Math.PI, donut_v2: Math.PI, hoarder: 0 };
function detectNativeYawOffset(modelGroup) {
  const ys = [], zs = [];
  modelGroup.traverse((object) => {
    if (!object.isMesh || !object.geometry?.attributes?.position) return;
    const pos = object.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { ys.push(pos.getY(i)); zs.push(pos.getZ(i)); }
  });
  if (!ys.length) return 0;
  const sortedY = [...ys].sort((a, b) => a - b);
  const yThreshold = sortedY[Math.floor(sortedY.length * 0.75)];
  let sum = 0, n = 0;
  for (let i = 0; i < ys.length; i++) if (ys[i] >= yThreshold) { sum += zs[i]; n++; }
  const box = new THREE.Box3().setFromObject(modelGroup);
  const centerZ = (box.min.z + box.max.z) / 2;
  return n && sum / n < centerZ ? Math.PI : 0;
}
function prepareModelGroup(gltf, targetHeight, modelKey = '') {
  const modelGroup = new THREE.Group();
  modelGroup.add(gltf.scene);
  modelGroup.rotation.order = 'YXZ'; // yaw primero: lean/sway quedan en el marco de la proa
  const detectedYawOffset = detectNativeYawOffset(modelGroup);
  const yawOffset = MODEL_YAW_OFFSET[modelKey] ?? detectedYawOffset;
  if (yawOffset !== detectedYawOffset) {
    console.warn(`[GLB] ${modelKey}: MODEL_YAW_OFFSET (${yawOffset}) difiere de la detección (${detectedYawOffset}); se usa la constante.`);
  } else {
    console.info(`[GLB] ${modelKey}: proa nativa ${yawOffset === 0 ? '+Z' : '-Z'} (detección por cabeza), MODEL_YAW_OFFSET=${yawOffset}`);
  }
  const seen = new Set();
  const materials = [];
  let hasEmissive = false;
  modelGroup.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = false;
    for (const m of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const entry = { material: m };
      if (m.color) entry.color = m.color.clone();
      if (m.emissive) {
        hasEmissive = true;
        entry.emissive = m.emissive.getHex();
        entry.emissiveIntensity = m.emissiveIntensity ?? 1;
      }
      materials.push(entry);
    }
  });
  const box = new THREE.Box3().setFromObject(modelGroup);
  const size = box.getSize(new THREE.Vector3());
  const scale = targetHeight / (size.y || 1);
  modelGroup.scale.setScalar(scale);
  const scaledBox = new THREE.Box3().setFromObject(modelGroup);
  const center = scaledBox.getCenter(new THREE.Vector3());
  modelGroup.position.set(-center.x, -scaledBox.min.y, -center.z);
  modelGroup.userData.baseScale = scale;
  modelGroup.userData.minY = scaledBox.min.y;
  modelGroup.userData.basePosition = modelGroup.position.clone();
  modelGroup.userData.hasEmissive = hasEmissive;
  modelGroup.userData.yawOffset = yawOffset;
  modelGroup.userData.detectedYawOffset = detectedYawOffset;
  return { modelGroup, materials, hasEmissive };
}
function activateModel(entity, key) {
  const modelGroup = entity.modelByKey[key];
  if (!modelGroup) return false;
  for (const [otherKey, other] of Object.entries(entity.modelByKey)) {
    other.visible = otherKey === key;
  }
  entity.model = modelGroup;
  entity.modelHasEmissive = modelGroup.userData.hasEmissive;
  entity.modelMaterials = entity.modelMaterialsByKey?.[key] || [];
  if (entity.sprite) entity.sprite.visible = false;
  return true;
}
function loadProtagonistModel(entity, key) {
  const url = GLB_URLS[key];
  gltfLoader.load(url, (gltf) => {
    const { modelGroup, materials, hasEmissive } = prepareModelGroup(gltf, entity.baseWidth, key);
    entity.modelByKey[key] = modelGroup;
    entity.modelMaterialsByKey = entity.modelMaterialsByKey || {};
    entity.modelMaterialsByKey[key] = materials;
    modelGroup.userData.hasEmissive = hasEmissive;
    modelGroup.visible = false;
    entity.group.add(modelGroup);
    glbPending.delete(key);
    updateGlbNotice();
    if (entity.currentModelKey === key) activateModel(entity, key);
  }, undefined, (error) => {
    entity.modelFailed[key] = true;
    glbPending.delete(key);
    updateGlbNotice();
    showGlbError(url, error);
    if (entity.currentModelKey === key && entity.sprite) entity.sprite.visible = true;
  });
}
const carl = createCharacter({
  id: 'carl', name: 'Carl', kind: 'carl', path: ASSETS.carl, height: SPRITE_HEIGHTS.carl,
  maxHp: 100, baseMaxHp: 100, damage: 25, cooldown: 0.45, speed: 4.2, spawn: { x: -6, z: 0 },
  attrs: { Fuerza: 3, Agilidad: 2, Inteligencia: 1, Carisma: 2, Pies: 4 },
});
const donut = createCharacter({
  id: 'donut', name: 'Dónut', kind: 'donut', path: ASSETS.donut, height: SPRITE_HEIGHTS.donut,
  maxHp: 70, baseMaxHp: 70, damage: 18, cooldown: 0.35, speed: 4.2, spawn: { x: -6.8, z: 0.4 },
  attrs: { Fuerza: 1, Agilidad: 3, Inteligencia: 2, Carisma: 3, Pies: 2 },
});
// Carl/Dónut ya no cargan GLB: su representación es el rig (buildRig).
// loadProtagonistModel queda solo para la Acaparadora (ver abajo).
updateGlbNotice();
// --- Hoarder en 3D: precarga en arranque (como los protagonistas) ---
// Solo puede haber una Acaparadora viva a la vez (ver wakeHoarder /
// enterZone), así que el modelo preparado se guarda en caché y se
// entrega al primer spawn; un spawn posterior carga un GLB fresco.
// Si la precarga falla, se muestra el banner #glb-error y el spawn
// reintenta con loadHoarderModel (respaldo: sprite recortado).
let hoarderModelCache = null;
function loadHoarderModel(entity) {
  // loadProtagonistModel es genérico (key + entity): normaliza a
  // entity.baseWidth (= SPRITE_HEIGHTS.hoarder = 2.6, pies en y=0,
  // castShadow) vía prepareModelGroup y oculta el sprite al cargar.
  loadProtagonistModel(entity, 'hoarder');
}
gltfLoader.load(GLB_URLS.hoarder, (gltf) => {
  hoarderModelCache = prepareModelGroup(gltf, SPRITE_HEIGHTS.hoarder, 'hoarder');
  glbPending.delete('hoarder');
  updateGlbNotice();
}, undefined, (error) => {
  glbPending.delete('hoarder');
  updateGlbNotice();
  showGlbError(GLB_URLS.hoarder, error);
});
const characters = [carl, donut];
let activeChar = carl;

const enemies = [];
let enemyCounter = 0;
function makeEnemy(type, spawn) {
  const cfg = ENEMY_TYPES[type];
  const e = createCharacter({
    id: `${type}${++enemyCounter}`, name: cfg.name, kind: type, path: cfg.path,
    height: cfg.height, maxHp: cfg.maxHp, damage: cfg.damage, cooldown: cfg.cooldown,
    speed: cfg.speed, spawn, meshKind: cfg.meshKind,
  });
  e.attackRange = cfg.attackRange; e.chaseRange = cfg.chaseRange; e.xpValue = cfg.xp;
  e.explosive = !!cfg.explosive; e.state = 'alive'; e.deathAt = -10; e.type = type;
  e.boss = !!cfg.boss; e.vomitRange = cfg.vomitRange || 0; e.vomiting = false;
  e.freezeUntil = -10; e.grabbing = false; // Paso E: hielo de Elle / agarre de Juicer
  e.charging = false; e.chargeUntil = -10;
  // Paso F (§12): máquina de estados de la Bola (idle/loop/windup/charge/recover/jammed).
  e.ballState = 'idle'; e.ballStateUntil = nowSeconds() + 0.8; e.ballWaypoint = 0;
  e.pigsRemaining = BALL_PIG_COUNT; e.ballDirX = 1; e.ballDirZ = 0; e.ballJamPaused = false; e.ballJamRemaining = 0; e.lastInvulnToast = -10;
  if (type === 'hoarder') {
    if (hoarderModelCache) {
      const cached = hoarderModelCache; hoarderModelCache = null;
      e.modelByKey.hoarder = cached.modelGroup;
      e.modelMaterialsByKey = { hoarder: cached.materials };
      cached.modelGroup.visible = false;
      e.group.add(cached.modelGroup);
      activateModel(e, 'hoarder');
    } else {
      loadHoarderModel(e);
    }
  }
  enemies.push(e); return e;
}
function removeEnemy(e) {
  const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1);
  scene.remove(e.group);
}

// --- Efectos ---
function showDamageNumber(worldPos, amount, hurt = false) {
  const v = new THREE.Vector3(worldPos.x, worldPos.y + 1.0, worldPos.z).project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'damage-number' + (hurt ? ' hurt' : '');
  el.textContent = String(amount);
  el.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
  $('damage-layer').appendChild(el);
  setTimeout(() => el.remove(), 850);
}
const sparkGeo = new THREE.SphereGeometry(0.05, 6, 6);
const sparks = [];
function spawnSparks(x, y, z, color = 0xffd94d) {
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.set(x, y, z); scene.add(m);
    sparks.push({ mesh: m, life: 0, max: 0.3,
      vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2 + 0.5, vz: (Math.random() - 0.5) * 3 });
  }
}
// Polvo de pasos: reutiliza el sistema de partículas `sparks`
// (malla pequeña, decaimiento de opacidad, sin asignaciones en caliente
// más allá de los 2 meshes por paso).
function spawnDust(x, z, running = false) {
  const count = running ? 4 : 2;
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xb8a888, transparent: true }));
    m.position.set(x, 0.06, z); m.scale.setScalar(running ? 2.3 : 1.6);
    scene.add(m);
    sparks.push({ mesh: m, life: 0, max: running ? 0.55 : 0.45,
      vx: (Math.random() - 0.5) * 1.2, vy: 0.25 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 1.2 });
  }
}
const projectiles = [];
function spawnProjectile(owner, dirX, dirZ) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffc94d }));
  mesh.position.set(owner.x + dirX * 0.4, 0.55, owner.z + dirZ * 0.4);
  scene.add(mesh);
  projectiles.push({ mesh, owner, dx: dirX, dz: dirZ, damage: effectiveDamage(owner), life: 1.2, hostile: false });
}
// Paso F (§12): línea de aviso de la carga de la Bola (telegrafía).
const ballLane = new THREE.Mesh(
  new THREE.BoxGeometry(1, 0.06, 0.6),
  new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.55, depthWrite: false }));
ballLane.visible = false; scene.add(ballLane);
// Línea de aviso del vómito de cucarachas (telegrafía de la jefa).
const hoarderWarning = new THREE.Mesh(
  new THREE.BoxGeometry(1, 0.06, 0.5),
  new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.55, depthWrite: false }));
hoarderWarning.visible = false; scene.add(hoarderWarning);
let shakeUntil = -10, shakeAmp = 0;
function triggerScreenShake(duration = 0.6, amp = 0.35) { shakeUntil = nowSeconds() + duration; shakeAmp = amp; }
function explodeAt(x, z, y = 0.8) {
  for (let i = 0; i < 5; i++) spawnSparks(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2, 0xff5533);
  for (let i = 0; i < 3; i++) spawnSparks(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2, 0xffd94d);
  triggerScreenShake(0.6, 0.35);
}
function spawnCockroachProjectile(owner, dirX, dirZ) {
  const len = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / len, dz = dirZ / len;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x6b4a2a }));
  mesh.position.set(owner.x + dx * 0.5, 1.4, owner.z + dz * 0.5);
  scene.add(mesh);
  projectiles.push({ mesh, owner, dx, dz, damage: 10, life: 1.4, hostile: true, speed: 6.5 });
}
function spawnLavaProjectile(owner, dirX, dirZ) {
  const len = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / len, dz = dirZ / len;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xff6600 }));
  mesh.position.set(owner.x + dx * 0.5, 0.6, owner.z + dz * 0.5);
  scene.add(mesh);
  spawnSparks(mesh.position.x, 0.6, mesh.position.z, 0xff6600);
  projectiles.push({ mesh, owner, dx, dz, damage: owner.damage, life: 1.5, hostile: true, speed: 7 });
}
function flash(entity) {
  // 0.22 s: el parpadeo rojo (emissive o tint de color) y el sacudón
  // de knockback los aplica syncSpriteVisual con decaimiento.
  entity.flashUntil = nowSeconds() + 0.22;
  entity.shakeUntil = nowSeconds() + 0.18;
  entity.flashPoseUntil = poseNow + 0.22;
  entity.shakePoseUntil = poseNow + 0.18;
  if (entity.rig) return; // el tint rojo del rig lo aplica updateRigVisual
  if (entity.model) return; // el pulso de emissive / tint lo aplica syncSpriteVisual
  if (!entity.sprite) return;
  entity.sprite.material.color.set(0xff5555);
}
function squash(entity, kind = 'swipe') {
  // Ataque: ventana de embestida (lunge + stretch) en syncSpriteVisual.
  // kind distingue swing/cast/claw/swipe en la máquina de estados.
  entity.animKind = kind;
  entity.squashUntil = nowSeconds() + 0.15;
  entity.attackUntil = nowSeconds() + 0.22;
  entity.attackPoseUntil = poseNow + 0.22;
}
// Solo enemigos sin un muro por medio (el mismo margen que los proyectiles).
function nearestEnemy(from, maxDist) {
  let best = null, bestD = maxDist;
  for (const e of enemies) {
    if (e.state !== 'alive') continue;
    const d = Math.hypot(e.x - from.x, e.z - from.z);
    if (d < bestD && lineIsFree(from, e, (x, z) => isWalkable(x, z, 0.1))) { bestD = d; best = e; }
  }
  return best;
}
function nearestCharacter(from) {
  let best = null, bestD = Infinity;
  for (const c of characters) {
    if (c.down) continue;
    const d = Math.hypot(c.x - from.x, c.z - from.z);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

// --- Inventario / equipo ---
function effectiveMaxHp(char) {
  let bonus = 0;
  if (state.equipped.amuleto && ITEMS[state.equipped.amuleto].maxHp) bonus += ITEMS[state.equipped.amuleto].maxHp;
  return char.baseMaxHp + (char.level - 1) * 10 + bonus;
}
function effectiveDamage(char) {
  if (char === carl && state.equipped.arma && ITEMS[state.equipped.arma].damage) {
    return char.damage + ITEMS[state.equipped.arma].damage;
  }
  return char.damage;
}
function giveItem(itemId) {
  const def = ITEMS[itemId]; if (!def) return;
  if (itemId === 'corona_patrocinador' && state.inventory[itemId] > 0) { toast('Ya llevas la Corona de patrocinador: solo hay una.'); return; }
  const count = state.inventory[itemId] = (state.inventory[itemId] || 0) + 1;
  toast(`Obtienes: ${def.name} (${def.rarity})${count > 1 ? ` · tienes ${count}` : ''}`);
  if (def.kind === 'arma' && !state.equipped.arma) equipItem(itemId);
  if (def.kind === 'amuleto' && !state.equipped.amuleto) equipItem(itemId);
}
function equipItem(itemId) {
  const def = ITEMS[itemId]; if (!def || !(state.inventory[itemId] > 0)) return;
  state.equipped[def.kind] = itemId; addAudience(3, 'equipar');
  updateHUD(); renderInventory();
}
function unequip(slot) { state.equipped[slot] = null; updateHUD(); renderInventory(); }
function useQuickItem() {
  const { galleta_mascota: cookies = 0, pocion: potions = 0 } = state.inventory;
  if (!cookies && !potions) { toast('No tienes galletas ni pociones. {Pulsa Q|Toca 🍪} para usarlas.'); return; }
  // Para quien tenga menos vida en proporción; la galleta solo sirve a Dónut.
  const share = (c) => c.hp / effectiveMaxHp(c);
  const hurt = characters.filter((c) => !c.down && share(c) < 1).sort((a, b) => share(a) - share(b));
  const target = potions ? hurt[0] : hurt.find((c) => c === donut);
  if (!target) { toast(hurt.length ? 'Las galletas solo curan a Dónut.' : 'Nadie necesita curarse ahora.'); return; }
  if (target === donut && cookies) {
    state.inventory.galleta_mascota--;
    donut.hp = Math.min(effectiveMaxHp(donut), donut.hp + 30);
    toast('Dónut se come una galleta y recupera 30 de vida.');
  } else {
    state.inventory.pocion--;
    target.hp = Math.min(effectiveMaxHp(target), target.hp + 40);
    toast(`${target.name} bebe una poción y recupera 40 de vida.`);
  }
  addAudience(3, 'objeto');
  updateHUD(); renderInventory();
}

// --- XP / niveles (S5) ---
function gainXp(char, amount) {
  char.xp += amount;
  while (char.level < MAX_LEVEL && char.xp >= XP_THRESHOLDS[char.level - 1]) {
    char.level++;
    char.maxHp = effectiveMaxHp(char);
    char.hp = Math.min(char.maxHp, char.hp + 10);
    toast(`¡${char.name} sube al nivel ${char.level}!`);
    addAudience(15, `nivel-${char.id}`);
  }
  updateHUD();
}
function onKill(enemy) {
  for (const c of characters) gainXp(c, enemy.xpValue);
  addAudience(8, 'matar');
  if (enemy.type === 'goblin' && !state.flags.firstGoblinKilled) {
    state.flags.firstGoblinKilled = true; openGuildGate();
    toast('¡Mordecai abre las puertas del Gremio Tutorial!');
    startDialog('first_goblin_done');
  }
  if (enemy.type === 'dozer') { state.flags.dozerDefeated = true; toast('¡Murder Dozer destruido!'); }
  if (enemy.type === 'hoarder') {
    state.flags.hoarderDefeated = true; hoarderWarning.visible = false;
    giveItem('relicia_acaparadora');
    toast('¡La Acaparadora ha caído! El paso hacia adelante queda abierto.');
    startDialog('hoarder_post');
  }
  if (enemy.type === 'juicer') {
    state.flags.juicerDefeated = true; enemy.grabbing = false;
    giveItem('pocion');
    toast('¡The Juicer ha caído! El camino de la escalera está más cerca.');
    startDialog('juicer_post');
  }
  if (enemy.type === 'ball') {
    state.flags.ballPopped = true;
    ballLane.visible = false; hideSpeedbump();
    giveItem('pocion');
    toast('¡La Bola de Jabalíes reventada! El descenso al piso 2 está abierto.');
    startDialog('ball_post');
  }
  const loot = LOOT_TABLE[Math.floor(Math.random() * LOOT_TABLE.length)];
  giveItem(loot);
}

// --- Audiencia (S6) ---
function addAudience(points, source) {
  const now = nowSeconds();
  if (source && state.lastAudienceSource[source] && now - state.lastAudienceSource[source] < 5 && source !== 'matar') {
    // acciones variadas: no acumular la misma fuente en ráfaga
    if (source === 'esquivar') return;
  }
  state.lastAudienceSource[source] = now;
  state.audience = clamp(state.audience + points, 0, 100);
  state.audiencePeak = Math.max(state.audiencePeak || 0, state.audience);
  updateHUD();
  // Desde el descenso la barra ya no se vacía: su valor es la audiencia final.
  if (state.audience >= 100 && !state.flags.descentStarted) {
    state.audience = 0;
    toast('🎁 ¡Audiencia al 100%! El Sistema regala un paquete de patrocinador.');
    giveItem('corona_patrocinador'); giveItem('pocion');
    updateHUD();
  }
}

// --- Daño ---
// Paso E (§11): momento guionizado — Dónut muerde el cuello de Juicer y
// Carl se salva con un mínimo de vida; Dónut queda malherida (15% de HP).
function applyJuicerGrabSave() {
  const juicer = enemies.find((e) => e.type === 'juicer' && e.state === 'alive');
  if (juicer) juicer.grabbing = false;
  carl.down = false; carl.hp = Math.max(20, carl.hp - 15);
  donut.down = false; donut.hp = Math.ceil(effectiveMaxHp(donut) * 0.15);
  spawnSparks(carl.x, 1.2, carl.z, 0xff5533); spawnSparks(donut.x, 0.8, donut.z, 0x66ccff);
  triggerScreenShake(0.4, 0.25);
  toast('¡Dónut muerde el cuello de The Juicer! Carl se libera, pero Dónut queda malherida.');
  updateHUD(); saveGame();
}
// Paso E (§11): segundo agarre — Dónut vuelve a morder y cae (down).
function applyJuicerGrab33() {
  const juicer = enemies.find((e) => e.type === 'juicer' && e.state === 'alive');
  if (juicer) juicer.grabbing = false;
  carl.down = false; carl.hp = Math.max(Math.ceil(effectiveMaxHp(carl) * 0.3), carl.hp - 10);
  donut.hp = 0; donut.down = true; donut.downAt = nowSeconds();
  spawnSparks(donut.x, 0.8, donut.z, 0x66ccff);
  if (activeChar === donut && !carl.down) handOver(donut, carl);
  toast('Dónut muerde de nuevo… y cae malherida. ¡Termina con The Juicer, Carl!');
  updateHUD(); saveGame();
}
function detonate(enemy) {
  spawnSparks(enemy.x, 0.6, enemy.z, 0xff5533);
  for (const c of characters) {
    if (c.down || nowSeconds() < c.dodgeUntil) continue;
    if (Math.hypot(c.x - enemy.x, c.z - enemy.z) <= 2.2) {
      damageCharacter(c, 20, enemy.x, enemy.z);
    }
  }
}
function damageEnemy(enemy, amount, fromX, fromZ) {
  if (enemy.state !== 'alive') return;
  // Paso F (§12): en marcha (idle/loop/windup/charge/recover) la Bola es
  // invulnerable; solo se castiga atascada (jammed) contra el Speedbump.
  if (enemy.type === 'ball' && enemy.ballState !== 'jammed') {
    spawnSparks(enemy.x, 1.1, enemy.z, 0xffd94d);
    if (nowSeconds() - enemy.lastInvulnToast > 1.5) {
      enemy.lastInvulnToast = nowSeconds();
      toast('La Bola rueda sin parar: ¡invulnerable! Atáscala con el Speedbump.', 'bola');
    }
    return;
  }
  enemy.hp -= amount;
  const dx = enemy.x - fromX, dz = enemy.z - fromZ;
  const d = Math.hypot(dx, dz) || 1;
  if (enemy.type !== 'ball') { enemy.kx += (dx / d) * 4.5; enemy.kz += (dz / d) * 4.5; }
  flash(enemy); spawnSparks(enemy.x, 0.6, enemy.z);
  showDamageNumber(new THREE.Vector3(enemy.x, 0, enemy.z), amount);
  // Paso F (§12): cada golpe válido en jammed revienta un cerdo.
  if (enemy.type === 'ball' && enemy.ballState === 'jammed') {
    const pigsLeft = Math.max(0, Math.ceil(enemy.hp / BALL_PIG_HP));
    if (pigsLeft < enemy.pigsRemaining) {
      enemy.pigsRemaining = pigsLeft;
      if (enemy.ballMesh) {
        const heads = enemy.ballMesh.userData.pigHeads || [];
        for (let hi = heads.length - 1; hi >= 0; hi--) if (heads[hi].visible) { heads[hi].visible = false; break; }
      }
      spawnSparks(enemy.x, 1.1, enemy.z, 0xff88aa); triggerScreenShake(0.25, 0.2);
      toast(pigsLeft > 0 ? `¡Un cerdo revienta! Quedan ${pigsLeft} en la Bola.` : '¡El último cerdo revienta!', 'cerdos');
    }
  }
  if (enemy.hp <= 0) {
    enemy.state = 'dying'; enemy.deathAt = nowSeconds();
    if (enemy.sprite) enemy.sprite.material.transparent = true;
    if (enemy.type === 'hoarder') hoarderWarning.visible = false;
    if (enemy.explosive) detonate(enemy);
    onKill(enemy);
  } else if (enemy.type === 'hoarder' && !dialogOpen) {
    // Interludes de súplica: 66% y 33% de vida, una sola vez cada una.
    if (!state.flags.hoarderPlead66 && enemy.hp <= enemy.maxHp * 0.66) {
      state.flags.hoarderPlead66 = true; startDialog('hoarder_plead66');
    } else if (!state.flags.hoarderPlead33 && enemy.hp <= enemy.maxHp * 0.33) {
      state.flags.hoarderPlead33 = true; startDialog('hoarder_plead33');
    }
  } else if (enemy.type === 'juicer' && !dialogOpen) {
    // Paso E (§11): agarre a umbrales de vida — Dónut muerde el cuello y
    // Carl se salva; Dónut queda malherida (66%) y cae (33%).
    if (!state.flags.juicerGrab66 && enemy.hp <= enemy.maxHp * 0.66) {
      state.flags.juicerGrab66 = true; enemy.grabbing = true;
      startDialog('juicer_grab', applyJuicerGrabSave);
    } else if (!state.flags.juicerGrab33 && enemy.hp <= enemy.maxHp * 0.33) {
      state.flags.juicerGrab33 = true; enemy.grabbing = true;
      startDialog('juicer_grab33', applyJuicerGrab33);
    }
  }
}
function damageCharacter(char, amount, fromX, fromZ) {
  if (char.down || nowSeconds() < char.dodgeUntil) return;
  char.hp = Math.max(0, char.hp - amount);
  const dx = char.x - fromX, dz = char.z - fromZ;
  const d = Math.hypot(dx, dz) || 1;
  char.kx += (dx / d) * 3.5; char.kz += (dz / d) * 3.5;
  flash(char);
  triggerHitstop(0.04); // hitstop de flinch: congela la pose 40 ms
  showDamageNumber(new THREE.Vector3(char.x, 0, char.z), amount, true);
  updateHUD();
  if (char.hp <= 0) {
    char.down = true; char.downAt = nowSeconds(); // syncSpriteVisual aplana sprite o modelo
    if (char === activeChar) {
      const topic = mounted ? 'moto' : undefined; // sustituye al aviso de bajarse
      if (mounted) dismountMoto(); // sin conductor no se sigue montado
      const other = characters.find((c) => c !== char);
      if (other && !other.down) { toast(`¡Ha caído ${char.name}! Cambias a ${other.name}`, topic); handOver(char, other); }
      else toast(`¡${char.name} ha caído!`, topic);
    }
  }
}
// Al caer el activo, el otro toma el control. Desde otra sala acude junto al
// caído: el control no salta a una sala lejana (ni a la cura de una segura).
function handOver(fallen, other) {
  if (zoneAt(other.x, other.z) !== zoneAt(fallen.x, fallen.z)) { other.x = fallen.x; other.z = fallen.z; }
  setActive(other);
}
function tryAttack(char, aimDir = null) {
  if (mounted) return false;
  // En la evacuación hay enemigos dentro del refugio: allí sí se puede atacar.
  const defending = evacuationActive && state.currentZone === 'refugio';
  if (state.started && isSafeZone() && !defending) {
    // Sala segura: atacar está prohibido; el Sistema lo vigila (D2 / §9).
    toast('Prohibido atacar en una sala segura: el Sistema lo vigila.');
    return false;
  }
  if (char.down || nowSeconds() - char.lastAttack < char.cooldown) return false;
  char.lastAttack = nowSeconds();
  const kind = char.kind === 'carl' ? 'swing' : (state.flags.donutPrincess ? 'cast' : 'claw');
  squash(char, kind);
  if (kind === 'cast') spawnSparks(char.x, 0.8, char.z, 0xffc94d);
  let dx = aimDir ? aimDir.x : char.dirX, dz = aimDir ? aimDir.z : char.dirZ;
  const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  char.dirX = dx; char.dirZ = dz;
  if (dx < -0.1) char.facing = -1; else if (dx > 0.1) char.facing = 1;
  if (char.kind === 'carl') {
    let hitAny = false;
    for (const e of [...enemies]) {
      if (e.state !== 'alive') continue;
      const ex = e.x - char.x, ez = e.z - char.z;
      const d = Math.hypot(ex, ez);
      if (d <= 1.45 && d > 0 && (ex / d) * dx + (ez / d) * dz > 0.4) {
        hitAny = true;
        damageEnemy(e, effectiveDamage(char), char.x, char.z);
      }
    }
    if (hitAny) triggerHitstop(0.06); // hitstop de contacto del golpe de Carl
  } else if (char.kind === 'donut') {
    if (!state.flags.donutPrincess) {
      // Antes de la galleta de mascota Dónut no dispara: garra melee
      // débil (mismo bucle que Carl, alcance ~1.2, daño 0.4x y
      // cooldown algo mayor: +0.25 s sobre char.cooldown).
      char.lastAttack = nowSeconds() + 0.25;
      for (const e of [...enemies]) {
        if (e.state !== 'alive') continue;
        const ex = e.x - char.x, ez = e.z - char.z;
        const d = Math.hypot(ex, ez);
        if (d <= 1.2 && d > 0 && (ex / d) * dx + (ez / d) * dz > 0.4) damageEnemy(e, effectiveDamage(char) * 0.4, char.x, char.z);
      }
    } else {
      spawnProjectile(char, dx, dz);
    }
  }
  return true;
}
function tryDodge(char, inputVec) {
  if (mounted) return;
  const now = nowSeconds();
  if (char.down || now - char.lastDodge < 1.2 || now < char.dodgeUntil) return;
  let dx = inputVec && Math.hypot(inputVec.x, inputVec.z) > 0.1 ? inputVec.x : char.dirX;
  let dz = inputVec && Math.hypot(inputVec.x, inputVec.z) > 0.1 ? inputVec.z : char.dirZ;
  const len = Math.hypot(dx, dz) || 1;
  char.dodgeDirX = dx / len; char.dodgeDirZ = dz / len;
  char.dirX = char.dodgeDirX; char.dirZ = char.dodgeDirZ;
  char.lastDodge = now; char.dodgeStart = now; char.dodgeUntil = now + 0.18;
  char.dodgePoseStart = poseNow; char.dodgePoseUntil = poseNow + 0.18;
  if (dx < -0.1) char.facing = -1; else if (dx > 0.1) char.facing = 1;
  addAudience(2, 'esquivar');
}

// --- HUD / inventario UI ---
function updateHUD() {
  for (const c of characters) {
    const fill = $(`hp-${c.id}-fill`), text = $(`hp-${c.id}-text`), xp = $(`xp-${c.id}-text`);
    if (!fill) continue;
    const maxHp = effectiveMaxHp(c);
    const pct = Math.max(0, (c.hp / maxHp) * 100);
    fill.style.width = pct + '%'; fill.classList.toggle('low', pct <= 30);
    text.textContent = `${Math.ceil(c.hp)} / ${maxHp}`;
    xp.textContent = `Nv. ${c.level} · ${c.xp} XP`;
  }
  $('portrait-carl').classList.toggle('active', activeChar === carl);
  $('portrait-donut').classList.toggle('active', activeChar === donut);
  $('audience-fill').style.width = state.audience + '%';
  $('audience-text').textContent = `${state.audience} / 100`;
  if (state.currentZone) $('zone-label').textContent = zoneById[state.currentZone].name;
  const survivorsEl = $('survivors-label');
  if (survivorsEl) survivorsEl.textContent = `Supervivientes: ${(state.survivors ?? 5214).toLocaleString('en-US')}`;
  const countdownEl = $('countdown-label');
  if (countdownEl) countdownEl.textContent = 'Día 1 de 5';
  updateEvacuationHUD(); updateStairVisual();
}
function setActive(char) { if (mounted && char !== carl) return; if (!char.down) { activeChar = char; updateHUD(); } }
function renderInventory() {
  $('equip-arma').textContent = state.equipped.arma ? ITEMS[state.equipped.arma].name : '—';
  $('equip-amuleto').textContent = state.equipped.amuleto ? ITEMS[state.equipped.amuleto].name : '—';
  $('attrs-char').textContent = `(${activeChar.name})`;
  const attrsList = $('attrs-list'); attrsList.textContent = '';
  for (const [k, v] of Object.entries(activeChar.attrs)) {
    const row = document.createElement('div');
    const b = document.createElement('b'); b.textContent = `${k}: `;
    row.append(b, document.createTextNode(`${v}${k === 'Pies' ? ' 🦶 (oficial del Sistema)' : ''}`));
    attrsList.appendChild(row);
  }
  const grid = $('inventory-grid'); grid.textContent = '';
  const ids = Object.keys(state.inventory).filter((id) => state.inventory[id] > 0);
  if (!ids.length) {
    const p = document.createElement('p'); p.textContent = 'Nada todavía. Mata goblins y consigue botín.';
    grid.appendChild(p);
  }
  for (const id of ids) {
    const def = ITEMS[id];
    const card = document.createElement('div');
    card.className = `inv-card rarity-${def.rarity}`;
    const h4 = document.createElement('h4'); h4.textContent = `${def.name} `;
    const small = document.createElement('small');
    small.style.color = RARITY_COLORS[def.rarity]; small.textContent = `(${def.rarity})`;
    h4.appendChild(small);
    const desc = document.createElement('p'); desc.textContent = inputText(def.desc);
    const qty = document.createElement('p'); qty.textContent = `Cantidad: ${state.inventory[id]}`;
    const btn = document.createElement('button'); btn.type = 'button';
    if (def.kind === 'consumable') { btn.textContent = 'Usar'; btn.dataset.use = id; }
    else if (def.kind === 'quest') { btn.textContent = 'Misión: entrégalo a Rory'; btn.disabled = true; }
    else { btn.textContent = 'Equipar'; btn.dataset.equip = id; }
    card.append(h4, desc, qty, btn);
    grid.appendChild(card);
  }
  grid.querySelectorAll('[data-equip]').forEach((b) => b.addEventListener('click', () => equipItem(b.dataset.equip)));
  grid.querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.use === 'dynamite') { wakeHoarder(); }
    else if (b.dataset.use === 'galleta_mascota' && donut.hp < effectiveMaxHp(donut)) {
      state.inventory.galleta_mascota--; donut.hp = Math.min(effectiveMaxHp(donut), donut.hp + 30); toast('Dónut recupera 30 de vida.');
    } else if (b.dataset.use === 'pocion' && activeChar.hp < effectiveMaxHp(activeChar)) {
      state.inventory.pocion--; activeChar.hp = Math.min(effectiveMaxHp(activeChar), activeChar.hp + 40); toast(`${activeChar.name} recupera 40 de vida.`);
    } else toast('Ya estás al máximo.');
    updateHUD(); renderInventory();
  }));
}
function openInventory() { renderInventory(); $('inventory-overlay').hidden = false; }
function closeInventory() { $('inventory-overlay').hidden = true; }
$('inventory-btn').addEventListener('click', openInventory);
$('inventory-close-btn').addEventListener('click', closeInventory);
$('quick-use-btn').addEventListener('click', useQuickItem);
$('unequip-arma').addEventListener('click', () => unequip('arma'));
$('unequip-amuleto').addEventListener('click', () => unequip('amuleto'));
$('portrait-carl').addEventListener('click', () => setActive(carl));
$('portrait-donut').addEventListener('click', () => setActive(donut));
// Con un dedo en el joystick el navegador no genera `click` para el segundo:
// en táctil la acción sale de `touchend`. Su preventDefault evita además un
// `click` posterior que caería sobre el diálogo recién abierto.
function onTap(id, action) {
  $(id).addEventListener('touchend', (event) => { event.preventDefault(); action(); });
  $(id).addEventListener('click', action);
}
onTap('switch-btn', () => setActive(activeChar === carl ? donut : carl));
onTap('attack-btn', () => tryAttack(activeChar));
onTap('dodge-btn', () => tryDodge(activeChar, currentInput()));
onTap('quick-btn', useQuickItem);
onTap('interact-btn', interact);
onTap('interact-prompt', interact);

// --- Diálogo ---
let dialogOpen = false, dialogData = null, dialogIndex = 0, dialogOnEnd = null;
function startDialog(id, onEnd) {
  const data = DIALOGS[id];
  if (!data) { toast(`No se encuentra el diálogo «${id}».`); return; }
  dialogData = data; dialogIndex = 0; dialogOnEnd = onEnd || null;
  dialogOpen = true; $('dialog-overlay').hidden = false;
  $('dialog-choices').innerHTML = '';
  renderDialogLine();
  addAudience(1, `dialogo-${id}`);
}
function renderDialogLine() {
  const line = dialogData.lines[dialogIndex];
  $('dialog-name').textContent = line.name;
  $('dialog-text').textContent = inputText(line.text);
  const dialogImage = $('dialog-image');
  if (line.image) {
    dialogImage.src = line.image;
    dialogImage.alt = line.name;
    dialogImage.hidden = false;
  } else {
    dialogImage.hidden = true;
    dialogImage.removeAttribute('src');
    dialogImage.alt = '';
  }
  $('dialog-next-btn').style.display = '';
  $('dialog-next-btn').textContent = onLastDialogLine() ? 'Cerrar ✕' : 'Siguiente ▶';
  if (onLastDialogLine() && dialogData.choices) showDialogChoices();
}
function onLastDialogLine() { return dialogIndex === dialogData.lines.length - 1; }
function showDialogChoices() {
  const wrap = $('dialog-choices'); wrap.innerHTML = '';
  for (const [i, choice] of dialogData.choices.entries()) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = inputText(choice.text);
    const key = document.createElement('span'); // tecla que la elige (ver keydown)
    key.className = 'solo-teclado'; key.textContent = `${i + 1}. `; btn.prepend(key);
    btn.addEventListener('click', () => applyDialogChoice(choice));
    wrap.appendChild(btn);
  }
  $('dialog-next-btn').style.display = 'none';
}
function applyDialogChoice(choice) {
  if (choice.paralyzeFrankMaggie) paralyzeFrankMaggie();
  if (choice.escapeMoto) state.flags.frankMaggieEscape = 'moto';
  if (choice.escapeFoot) state.flags.frankMaggieEscape = 'foot';
  if (choice.buildMoto) buildMoto();
  if (choice.setFlag) state.flags[choice.setFlag] = true;
  if (choice.setFlag === 'evacuationStarted') startEvacuation();
  if (choice.giveItem) giveItem(choice.giveItem);
  if (choice.heal) { for (const c of characters) c.hp = effectiveMaxHp(c); }
  if (choice.audience) addAudience(choice.audience, `eleccion-${choice.setFlag || choice.text}`);
  if (choice.spawnDozer) spawnMissingBoss('pasillo');
  if (choice.response) {
    dialogData = { ...dialogData, lines: choice.response, choices: undefined };
    dialogIndex = 0; $('dialog-choices').innerHTML = '';
    renderDialogLine();
  } else endDialog();
  updateHUD();
}
function endDialog() {
  dialogOpen = false; $('dialog-overlay').hidden = true;
  $('dialog-choices').innerHTML = '';
  const cb = dialogOnEnd; dialogOnEnd = null; dialogData = null;
  if (cb) cb();
}
// Cambia la variante de Dónut ('donut' | 'donut_v2'): solo cambia el
// retrato (cutout). La representación 3D sigue siendo el mismo rig;
// el flag donutPrincess gobierna el ataque 'cast' (ver tryAttack).
function setDonutSprite(key) {
  if (!ASSETS[key]) return;
  donut.currentModelKey = key;
  const portrait = $('donut-portrait-img');
  if (portrait) portrait.src = ASSETS[key];
}
function onDonutPrincess() {
  state.flags.donutPrincess = true;
  setDonutSprite('donut_v2');
  toast('The Royal Court of Princess Donut');
  updateHUD(); saveGame();
}
function maybeTriggerGuildLoot() {
  if (dialogOpen || state.flags.donutPrincess || state.flags.guildLootShown) return;
  if (!state.flags.guildTalked && !state.flags.dozerHuntDeclined) return;
  state.flags.guildLootShown = true;
  startDialog('guild_loot', onDonutPrincess);
}
function advanceDialog() {
  if (!dialogOpen) return;
  if (!onLastDialogLine()) { dialogIndex++; renderDialogLine(); }
  else if (!dialogData.choices) endDialog(); // con opciones hay que elegir una
}
$('dialog-next-btn').addEventListener('click', advanceDialog);
$('dialog-skip-btn').addEventListener('click', endDialog);

// --- NPCs ---
const NPC_COLORS = ['#7b5cff', '#2a9d8f', '#e76f51', '#e9c46a', '#4da3ff', '#b45cff', '#37c26a'];
function addNpc(id, dialogId, name, x, z, initials) {
  const sprite = makeInitialsSprite(initials, NPC_COLORS[Math.abs([...id].reduce((a, c) => a + c.charCodeAt(0), 0)) % NPC_COLORS.length]);
  const group = new THREE.Group(); group.add(sprite); scene.add(group);
  group.position.set(x, 0, z); showWithZone(group, x, z);
  return { id, dialogId, name, x, z, sprite, group };
}
const NPCS = [
  addNpc('mordecai', 'guild_mordecai', 'Mordecai', 0.5, -3.0, 'M'), // tras la barrera z=-1.4 (radio de E: 1.7, inaccesible desde el sur)
  addNpc('rory', 'workshop_rory', 'Rory', 13.2, 6.2, 'R'),
  addNpc('lorelai', 'workshop_lorelai', 'Lorelai', 15.8, 6.2, 'L'),
  addNpc('marta', 'cafe_marta', 'Marta', 5, 3.6, 'Ma'),
  addNpc('pedro', 'cafe_pedro', 'Pedro', 9, 3.6, 'Pe'),
  addNpc('imani', 'refugio_imani', 'Imani C.', -7.5, 5, 'I'),
  addNpc('brandon', 'refugio_brandon', 'Brandon', -5.5, 5.2, 'B'),
  addNpc('chris', 'refugio_chris', 'Chris', -4.2, 5, 'C'),
  addNpc('yolanda', 'refugio_yolanda', 'Yolanda', -7.5, 6.8, 'Y'),
  addNpc('elle', 'refugio_elle', 'Elle', -5.5, 6.8, 'E'),
  addNpc('agatha', 'refugio_agatha', 'Agatha', -4.2, 6.8, 'A'),
  addNpc('jack', 'refugio_jack', 'Jack', -6.5, 4.3, 'J'),
  // D2 (carl.md §9): crawlers cazadores en la cafetería, sala segura.
  addNpc('frank', 'frank_maggie_encounter', 'Frank', 7, 2.6, 'F'),
  addNpc('maggie', 'frank_maggie_encounter', 'Maggie', 8.3, 2.6, 'Ma'),
];
const frankNpc = NPCS.find((n) => n.id === 'frank');
const maggieNpc = NPCS.find((n) => n.id === 'maggie');
const FRANK_MAGGIE = [frankNpc, maggieNpc];
const TRAP_POS = { x: 7.6, z: 2.0 }; // entre Frank/Maggie y la puerta norte (x 6..8, z 1.25)
// Anillo de parálisis del Sistema sobre cada NPC: visible solo al paralizar.
for (const npc of FRANK_MAGGIE) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 24),
    new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; ring.visible = false;
  npc.group.add(ring); npc.paralysisRing = ring; npc.paralyzed = false;
}
// Trampa explosiva de Carl (D2): caja + dinamita goblin + faro parpadeante.
// Sin asset externo; oculta hasta que Carl la deja al huir.
const trapGroup = new THREE.Group();
{
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b5227, roughness: 0.85 });
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xb03a30, roughness: 0.7 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.55), crateMat);
  base.position.y = 0.18; base.castShadow = true; trapGroup.add(base);
  for (let i = -1; i <= 1; i++) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.55, 8), stickMat);
    stick.position.set(i * 0.22, 0.55, 0); stick.rotation.z = 0.25; stick.castShadow = true; trapGroup.add(stick);
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xff5544, emissive: 0xff2222, emissiveIntensity: 1.5, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), lampMat);
  lamp.position.set(0, 0.85, 0); trapGroup.add(lamp); trapGroup.userData.lampMat = lampMat;
  trapGroup.position.set(TRAP_POS.x, 0, TRAP_POS.z); trapGroup.visible = false; scene.add(trapGroup);
}
function setFrankMaggieParalyzedVisual() {
  for (const npc of FRANK_MAGGIE) {
    npc.paralyzed = true;
    if (npc.sprite) npc.sprite.material.color.set(0x8fb8ff);
    if (npc.paralysisRing) npc.paralysisRing.visible = true;
  }
}
function resetFrankMaggieState() {
  for (const npc of FRANK_MAGGIE) {
    npc.paralyzed = false;
    if (npc.sprite) npc.sprite.material.color.set(0xffffff);
    if (npc.paralysisRing) npc.paralysisRing.visible = false;
  }
  trapGroup.visible = false;
}
function applyFrankMaggieVisuals() {
  if (state.flags.frankMaggieParalyzed) setFrankMaggieParalyzedVisual();
  if (state.flags.frankMaggieTrapSet) trapGroup.visible = true;
}
function paralyzeFrankMaggie() {
  if (state.flags.frankMaggieParalyzed) return;
  state.flags.frankMaggieParalyzed = true;
  setFrankMaggieParalyzedVisual();
  for (const npc of FRANK_MAGGIE) spawnSparks(npc.x, 0.8, npc.z, 0x66ccff);
  toast('⚡ Sistema: ¡Atacar en una sala segura está prohibido! Frank y Maggie quedan paralizados.');
  updateHUD(); saveGame();
}
function isSafeZone() {
  return !!state.currentZone && !!zoneById[state.currentZone]?.safe;
}
function afterFrankMaggieEncounter() {
  // Al cerrar el encuentro (elección u «Saltar»): si Maggie ya intentó
  // atacar, sigue la trampa; si no, se puede reintentar hablando con ellos.
  if (state.flags.frankMaggieParalyzed && !state.flags.frankMaggieEscaped) startTrapDialog();
}
function startTrapDialog() {
  startDialog(state.flags.motoBuilt ? 'frank_maggie_trap_moto' : 'frank_maggie_trap_foot', escapeFrankMaggie);
}
function escapeFrankMaggie() {
  if (!state.flags.frankMaggieEscaped || state.flags.frankMaggieTrapSet) return; // «Saltar» sin elegir: sin huida
  state.flags.frankMaggieTrapSet = true;
  if (!state.flags.frankMaggieParalyzed) paralyzeFrankMaggie();
  trapGroup.visible = true;
  explodeAt(TRAP_POS.x, TRAP_POS.z, 0.8); // la trampa queda activa: destello y aviso, sin daño
  if (state.flags.motoBuilt) {
    motoPos = { x: 7, z: 2.0 }; carl.x = 7; carl.z = 2.0; donut.x = 7; donut.z = 2.0;
    mounted = false; mountMoto(); // reutiliza el montaje D1 (sidecar, x1.8)
    if (mounted) toast('¡Carl arranca la moto de carbón y huye con Dónut en el sidecar! Frank y Maggie quedan paralizados.');
    else { carl.x = 7; carl.z = 1.6; donut.x = 6.2; donut.z = 1.6; toast('Sin moto disponible: Carl y Dónut salen a pie por la puerta norte.'); }
  } else {
    carl.x = 7; carl.z = 1.6; donut.x = 6.2; donut.z = 1.6;
    toast('Sin moto construida: Carl y Dónut dejan la trampa y salen a pie por la puerta norte.');
  }
  updateHUD(); saveGame();
}
// --- Moto de carbón con sidecar (D1 / S4) ---
// Vehículo de primitivas (sin asset externo), padre = motoGroup.
// La proa local es +X; la rotación se ajusta en updateMotoVisual.
const MOTO_HOME = { x: 14.5, z: 7.5 };
let motoPos = { ...MOTO_HOME };
let mounted = false;
function buildCoalMotoVisual() {
  const group = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.55, metalness: 0.6 });
  const coal = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.8, metalness: 0.3 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.85, metalness: 0.3 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x5a2e22, roughness: 0.9 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffcc44, emissiveIntensity: 1.2, roughness: 0.4 });
  const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; group.add(mesh); return mesh; };
  add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.5), iron), 0, 0.48, 0); // chasis
  add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.44), coal), 0.25, 0.72, 0); // depósito de carbón
  add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.44), seatMat), -0.55, 0.68, 0); // asiento de Carl
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.45, 10), iron), 0.85, 0.75, 0); // chimenea
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.16, 18);
  for (const wx of [-0.68, 0.68]) { const w = add(new THREE.Mesh(wheelGeo, coal), wx, 0.35, 0); w.rotation.x = Math.PI / 2; }
  const stem = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.45, 8), iron), 0.68, 0.75, 0); stem.rotation.z = -0.35;
  const bar = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), iron), 0.78, 0.95, 0); bar.rotation.x = Math.PI / 2;
  add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), lampMat), 0.95, 0.82, 0); // faro
  add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.5, 0.5), rust), -0.1, 0.55, 0.62); // sidecar
  add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.42), seatMat), -0.1, 0.86, 0.62); // asiento del sidecar (Dónut)
  const sideWheel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 16), coal), -0.35, 0.28, 0.62); sideWheel.rotation.x = Math.PI / 2;
  group.visible = false;
  group.position.set(motoPos.x, 0, motoPos.z);
  scene.add(group);
  return group;
}
const motoGroup = buildCoalMotoVisual();
function nearMoto() {
  return !!state.flags.motoBuilt && Math.hypot(activeChar.x - motoPos.x, activeChar.z - motoPos.z) <= 1.7;
}
function updateMotoVisual() {
  if (!state.flags.motoBuilt) { motoGroup.visible = false; return; }
  motoGroup.visible = true;
  if (mounted) {
    motoGroup.position.set(carl.x, 0, carl.z);
    if (carl.dirX || carl.dirZ) motoGroup.rotation.y = Math.atan2(-carl.dirZ, carl.dirX);
  } else {
    motoGroup.position.set(motoPos.x, 0, motoPos.z);
  }
}
function buildMoto() {
  if (state.flags.motoBuilt) return;
  if (!((state.inventory.estimulo_vapor || 0) > 0)) { toast('Necesitas el estímulo de vapor para encargar la moto.'); return; }
  state.inventory.estimulo_vapor--;
  if (state.inventory.estimulo_vapor <= 0) delete state.inventory.estimulo_vapor;
  state.flags.motoBuilt = true;
  motoPos = { ...MOTO_HOME };
  motoGroup.visible = true;
  toast('¡Rory y Lorelai han construido la moto de carbón con sidecar! {Pulsa E junto a la moto|Acércate a la moto y toca «🛵 Montar»} para montar.');
  addAudience(5, 'moto-construida');
  updateHUD(); renderInventory(); saveGame();
}
function mountMoto() {
  if (!state.flags.motoBuilt || mounted || dialogOpen || !state.started) return;
  if (!nearMoto()) { toast('Acércate a la moto de carbón para montar.'); return; }
  if (carl.down || donut.down) { toast('No podéis montar con alguien caído.'); return; }
  mounted = true;
  carl.x = motoPos.x; carl.z = motoPos.z;
  donut.x = carl.x; donut.z = carl.z;
  carl.group.visible = false; donut.group.visible = false;
  setActive(carl);
  updateMotoVisual(); updateHUD();
  toast('Carl conduce y Dónut va en el sidecar. {Pulsa E|Toca «🛵 Bajar»} para bajar.', 'moto');
}
function dismountMoto() {
  if (!mounted) return;
  mounted = false;
  motoPos = { x: carl.x, z: carl.z };
  // Dónut sale detrás de Carl, a lo largo de la dirección de marcha.
  // A pasos cortos, para que un muro o una caja la detengan.
  donut.x = carl.x; donut.z = carl.z;
  for (let i = 0; i < 3; i++) tryMove(donut, -(carl.dirX || 1) * 0.3, -(carl.dirZ || 0) * 0.3);
  carl.group.visible = true; donut.group.visible = true;
  updateMotoVisual(); updateHUD();
  toast('Habéis bajado de la moto de carbón.', 'moto');
  saveGame();
}
// Entre la moto y un NPC gana lo más cercano: Rory y Lorelai están junto a ella.
function motoNearerThanNpcs() {
  const distance = (p) => Math.hypot(activeChar.x - p.x, activeChar.z - p.z);
  return nearMoto() && NPCS.every((npc) => distance(motoPos) <= distance(npc));
}
let nearestNpc = null;
// Acción disponible para el personaje activo, por orden de prioridad. La
// comparten la tecla E, el botón táctil y el aviso: solo se decide aquí.
function currentInteraction() {
  if (isFrozen()) return null;
  if (mounted) return { label: '🛵 Bajar', prompt: '{Presiona E para bajar|Bajar} de la moto', run: dismountMoto };
  // El Speedbump va antes que la escalera: solo hay anillo con la Bola viva.
  if (nearestSpeedbumpSpot) {
    const here = speedbump.placed && Math.hypot(speedbump.x - nearestSpeedbumpSpot.x, speedbump.z - nearestSpeedbumpSpot.z) < 0.1;
    return here ? { label: '🧱 Recoger', prompt: '{Presiona E para recoger|Recoger} el Speedbump', run: tryPlaceSpeedbump }
      : { label: '🧱 Colocar', prompt: '{Presiona E para colocar|Colocar} el Speedbump aquí', run: tryPlaceSpeedbump };
  }
  if (nearStair()) {
    const [label, prompt] = state.flags.floor1Complete ? ['🏆 Resumen', '{Presiona E: ver|Ver} el resumen del piso 1']
      : state.flags.ballPopped ? ['🪜 Bajar', '{Presiona E: bajar|Bajar} al plató de Odette']
      : isStairUnlocked() ? ['🪜 Escalera', '{Presiona E: la|La} Bola de Jabalíes guarda el descenso']
      : ['🪜 Escalera', '{Presiona E: escalera|Escalera} bloqueada (falta Meadow Lark y/o The Juicer)'];
    return { label, prompt, run: tryEnterStair };
  }
  if (motoNearerThanNpcs()) return { label: '🛵 Montar', prompt: '{Presiona E para montar|Montar} en la moto de carbón', run: mountMoto };
  if (nearestNpc) {
    const paralyzed = FRANK_MAGGIE.includes(nearestNpc) && state.flags.frankMaggieParalyzed;
    return { label: '💬 Hablar', prompt: `{Presiona E para hablar|Hablar} con ${nearestNpc.name}${paralyzed ? ' (paralizado por el Sistema)' : ''}`, run: talkToNearestNpc };
  }
  if (canUseDynamiteHere()) return { label: '🧨 Dinamita', prompt: '{Presiona E para usar|Usar} la dinamita goblin y despertar a la Acaparadora', run: wakeHoarder };
  return null;
}
function interact() { currentInteraction()?.run(); }
function updateInteractPrompt() {
  nearestNpc = null;
  for (const npc of NPCS) {
    if (npc.group.visible && Math.hypot(activeChar.x - npc.x, activeChar.z - npc.z) <= 1.7) { nearestNpc = npc; break; }
  }
  // Paso F (§12): Speedbump — nearestSpeedbump() vive más abajo (hoisted);
  // updateSpeedbumpVisual() también.
  nearestSpeedbumpSpot = nearestSpeedbump();
  updateSpeedbumpVisual();
  const action = currentInteraction();
  $('interact-btn').hidden = $('interact-prompt').hidden = !action;
  if (!action) return;
  $('interact-btn').textContent = action.label;
  $('interact-prompt').textContent = inputText(action.prompt);
}
function nearHoarderDoor() { return Math.hypot(activeChar.x - 7, activeChar.z - 6.5) <= 2.2; }
function canUseDynamiteHere() {
  return state.started && !dialogOpen && state.flags.hoarderPreShown && !state.flags.hoarderAwakened
    && !state.flags.hoarderDefeated && (state.inventory.dynamite || 0) > 0
    && (state.currentZone === 'acaparadora' || nearHoarderDoor());
}
function wakeHoarder() {
  if (state.flags.hoarderDefeated || state.flags.hoarderAwakened) return;
  if (!(state.inventory.dynamite > 0)) { toast('No tienes dinamita goblin.'); return; }
  if (!canUseDynamiteHere() && state.currentZone !== 'acaparadora' && !nearHoarderDoor()) {
    toast('La dinamita solo despierta a la Acaparadora junto a la sala oscura.'); return;
  }
  state.inventory.dynamite--;
  state.flags.hoarderAwakened = true; state.flags.hoarderDynamiteUsed = true;
  explodeAt(7, 10, 1.2); explodeAt(7, 6.5, 0.8);
  makeEnemy('hoarder', { x: 7, z: 10 });
  toast('¡BOOM! Algo gigante se despierta en la sala oscura.');
  updateHUD(); renderInventory(); saveGame();
}
function talkToNearestNpc() {
  if (!nearestNpc) return;
  if (nearestNpc.id === 'mordecai') {
    if (!state.flags.guildTalked && !state.flags.dozerHuntDeclined) {
      startDialog('guild_mordecai', () => maybeTriggerGuildLoot()); return;
    }
    if (!state.flags.donutPrincess) { maybeTriggerGuildLoot(); return; }
    // Cacería rechazada: sigue abierta mientras el Dozer viva.
    if (!state.flags.guildTalked && !state.flags.dozerDefeated) { startDialog('guild_hunt_offer'); return; }
    startDialog('guild_mordecai_again'); return;
  }
  if (nearestNpc.id === 'frank' || nearestNpc.id === 'maggie') {
    if (state.flags.frankMaggieEscaped) { startDialog('frank_maggie_after'); return; }
    if (state.flags.frankMaggieParalyzed) { startTrapDialog(); return; }
    startDialog('frank_maggie_encounter', afterFrankMaggieEncounter); return;
  }
  if (nearestNpc.id === 'imani') {
    if (!state.flags.meadowlarkEvacuated && !state.flags.evacuationStarted) { startDialog('refugio_imani_evac'); return; }
    if (!state.flags.imaniBurdenKnown) { startDialog('refugio_imani_burden'); return; }
    startDialog('refugio_imani'); return;
  }
  if (nearestNpc.id === 'rory' || nearestNpc.id === 'lorelai') {
    if (state.flags.motoBuilt) { startDialog('workshop_moto_done'); return; }
    if (state.flags.workshopNegotiated || state.flags.workshopFought || state.flags.lorelaiFamily || state.flags.lorelaiExplosives) {
      startDialog((state.inventory.estimulo_vapor || 0) > 0 ? 'workshop_moto_trade' : 'workshop_moto_no_item');
      return;
    }
  }
  startDialog(nearestNpc.dialogId);
}

// --- Paso E: evacuación de Meadow Lark (§10) + puerta de la escalera (§11) ---
const RESIDENT_COUNT = 10; // representan a los ~40 residentes de la historia
const EVAC_DOOR = { x: -5, z: 3.65 }; // puerta norte del refugio (hacia la entrada)
let evacuationActive = false;
let evacuationReached = 0;
let residents = [];
let evacuationEnemies = [];
let yolandaCoverUntil = 0;
const RESIDENT_SPOTS = [
  { x: -8.3, z: 6.9 }, { x: -7.2, z: 7.1 }, { x: -6.0, z: 7.0 }, { x: -4.8, z: 7.1 }, { x: -3.8, z: 6.9 },
  { x: -8.5, z: 5.3 }, { x: -7.0, z: 5.1 }, { x: -5.3, z: 5.4 }, { x: -4.1, z: 5.2 }, { x: -3.6, z: 4.8 },
];
function buildResidents() {
  for (const r of residents) scene.remove(r.group);
  residents = [];
  RESIDENT_SPOTS.slice(0, RESIDENT_COUNT).forEach((spot, i) => {
    const sprite = makeInitialsSprite(String(i + 1), NPC_COLORS[i % NPC_COLORS.length]);
    const group = new THREE.Group(); group.add(sprite); group.position.set(spot.x, 0, spot.z);
    group.visible = false; scene.add(group);
    residents.push({ x: spot.x, z: spot.z, tx: EVAC_DOOR.x - 0.5 + (i % 4) * 0.33, tz: EVAC_DOOR.z, reached: false, waitUntil: 0, group });
  });
}
function resetEvacuation() {
  evacuationActive = false; evacuationReached = 0; evacuationEnemies = []; yolandaCoverUntil = 0;
  for (const r of residents) { r.reached = false; r.group.visible = false; }
  updateEvacuationHUD();
}
function startEvacuation() {
  if (evacuationActive || state.flags.meadowlarkEvacuated) return;
  state.flags.evacuationStarted = true;
  evacuationActive = true; evacuationReached = 0;
  buildResidents();
  for (const r of residents) { r.group.visible = true; r.waitUntil = nowSeconds() + (residents.indexOf(r) * 0.4); }
  evacuationEnemies = [
    makeEnemy('goblin', { x: -5.2, z: 4.4 }),
    makeEnemy('goblin', { x: -7.2, z: 3.9 }),
    makeEnemy('flame', { x: -3.9, z: 6.0 }),
  ];
  toast('Evacuación de Meadow Lark: escolta a los residentes hasta la puerta norte. Yolanda cubre la retirada.');
  updateHUD(); saveGame();
}
function updateResidents(dt) {
  if (!evacuationActive) return;
  // Escolta: solo avanzan con Carl en el refugio y sin un enemigo encima.
  for (const r of residents) {
    if (r.reached || nowSeconds() < r.waitUntil || state.currentZone !== 'refugio') continue;
    const threatened = enemies.some((e) => e.state === 'alive'
      && Math.hypot(e.x - r.x, e.z - r.z) <= 1.3);
    if (threatened) continue;
    const dx = r.tx - r.x, dz = r.tz - r.z, dist = Math.hypot(dx, dz);
    if (dist <= 0.05) continue;
    tryMove(r, (dx / dist) * 0.55 * dt, (dz / dist) * 0.55 * dt);
    if (r.z <= EVAC_DOOR.z + 0.05) {
      r.reached = true; r.group.visible = false; evacuationReached++;
      spawnSparks(r.x, 0.8, r.z, 0x66ff88);
      if (evacuationReached === Math.ceil(RESIDENT_COUNT / 2) && !state.flags.elleAwakened) {
        state.flags.elleAwakened = true; startDialog('refugio_elle_awakening', freezeEnemiesWithIce);
      }
      if (evacuationReached >= RESIDENT_COUNT) completeEvacuation();
      updateHUD(); saveGame();
    }
  }
}
function freezeEnemiesWithIce() {
  for (const e of enemies) if (e.state === 'alive') { e.freezeUntil = nowSeconds() + 3.5; spawnSparks(e.x, 1.0, e.z, 0x66ccff); }
  toast('¡Elle despierta! El hielo congela a los enemigos unos segundos.');
}
function updateYolandaCover() {
  if (!evacuationActive || nowSeconds() < yolandaCoverUntil) return;
  const yolanda = NPCS.find((n) => n.id === 'yolanda'); if (!yolanda) return;
  const target = enemies.find((e) => e.state === 'alive' && state.currentZone === 'refugio'
    && (Math.hypot(e.x - yolanda.x, e.z - yolanda.z) <= 6
      || residents.some((r) => !r.reached && Math.hypot(e.x - r.x, e.z - r.z) <= 4)));
  if (!target) return;
  yolandaCoverUntil = nowSeconds() + 2.2;
  const dx = target.x - yolanda.x, dz = target.z - yolanda.z, len = Math.hypot(dx, dz) || 1;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffd94d }));
  mesh.position.set(yolanda.x + (dx / len) * 0.4, 1.1, yolanda.z + (dz / len) * 0.4); scene.add(mesh);
  projectiles.push({ mesh, owner: yolanda, dx: dx / len, dz: dz / len, damage: 12, life: 1.2, hostile: false, speed: 12 });
  spawnSparks(yolanda.x, 1.1, yolanda.z, 0xffd94d);
}
function completeEvacuation() {
  evacuationActive = false;
  state.flags.meadowlarkEvacuated = true; // también la pone la elección del diálogo (Saltar no debe perderla)
  for (const e of [...evacuationEnemies]) if (e.state === 'alive') removeEnemy(e);
  evacuationEnemies = [];
  toast('¡Todos los residentes han llegado a la puerta de la escalera!');
  updateHUD(); saveGame();
  startDialog('refugio_evacuation_done');
}
function updateEvacuationHUD() {
  const el = $('evacuation-label'); if (!el) return;
  if (evacuationActive) {
    el.hidden = false;
    el.textContent = `🚶 Evacuación Meadow Lark: ${evacuationReached} / ${RESIDENT_COUNT} residentes`;
  } else if (state.flags.meadowlarkEvacuated) {
    el.hidden = false;
    el.textContent = `✅ Meadow Lark evacuada (${RESIDENT_COUNT} / ${RESIDENT_COUNT}) · Escalera: ${isStairUnlocked() ? 'desbloqueada' : 'falta The Juicer'}`;
  } else el.hidden = true;
}
// Puerta de la escalera / arena (Paso F, §12): solo se abre con ambas banderas.
function isStairUnlocked() { return !!(state.flags.meadowlarkEvacuated && state.flags.juicerDefeated); }
// Puerta física gimnasio -> arena: cierra la puerta norte del gimnasio
// (hueco x -6..-4, z = -7) hasta que se desbloquea, como guildGate.
const arenaGate = { x: -5, z: -7, hw: 1.0, hd: 0.25, type: 'gate' };
const arenaGateMesh = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 0.3),
  new THREE.MeshStandardMaterial({ color: 0x8a2a2a, roughness: 0.8, emissive: 0x330000 }));
arenaGateMesh.position.set(-5, 1.1, -7); arenaGateMesh.castShadow = true; scene.add(arenaGateMesh);
obstacles.push(arenaGate);
function updateArenaGate() {
  const open = isStairUnlocked();
  if (open && obstacles.includes(arenaGate)) obstacles.splice(obstacles.indexOf(arenaGate), 1);
  if (!open && !obstacles.includes(arenaGate)) obstacles.push(arenaGate);
  arenaGateMesh.visible = !open && !!state.visitedZones.gimnasio;
}
// Descenso al piso 2, al fondo norte de la arena: solo se ilumina con ballPopped.
const stairGroup = new THREE.Group();
let stairTopMat = null;
{
  const stone = new THREE.MeshStandardMaterial({ color: 0x8a8f85, roughness: 0.9 });
  stairTopMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, emissive: 0xaa7711, emissiveIntensity: 0.2, roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 0.55), i === 4 ? stairTopMat : stone);
    step.position.set(-5, 0.15 + i * 0.3, -9.9 - i * 0.25); step.castShadow = true; step.receiveShadow = true; stairGroup.add(step);
  }
  stairGroup.visible = false; scene.add(stairGroup);
}
function updateStairVisual() {
  if (!stairGroup) return;
  updateArenaGate();
  stairGroup.visible = !!state.visitedZones.arena && !studioGroup.visible; // el plató ocupa su sitio
  // Paso G: durante el descenso la escalera brilla más que con ballPopped.
  if (stairTopMat) stairTopMat.emissiveIntensity = state.flags.descentStarted ? 2.4 : state.flags.ballPopped ? 1.3 : 0.2;
}
function nearStair() { return !!state.visitedZones.arena && Math.hypot(activeChar.x + 5, activeChar.z + 9.9) <= 1.9; }
function tryEnterStair() {
  if (state.flags.ballPopped) {
    if (state.flags.floor1Complete) { showFloor1Ending(); return; }
    if (state.flags.odetteInterviewed) { startDialog('fame_beat', showFloor1Ending); return; }
    if (state.flags.descentStarted) { startOdetteInterview(); return; }
    startDescent(); return;
  }
  if (isStairUnlocked()) { toast('La Bola de Jabalíes guarda el descenso. ¡Atáscala con el Speedbump!'); return; }
  const falta = [];
  if (!state.flags.meadowlarkEvacuated) falta.push('evacuar Meadow Lark');
  if (!state.flags.juicerDefeated) falta.push('derrotar a The Juicer');
  toast(`Escalera bloqueada: falta ${falta.join(' y ')}.`);
}
// --- Paso G (§13): descenso, plató de Odette y final del piso 1 ---
// El plató es una escena de primitivas en la arena (sin assets): fondo
// neón, anillos, mesa, dos cámaras y Odette con vestido cónico y halo.
const studioGroup = new THREE.Group();
let odetteNpc = null;
{
  const neonPink = new THREE.MeshBasicMaterial({ color: 0xff4da6 });
  const neonCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const backdropMat = new THREE.MeshStandardMaterial({ color: 0x2b1055, emissive: 0x5b21b6, emissiveIntensity: 0.7, roughness: 0.6 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x3b0764, emissive: 0xff4da6, emissiveIntensity: 0.35, roughness: 0.5 });
  const backdrop = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.1, 0.25), backdropMat);
  backdrop.position.set(-5, 1.55, -10.9); backdrop.castShadow = true; studioGroup.add(backdrop);
  const floorDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 0.08, 28), floorMat);
  floorDisc.position.set(-5, 0.04, -9.2); floorDisc.receiveShadow = true; studioGroup.add(floorDisc);
  for (const [x, mat] of [[-7.3, neonPink], [-2.7, neonCyan]]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 1.6), mat);
    panel.position.set(x, 1.3, -10.7); studioGroup.add(panel);
  }
  for (const [y, r, mat] of [[2.9, 1.5, neonPink], [3.35, 1.0, neonCyan]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 10, 36), mat);
    ring.position.set(-5, y, -10.75); studioGroup.add(ring);
  }
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.8), new THREE.MeshStandardMaterial({ color: 0x111827, emissive: 0x22d3ee, emissiveIntensity: 0.35, roughness: 0.4 }));
  desk.position.set(-5, 0.28, -9.05); desk.castShadow = true; studioGroup.add(desk);
  for (const x of [-6.6, -3.4]) { // dos cámaras de plató, de primitivas
    const cam = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5, metalness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.4), bodyMat); body.position.y = 1.45; body.castShadow = true; cam.add(body);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 12), neonCyan); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.45, 0.3); cam.add(lens);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.45, 8), bodyMat); leg.position.y = 0.72; cam.add(leg);
    cam.position.set(x, 0, -7.9); cam.rotation.y = Math.PI; studioGroup.add(cam);
  }
  // Odette: sprite de iniciales + vestido cónico glamuroso y halo neón.
  const odetteGroup = new THREE.Group();
  const face = makeInitialsSprite('O', '#ff4da6'); face.position.y = 1.65; odetteGroup.add(face); // sobre el vestido
  const gown = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 14), new THREE.MeshStandardMaterial({ color: 0xff4da6, emissive: 0xaa2a6b, emissiveIntensity: 0.6, roughness: 0.55 }));
  gown.position.y = 0.65; gown.castShadow = true; odetteGroup.add(gown);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), neonPink);
  halo.position.y = 2.2; halo.rotation.x = Math.PI / 2; odetteGroup.add(halo);
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 8), new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.6, roughness: 0.4 }));
  mic.position.set(0.35, 1.05, 0.15); mic.rotation.z = -0.35; odetteGroup.add(mic);
  odetteGroup.position.set(-5, 0, -9.75); studioGroup.add(odetteGroup);
  odetteNpc = { id: 'odette', dialogId: 'odette_interview', name: 'Odette', x: -5, z: -9.75, group: odetteGroup };
  const pinkLight = new THREE.PointLight(0xff4da6, 14, 9, 1.6); pinkLight.position.set(-6.2, 2.6, -9.4); studioGroup.add(pinkLight);
  const cyanLight = new THREE.PointLight(0x22d3ee, 14, 9, 1.6); cyanLight.position.set(-3.8, 2.6, -9.4); studioGroup.add(cyanLight);
  studioGroup.visible = false; scene.add(studioGroup);
}
function showStudio() {
  studioGroup.visible = true;
  if (odetteNpc) odetteNpc.group.position.set(odetteNpc.x, 0, odetteNpc.z);
  const label = $('studio-label'); if (label) label.hidden = false;
  carl.x = -6.1; carl.z = -8.35; donut.x = -3.9; donut.z = -8.35; setActive(carl);
  updateStairVisual();
}
function hideStudio() {
  studioGroup.visible = false; updateStairVisual();
  const label = $('studio-label'); if (label) label.hidden = true;
}
function startDescent() {
  state.flags.descentStarted = true;
  if (stairTopMat) stairTopMat.emissiveIntensity = 2.4;
  spawnSparks(-5, 1.2, -10, 0xffd94d); spawnSparks(-5, 1.6, -10.4, 0xff4da6);
  triggerScreenShake(0.45, 0.35);
  carl.x = -5.1; carl.z = -10.25; donut.x = -4.55; donut.z = -10.25;
  updateHUD(); saveGame();
  startDialog('descent_intro', startOdetteInterview);
}
function startOdetteInterview() {
  if (state.flags.odetteInterviewed && state.flags.fameBeatDone) { showFloor1Ending(); return; }
  state.flags.odetteInterviewed = true;
  showStudio();
  startDialog('odette_interview', () => {
    // Spike de audiencia en directo; el pico queda registrado aunque
    // la audiencia al 100% siga regalando botín como en el resto.
    addAudience(20, 'odette-entrevista');
    startDialog('fame_beat', showFloor1Ending);
  });
}
function endingDecisions() {
  const f = state.flags;
  const rows = [];
  if (f.workshopNegotiated) rows.push('Goblins del taller: negociaste con Rory y Lorelai; paso de goblins y su familia a salvo.');
  else if (f.workshopFought) rows.push('Goblins del taller: peleaste en el taller; espectáculo para la audiencia, pero sin trato.');
  else rows.push('Goblins del taller: sin negociación ni pelea registradas.');
  if (f.sponsorHumiliationAccepted) rows.push('Patrocinador: aceptaste la humillación pública y recibiste el botín.');
  else if (f.sponsorDeclined) rows.push('Patrocinador: rechazaste la oferta y guardaste tu dignidad (y la hamburguesa).');
  else rows.push('Patrocinador: no tomaste partido con la oferta de Marta.');
  if (f.meadowlarkEvacuated) rows.push('Meadow Lark: evacuación completada; nadie se quedó atrás.');
  else if (f.evacuationStarted) rows.push('Meadow Lark: empezaste la evacuación, pero no consta completada.');
  else rows.push('Meadow Lark: la evacuación no consta iniciada.');
  rows.push(f.juicerDefeated ? 'The Juicer: derrotado en el gimnasio.' : 'The Juicer: no consta derrotado.');
  rows.push(f.hoarderDefeated ? 'La Acaparadora: derrotada; era una persona real de la Tierra.' : 'La Acaparadora: no consta derrotada.');
  if (f.frankMaggieEscaped) rows.push('Frank y Maggie: paralizados por el Sistema y dejados con una trampa explosiva.');
  else if (f.frankMaggieParalyzed) rows.push('Frank y Maggie: paralizados por el Sistema en la sala segura.');
  else rows.push('Frank y Maggie: sin encuentro registrado en la sala segura.');
  rows.push(f.motoBuilt ? 'Moto de carbón: construida con Rory y Lorelai.' : f.motoRequested ? 'Moto de carbón: pediste el estímulo de vapor, pero no consta construida.' : 'Moto de carbón: no consta construida.');
  rows.push(f.donutPrincess ? 'Dónut: princesa con corona; The Royal Court of Princess Donut.' : 'Dónut: sin corona de princesa registrada.');
  rows.push(f.ballPopped ? 'Bola de Jabalíes: reventada con el Speedbump.' : 'Bola de Jabalíes: no consta reventada.');
  rows.push('Odette: entrevista en directo en el plató galáctico.');
  return rows;
}
function showFloor1Ending() {
  if (!state.flags.floor1Complete) {
    state.flags.floor1Complete = true;
    state.finalAudience = state.audience;
  }
  hideStudio();
  const list = $('ending-decisions');
  if (list) {
    list.innerHTML = '';
    for (const row of endingDecisions()) { const li = document.createElement('li'); li.textContent = row; list.appendChild(li); }
  }
  const audienceEl = $('ending-audience');
  if (audienceEl) audienceEl.textContent = `Audiencia final: ${state.finalAudience || state.audiencePeak} / 100 · Pico: ${state.audiencePeak || state.finalAudience || state.audience} / 100`;
  const overlay = $('ending-overlay'); if (overlay) overlay.hidden = false;
  updateHUD(); saveGame();
}
function goToTitleFromEnding() {
  $('ending-overlay').hidden = true; hideStudio();
  state.started = false; state.titleVisible = true;
  $('title-screen').hidden = false;
  $('continue-btn').hidden = !loadSave();
  toast('Piso 1 completado. Tu partida sigue guardada.');
}
function restartFloor1FromEnding() {
  $('ending-overlay').hidden = true; hideStudio();
  startNewGame();
}
// --- Paso F (§12): Speedbump, cameo de Agatha y la Bola ---
const speedbump = { placed: false, spent: false, x: 0, z: 0 };
let nearestSpeedbumpSpot = null;
const speedbumpGroup = new THREE.Group();
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.85 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb03a30, roughness: 0.7 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 1.6), wood);
  base.position.y = 0.18; base.castShadow = true; speedbumpGroup.add(base);
  for (let i = -1; i <= 1; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.8, 1.4), red);
    post.position.set(i * 0.9, 0.55, 0); post.castShadow = true; speedbumpGroup.add(post);
  }
  speedbumpGroup.visible = false; scene.add(speedbumpGroup);
}
const speedbumpSpotGroups = [];
for (const spot of SPEEDBUMP_SPOTS) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd94d, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(spot.x, 0.04, spot.z); ring.visible = false; scene.add(ring);
  speedbumpSpotGroups.push(ring);
}
// Agatha con carrito: cameo temporal, sin diálogo permanente ni NPC en la arena.
const agathaCameo = new THREE.Group();
{
  const sprite = makeInitialsSprite('A', '#7b5cff'); agathaCameo.add(sprite);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a8f85, roughness: 0.7, metalness: 0.5 }));
  cart.position.set(0.7, 0.45, 0.3); cart.castShadow = true; agathaCameo.add(cart);
  agathaCameo.position.set(-4.1, 0, -7.9); agathaCameo.visible = false; scene.add(agathaCameo);
}
function showAgathaCameo() { agathaCameo.visible = true; }
function hideAgathaCameo() { agathaCameo.visible = false; }
function ballAlive() { return enemies.find((e) => e.type === 'ball' && e.state === 'alive') || null; }
function updateSpeedbumpVisual() {
  const active = state.currentZone === 'arena' && !state.flags.ballPopped && !!ballAlive();
  for (const ring of speedbumpSpotGroups) ring.visible = active;
  if (speedbump.placed) {
    speedbumpGroup.visible = true;
    speedbumpGroup.position.set(speedbump.x, 0, speedbump.z);
    speedbumpGroup.rotation.z = speedbump.spent ? 0.12 : 0;
  } else speedbumpGroup.visible = false;
}
function hideSpeedbump() { speedbump.placed = false; speedbump.spent = false; speedbumpGroup.visible = false; for (const r of speedbumpSpotGroups) r.visible = false; }
function nearestSpeedbump() {
  if (state.currentZone !== 'arena' || state.flags.ballPopped || !ballAlive() || mounted) return null;
  let best = null, bestD = 1.7;
  for (const spot of SPEEDBUMP_SPOTS) {
    const d = Math.hypot(activeChar.x - spot.x, activeChar.z - spot.z);
    if (d < bestD) { bestD = d; best = spot; }
  }
  return best;
}
function tryPlaceSpeedbump() {
  const spot = nearestSpeedbumpSpot || nearestSpeedbump();
  if (!spot) { toast('Acércate a un anillo dorado de la arena para colocar el Speedbump.'); return; }
  const ball = ballAlive();
  if (ball && ball.ballState === 'jammed') { toast('¡El Speedbump está atascando a la Bola! Deja que la castigues.'); return; }
  if (speedbump.placed && Math.hypot(speedbump.x - spot.x, speedbump.z - spot.z) < 0.1) {
    hideSpeedbump(); toast('Speedbump recogido.');
  } else {
    speedbump.placed = true; speedbump.spent = false; speedbump.x = spot.x; speedbump.z = spot.z;
    toast('Speedbump colocado: que la Bola choque contra él.');
  }
  updateSpeedbumpVisual(); updateInteractPrompt(); saveGame();
}
function ballJamStart(ball) {
  ball.ballState = 'jammed'; ball.ballStateUntil = nowSeconds() + BALL_JAM_WINDOW; ball.ballJamUntil = undefined; ball.ballJamPaused = false;
  ballLane.visible = false; triggerScreenShake(0.4, 0.35); spawnSparks(ball.x, 1.1, ball.z, 0xff88aa);
  if (!state.flags.ballAgathaShown) {
    // Cameo de Agatha: pausar la ventana de jam durante el diálogo.
    state.flags.ballAgathaShown = true; ball.ballJamPaused = true; ball.ballJamRemaining = BALL_JAM_WINDOW;
    showAgathaCameo();
    startDialog('ball_agatha', () => {
      hideAgathaCameo();
      if (ball.state === 'alive' && ball.ballState === 'jammed') { ball.ballJamPaused = false; ball.ballJamUntil = nowSeconds() + ball.ballJamRemaining; }
      saveGame();
    });
    toast('¡La Bola se atasca en el Speedbump! Agatha aparece con su carrito.', 'bola');
  } else {
    toast('¡La Bola se atasca en el Speedbump! ¡Ataca a los cerdos expuestos!', 'bola');
  }
  updateSpeedbumpVisual();
}
function clampBall(ball) {
  const nx = clamp(ball.x, -7.85, -3.15), nz = clamp(ball.z, -9.85, -7.15);
  const blocked = nx !== ball.x || nz !== ball.z;
  ball.x = nx; ball.z = nz; return blocked;
}
function rollBall(ball, dx, dz, speed, dt) {
  if (speed <= 0) return false;
  ball.x += dx * speed * dt; ball.z += dz * speed * dt;
  const blocked = clampBall(ball);
  if (ball.ballMesh && speed > 0) {
    const len = Math.hypot(dx, dz) || 1;
    const axis = new THREE.Vector3(-dz / len, 0, dx / len);
    ball.ballMesh.rotateOnWorldAxis(axis, (speed * dt) / 1.1);
  }
  return blocked;
}
function updateBall(ball, dt) {
  // Contacto: daño + knockback mientras rueda/carga (no en idle/jammed).
  if (['loop', 'charge', 'windup'].includes(ball.ballState)) {
    for (const c of characters) {
      if (c.down || nowSeconds() < (c.ballHitUntil || -10) || nowSeconds() < c.dodgeUntil) continue;
      if (Math.hypot(c.x - ball.x, c.z - ball.z) < 1.45) {
        c.ballHitUntil = nowSeconds() + 0.8;
        damageCharacter(c, ball.damage, ball.x, ball.z);
        const d = Math.hypot(c.x - ball.x, c.z - ball.z) || 1;
        c.kx += ((c.x - ball.x) / d) * 8; c.kz += ((c.z - ball.z) / d) * 8;
      }
    }
  }
  const now = nowSeconds();
  if (ball.ballState === 'idle' && now >= ball.ballStateUntil) { ball.ballState = 'loop'; ball.ballStateUntil = now + 3.2; }
  else if (ball.ballState === 'loop') {
    const wp = BALL_LOOP[ball.ballWaypoint % BALL_LOOP.length];
    const dx = wp.x - ball.x, dz = wp.z - ball.z, d = Math.hypot(dx, dz);
    if (d <= 0.25) ball.ballWaypoint++;
    else rollBall(ball, dx / d, dz / d, 4.6, dt);
    if (now >= ball.ballStateUntil) {
      const target = nearestCharacter(ball);
      if (target) {
        const d2 = Math.hypot(target.x - ball.x, target.z - ball.z) || 1;
        ball.ballDirX = (target.x - ball.x) / d2; ball.ballDirZ = (target.z - ball.z) / d2;
      }
      ball.ballState = 'windup'; ball.ballStateUntil = now + 0.9; ballLane.visible = true;
      toast('¡La Bola acelera! ¡Esquiva la carga!', 'bola');
    }
  }
  else if (ball.ballState === 'windup') {
    shakeUntil = Math.max(shakeUntil, now + 0.12); shakeAmp = 0.2;
    const tx = ball.x + ball.ballDirX * 6, tz = ball.z + ball.ballDirZ * 6;
    ballLane.position.set((ball.x + tx) / 2, 0.06, (ball.z + tz) / 2);
    ballLane.scale.set(6, 1, 1); ballLane.rotation.y = -Math.atan2(ball.ballDirZ, ball.ballDirX);
    if (now >= ball.ballStateUntil) { ball.ballState = 'charge'; ball.ballStateUntil = now + 1.5; }
  }
  else if (ball.ballState === 'charge') {
    shakeUntil = Math.max(shakeUntil, now + 0.12); shakeAmp = 0.25;
    ballLane.visible = true;
    ballLane.position.set(ball.x + ball.ballDirX * 3, 0.06, ball.z + ball.ballDirZ * 3);
    ballLane.scale.set(6, 1, 1); ballLane.rotation.y = -Math.atan2(ball.ballDirZ, ball.ballDirX);
    if (rollBall(ball, ball.ballDirX, ball.ballDirZ, 8.5, dt) || now >= ball.ballStateUntil) { ball.ballState = 'recover'; ball.ballStateUntil = now + 1.0; ballLane.visible = false; }
  }
  else if (ball.ballState === 'recover') {
    if (now >= ball.ballStateUntil) { ball.ballState = 'loop'; ball.ballStateUntil = now + 3.2; }
  }
  else if (ball.ballState === 'jammed') {
    if (!ball.ballJamPaused && now >= (ball.ballJamUntil ?? ball.ballStateUntil)) {
      ball.ballState = 'recover'; ball.ballStateUntil = now + 1.2; ball.ballJamPaused = false;
      if (speedbump.placed) speedbump.spent = true; // hay que recogerlo y reubicarlo
      toast('La Bola se suelta… ¡recoge el Speedbump y vuelve a colocarlo!', 'bola');
      updateSpeedbumpVisual();
    }
  }
  if (['loop', 'charge'].includes(ball.ballState) && speedbump.placed && !speedbump.spent
      && Math.hypot(ball.x - speedbump.x, ball.z - speedbump.z) < 1.7) {
    ballJamStart(ball);
  }
  syncSpriteVisual(ball, ball.ballState === 'loop' || ball.ballState === 'charge', 1, dt);
}
// --- Zonas: triggers, spawns, salas seguras ---
// Jefe (o Murder Dozer) que debe estar vivo en la zona y no está; true si lo
// hace aparecer.
function spawnMissingBoss(zoneId) {
  const f = state.flags;
  const missing = (type) => !enemies.some((e) => e.type === type && e.state === 'alive');
  // El Dozer espera en el pasillo aunque se rechace la cacería.
  if (zoneId === 'pasillo' && (f.guildTalked || f.dozerHuntDeclined) && !f.dozerDefeated && missing('dozer')) {
    makeEnemy('dozer', { x: 9, z: 0 });
    toast('¡Un Murder Dozer entra en el pasillo!');
  } else if (zoneId === 'gimnasio' && !f.juicerDefeated && missing('juicer')) makeEnemy('juicer', { x: -6, z: -5.5 });
  // Paso F (§12): la Bola solo aparece tras la puerta de la escalera.
  else if (zoneId === 'arena' && isStairUnlocked() && !f.ballPopped && missing('ball')) makeEnemy('ball', { x: -5.5, z: -9 });
  // Sin lockout: la jefa despierta y viva reaparece si falta.
  else if (zoneId === 'acaparadora' && f.hoarderAwakened && !f.hoarderDefeated && missing('hoarder')) makeEnemy('hoarder', { x: 7, z: 10 });
  else return false;
  return true;
}
function enterZone(zone) {
  if (state.currentZone === zone.id) return;
  state.currentZone = zone.id; updateHUD();
  if (!state.visitedZones[zone.id]) {
    state.visitedZones[zone.id] = true;
    if (ZONE_SPAWNS[zone.id]) {
      for (const s of ZONE_SPAWNS[zone.id]) makeEnemy(s.type, { x: s.x, z: s.z });
    }
  }
  if (zone.id === 'cafeteria' && !state.flags.frankMaggieEncountered && !dialogOpen) {
    // D2 / §9: primera entrada en la cafetería (sala segura): Frank y Maggie rodean a Carl/Dónut.
    state.flags.frankMaggieEncountered = true;
    startDialog('frank_maggie_encounter', afterFrankMaggieEncounter);
  }
  if (zone.id === 'gremio') maybeTriggerGuildLoot();
  const bossSpawned = spawnMissingBoss(zone.id);
  if (zone.id === 'gimnasio' && bossSpawned && !state.flags.juicerPreShown && !dialogOpen) {
    state.flags.juicerPreShown = true; startDialog('juicer_pre');
  }
  if (zone.id === 'arena') {
    if (bossSpawned && !state.flags.ballPreShown && !dialogOpen) {
      state.flags.ballPreShown = true; showAgathaCameo();
      startDialog('ball_pre', () => { hideAgathaCameo(); updateHUD(); saveGame(); });
    }
    updateSpeedbumpVisual();
  }
  if (zone.id === 'acaparadora') {
    if (!state.flags.hoarderPreShown && !state.flags.hoarderAwakened && !state.flags.hoarderDefeated) {
      state.flags.hoarderPreShown = true;
      startDialog('hoarder_pre', () => {
        if (!state.flags.hoarderDynamiteGiven) {
          state.flags.hoarderDynamiteGiven = true; giveItem('dynamite');
        }
      });
    }
  }
  updateVisitedVisibility();
  if (zone.safe) {
    for (const c of characters) { c.hp = effectiveMaxHp(c); c.down = false; }
    if (zone.id === 'cafeteria') {
      state.survivors = Math.max(0, (state.survivors ?? 5214) - 37);
      toast(`Sistema: supervivientes ${state.survivors.toLocaleString('en-US')}. Sala segura: ${zone.name}. Descansas y guardas la partida.`);
    } else {
      toast(`Sala segura: ${zone.name}. Descansas y guardas la partida.`);
    }
    updateHUD(); saveGame();
  }
}
function detectZone() {
  const zone = zoneAt(activeChar.x, activeChar.z);
  if (zone) enterZone(zone);
}

// --- Guardado (localStorage, S10) ---
function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      version: 8, zone: state.currentZone, flags: state.flags, inventory: state.inventory,
      equipped: state.equipped, audience: state.audience, visitedZones: state.visitedZones, survivors: state.survivors,
      floorComplete: !!state.flags.floor1Complete, finalAudience: state.finalAudience, audiencePeak: state.audiencePeak || 0,
      moto: state.flags.motoBuilt ? { x: (mounted ? carl : motoPos).x, z: (mounted ? carl : motoPos).z } : null,
      characters: characters.map((c) => ({ id: c.id, hp: c.hp, xp: c.xp, level: c.level, x: c.x, z: c.z })),
      evacuation: evacuationActive ? { active: true, reached: evacuationReached } : null,
      enemies: enemies.filter((e) => e.state === 'alive')
        .map((e) => ({ type: e.type, x: e.x, z: e.z, hp: e.hp, evacuation: evacuationEnemies.includes(e) })),
    }));
  } catch { /* almacenamiento no disponible */ }
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // v1/v2 -> v3: motoBuilt y estimulo_vapor viven en flags/inventory
    // (libres), así que migrar es aceptarlas; motoPos usa el origen
    // del taller si el guardado no trae `moto` (v1/v2 nunca la tenían).
    // v3 -> v4 (D2): las banderas de Frank/Maggie (frankMaggie*) también
    // viven en flags (libres); applySave restaura el aspecto paralizado
    // y la trampa desde flags. v4 -> v5 (Paso E): las banderas de
    // evacuación/Juicer (meadowlarkEvacuated, juicerDefeated…) también
    // viven en flags; la evacuación en curso se restaura desde
    // data.evacuation (v1-v4 no la traían: se reanuda desde el inicio).
    // v5 -> v6 (Paso F): las banderas de la Bola (ballPopped,
    // ballPreShown, ballAgathaShown) también viven en flags; el
    // Speedbump es transitorio y se reinicia al continuar.
    // v6 -> v7 (Paso G): las banderas de Odette/descenso
    // (descentStarted, odetteInterviewed, fameBeatDone, floor1Complete)
    // también viven en flags; finalAudience/audiencePeak son opcionales
    // y se derivan de flags/audience al cargar. v7 -> v8: enemies trae los
    // enemigos vivos; los guardados anteriores no la traían y applySave
    // repone los que hacen falta (ver restoreEnemies). Aceptar v1-v8 es
    // la migración completa.
    return data && [1, 2, 3, 4, 5, 6, 7, 8].includes(data.version) ? data : null;
  } catch { return null; }
}
function migrateVisitedZones(data) {
  // Guardados v1 sin visitedZones (o vacío): todo visitado salvo las
  // zonas aún bloqueadas por una bandera de desbloqueo.
  const flags = data.flags || {};
  const visited = {};
  if (!flags.firstGoblinKilled) {
    visited.entrada = true; visited.gremio = true;
    if (data.zone) visited[data.zone] = true;
    return visited;
  }
  for (const z of ZONES) visited[z.id] = true;
  if (!flags.hoarderPreShown && !flags.hoarderAwakened && !flags.hoarderDefeated) delete visited.acaparadora;
  if (!flags.meadowlarkEvacuated || !flags.juicerDefeated) delete visited.arena; // Paso F: arena tras la puerta
  return visited;
}
// Enemigos vivos del guardado. Hasta v7 no se guardaban: se reponen los que
// según las banderas seguían vivos y abren paso o misión (los jefes y el
// Dozer, en spawnMissingBoss).
function restoreEnemies(data) {
  if (Array.isArray(data.enemies)) {
    for (const saved of data.enemies) {
      if (!saved || !Object.hasOwn(ENEMY_TYPES, saved.type) || !Number.isFinite(saved.hp)) continue;
      const enemy = makeEnemy(saved.type, freeSpot(saved.x, saved.z, zoneAt(saved.x, saved.z) || zoneById[state.currentZone]));
      enemy.hp = clamp(saved.hp, 1, enemy.maxHp);
      if (saved.evacuation) evacuationEnemies.push(enemy);
      if (enemy.type === 'ball') {
        // Cada cerdo reventado oculta una cabeza, como en damageEnemy.
        enemy.pigsRemaining = Math.ceil(enemy.hp / BALL_PIG_HP);
        const heads = enemy.ballMesh.userData.pigHeads;
        for (let i = enemy.pigsRemaining; i < BALL_PIG_COUNT; i++) heads[heads.length - 1 - (i - enemy.pigsRemaining)].visible = false;
      }
    }
  } else {
    if (!state.flags.firstGoblinKilled) { // no ha muerto ningún goblin: siguen todos
      for (const [zoneId, spawns] of Object.entries(ZONE_SPAWNS)) {
        if (state.visitedZones[zoneId]) for (const s of spawns) if (s.type === 'goblin') makeEnemy(s.type, { x: s.x, z: s.z });
      }
    }
    if (evacuationActive) {
      evacuationEnemies = [
        makeEnemy('goblin', { x: -5.2, z: 4.4 }),
        makeEnemy('goblin', { x: -7.2, z: 3.9 }),
        makeEnemy('flame', { x: -3.9, z: 6.0 }),
      ];
    }
  }
  spawnMissingBoss(state.currentZone); // enterZone no se repite en la zona del guardado
}
function applySave(data) {
  state.flags = data.flags || {}; state.inventory = data.inventory || {};
  state.equipped = data.equipped || { arma: null, amuleto: null };
  state.audience = data.audience || 0;
  state.visitedZones = (data.visitedZones && Object.keys(data.visitedZones).length)
    ? data.visitedZones : migrateVisitedZones(data);
  state.survivors = typeof data.survivors === 'number' ? data.survivors : 5214;
  state.audiencePeak = typeof data.audiencePeak === 'number' ? data.audiencePeak : Math.max(state.audience || 0, 0);
  state.finalAudience = typeof data.finalAudience === 'number' ? data.finalAudience : (state.flags.floor1Complete || data.floorComplete ? (state.audience || 0) : null);
  if (state.flags.floor1Complete) hideStudio();
  state.currentZone = Object.hasOwn(zoneById, data.zone) ? data.zone : 'entrada';
  mounted = false;
  if (state.flags.motoBuilt) {
    motoPos = data.moto && Number.isFinite(data.moto.x) && Number.isFinite(data.moto.z) ? { x: data.moto.x, z: data.moto.z } : { ...MOTO_HOME };
    motoGroup.visible = true;
  } else { motoPos = { ...MOTO_HOME }; motoGroup.visible = false; }
  carl.group.visible = true; donut.group.visible = true;
  if (state.flags.donutPrincess) setDonutSprite('donut_v2'); else setDonutSprite('donut');
  if (!state.flags.firstGoblinKilled) { if (!obstacles.includes(guildGate)) obstacles.push(guildGate); }
  else if (obstacles.includes(guildGate)) openGuildGate();
  updateArenaGate(); // Paso F: puerta según flags, antes de comprobar posiciones
  for (const saved of data.characters || []) {
    const c = characters.find((ch) => ch.id === saved.id); if (!c) continue;
    c.hp = saved.hp; c.xp = saved.xp; c.level = saved.level;
    c.maxHp = effectiveMaxHp(c); c.hp = Math.min(c.hp, c.maxHp);
    Object.assign(c, freeSpot(saved.x, saved.z, zoneById[state.currentZone]));
    c.down = !(c.hp > 0); c.downAt = nowSeconds(); // sin vida se carga caído y se recupera
  }
  activeChar = carl.down && !donut.down ? donut : carl;
  updateVisitedVisibility();
  applyFrankMaggieVisuals(); // D2: parálisis/trampa restauradas desde flags (v4 y anteriores)
  hideSpeedbump(); hideAgathaCameo(); // Paso F: Speedbump transitorio
  resetEvacuation();
  if (data.evacuation && data.evacuation.active && state.flags.evacuationStarted && !state.flags.meadowlarkEvacuated) {
    evacuationActive = true; buildResidents();
    const reached = clamp(Math.floor(data.evacuation.reached || 0), 0, RESIDENT_COUNT);
    residents.forEach((r, i) => { r.reached = i < reached; r.group.visible = !r.reached; });
    evacuationReached = reached;
  }
  // Las zonas no visitadas crean sus enemigos al entrar (enterZone).
  restoreEnemies(data);
  updateHUD();
}
function startNewGame() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  resetStateData(); clearToasts();
  resetFrankMaggieState(); // D2: Frank/Maggie despiertos y sin trampa en partida nueva
  resetEvacuation(); // Paso E: sin residentes ni amenazas de evacuación
  hideStudio(); $('ending-overlay').hidden = true; // Paso G: sin plató ni resumen del piso anterior
  hideSpeedbump(); hideAgathaCameo(); ballLane.visible = false; // Paso F
  mounted = false; motoPos = { ...MOTO_HOME }; motoGroup.visible = false;
  carl.group.visible = true; donut.group.visible = true;
  for (const e of [...enemies]) removeEnemy(e);
  for (const c of characters) {
    c.hp = c.baseMaxHp; c.maxHp = c.baseMaxHp; c.xp = 0; c.level = 1; c.down = false;
    c.x = c.spawn.x; c.z = c.spawn.z; c.kx = c.kz = 0;
  }
  activeChar = carl;
  setDonutSprite('donut');
  if (!obstacles.includes(guildGate)) obstacles.push(guildGate);
  state.started = true; state.titleVisible = false;
  $('title-screen').hidden = true;
  state.currentZone = null; enterZone(zoneById.entrada);
  updateHUD();
  startDialog('prologue');
}
function startContinueGame() {
  const data = loadSave(); if (!data) { startNewGame(); return; }
  for (const e of [...enemies]) removeEnemy(e);
  applySave(data);
  state.started = true; state.titleVisible = false;
  $('title-screen').hidden = true;
  if (state.currentZone) $('zone-label').textContent = zoneById[state.currentZone].name;
  toast('Partida cargada. Bienvenido de nuevo.');
}
if (loadSave()) $('continue-btn').hidden = false;
$('new-game-btn').addEventListener('click', startNewGame);
$('continue-btn').addEventListener('click', startContinueGame);
$('ending-title-btn').addEventListener('click', goToTitleFromEnding);
$('ending-restart-btn').addEventListener('click', restartFloor1FromEnding);

// --- Pausa ---
let paused = false;
function setPaused(value) {
  paused = value;
  $('pause-overlay').hidden = !paused;
  $('pause-btn').textContent = paused ? '▶ Seguir' : '⏸ Pausa';
  if (paused) saveGame();
}
$('pause-btn').addEventListener('click', () => setPaused(!paused));
$('resume-btn').addEventListener('click', () => setPaused(false));
$('pause-inventory-btn').addEventListener('click', () => { setPaused(false); openInventory(); });
let mapOpen = false;
function isFrozen() { return mapOpen || paused || dialogOpen || !$('inventory-overlay').hidden || state.titleVisible || !state.started; }

// --- Mapas: minimapa + mapa completo (misma fuente: ZONES / DOORS / visitedZones) ---
// Solo se dibujan las zonas visitadas (state.visitedZones), igual que en el
// 3D (updateVisitedVisibility). DOOR_RECTS se deriva de DOORS: una puerta
// solo se marca cuando las dos zonas que conecta están visitadas.
const MAP_BOUNDS = {
  xMin: Math.min(...ZONES.map((z) => z.xMin)) - 0.6,
  xMax: Math.max(...ZONES.map((z) => z.xMax)) + 0.6,
  zMin: Math.min(...ZONES.map((z) => z.zMin)) - 0.6,
  zMax: Math.max(...ZONES.map((z) => z.zMax)) + 0.6,
};
function zoneMapColor(zone) {
  if (zone.id === 'acaparadora') return '#5b3a8a'; // secreta
  return zone.safe ? '#2e7d4f' : '#8a4a3a'; // segura / combate
}
function drawFloorMap(canvas, { labels = false } = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  if (!ctx || !w || !h) return;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0a120c'; ctx.fillRect(0, 0, w, h);
  const pad = labels ? 10 : 6;
  const scale = Math.min((w - pad * 2) / (MAP_BOUNDS.xMax - MAP_BOUNDS.xMin), (h - pad * 2) / (MAP_BOUNDS.zMax - MAP_BOUNDS.zMin));
  const ox = pad + ((w - pad * 2) - (MAP_BOUNDS.xMax - MAP_BOUNDS.xMin) * scale) / 2;
  const oy = pad + ((h - pad * 2) - (MAP_BOUNDS.zMax - MAP_BOUNDS.zMin) * scale) / 2;
  const project = (x, z) => [ox + (x - MAP_BOUNDS.xMin) * scale, oy + (z - MAP_BOUNDS.zMin) * scale];
  // Zonas visitadas (las no visitadas no se dibujan).
  for (const zone of ZONES) {
    if (!state.visitedZones[zone.id]) continue;
    const [x0, y0] = project(zone.xMin, zone.zMin);
    const [x1, y1] = project(zone.xMax, zone.zMax);
    ctx.fillStyle = zoneMapColor(zone);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = zone.id === state.currentZone ? '#ffd94d' : 'rgba(232,227,200,0.55)';
    ctx.lineWidth = zone.id === state.currentZone ? Math.max(3, scale * 0.18) : Math.max(1, scale * 0.06);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    if (labels) {
      ctx.fillStyle = '#fff8dd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const fontSize = Math.max(11, Math.min(16, (y1 - y0) * 0.22));
      ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
      const words = zone.name.split(' '); const lines = []; let line = '';
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > (x1 - x0) - 8) { lines.push(line); line = word; } else line = next;
      }
      if (line) lines.push(line);
      lines.forEach((text, i) => ctx.fillText(text, (x0 + x1) / 2, (y0 + y1) / 2 + (i - (lines.length - 1) / 2) * fontSize * 1.15));
    }
  }
  // Puertas: marca solo si ambas zonas adyacentes están visitadas.
  ctx.strokeStyle = '#ffd94d'; ctx.lineCap = 'round';
  for (const rect of DOOR_RECTS) {
    if (!rect.zones.length || !rect.zones.every((id) => state.visitedZones[id])) continue;
    ctx.lineWidth = Math.max(2, scale * 0.16);
    ctx.beginPath();
    if (rect.axis === 'x') { const [cx] = project((rect.xMin + rect.xMax) / 2, 0); const [, y0] = project(0, rect.zMin); const [, y1] = project(0, rect.zMax); ctx.moveTo(cx, y0); ctx.lineTo(cx, y1); }
    else { const [, cy] = project(0, (rect.zMin + rect.zMax) / 2); const [x0] = project(rect.xMin, 0); const [x1] = project(rect.xMax, 0); ctx.moveTo(x0, cy); ctx.lineTo(x1, cy); }
    ctx.stroke();
  }
  // Moto (si está construida).
  if (state.started && state.flags.motoBuilt) {
    const pos = mounted ? carl : motoPos;
    const [mx, my] = project(pos.x, pos.z);
    ctx.font = `${labels ? 18 : 13}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🛵', mx, my);
  }
  // Compañero (punto pequeño) y personaje activo (punto con marca de dirección).
  if (state.started && activeChar) {
    const other = characters.find((c) => c !== activeChar);
    if (other) {
      const [ox2, oy2] = project(other.x, other.z);
      ctx.beginPath(); ctx.arc(ox2, oy2, labels ? 4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = '#bfe8ff'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.stroke();
    }
    const [px, py] = project(activeChar.x, activeChar.z);
    let fx = activeChar.dirX || 0, fz = activeChar.dirZ || 0;
    if (Math.hypot(fx, fz) < 0.1) { fx = activeChar.facing || 1; fz = 0; }
    const len = Math.hypot(fx, fz) || 1; fx /= len; fz /= len;
    const r = labels ? 7 : 5;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + fx * r * 2.2, py + fz * r * 2.2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd94d'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (labels) {
    const discovered = ZONES.filter((z) => state.visitedZones[z.id]).length;
    const progress = $('map-progress');
    if (progress) progress.textContent = `Descubiertas: ${discovered} de ${ZONES.length} · Zona actual: ${state.currentZone ? zoneById[state.currentZone].name : '—'}`;
  }
}
function drawMinimap() {
  const wrap = $('minimap-wrap');
  if (!wrap) return;
  wrap.hidden = !state.started || state.titleVisible;
  if (!wrap.hidden) drawFloorMap($('minimap-canvas'));
}
function sizeFullMapCanvas() {
  const canvas = $('full-map-canvas');
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 720;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssW * ((MAP_BOUNDS.zMax - MAP_BOUNDS.zMin) / (MAP_BOUNDS.xMax - MAP_BOUNDS.xMin)) * dpr);
  drawFloorMap(canvas, { labels: true });
}
function openMap() {
  if (!state.started || dialogOpen) return;
  mapOpen = true; keys.clear();
  $('map-overlay').hidden = false;
  $('map-btn').setAttribute('aria-pressed', 'true');
  sizeFullMapCanvas();
}
function closeMap() {
  if (!mapOpen) return;
  mapOpen = false;
  $('map-overlay').hidden = true;
  $('map-btn').setAttribute('aria-pressed', 'false');
}
function toggleMap() { if (mapOpen) closeMap(); else openMap(); }
$('map-btn').addEventListener('click', toggleMap);
$('map-close-btn').addEventListener('click', closeMap);
window.addEventListener('resize', () => { if (mapOpen) sizeFullMapCanvas(); });

// --- Entrada: teclado, ratón, joystick, pinch/zoom ---
const keys = new Set();
let mouseAim = null;
const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
function currentInput() {
  let x = 0, z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (joystick.active) { x += joystick.vec.x; z += joystick.vec.z; }
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  return { x, z };
}
function updateMouseAim(event) {
  const ndc = new THREE.Vector2((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(floorPlane, aimPoint)) mouseAim = { x: aimPoint.x, z: aimPoint.z };
}
// --- Depuración de animación (HUD oculto por defecto; tecla P) ---
let debugHudVisible = false;
function toggleDebugHud() {
  debugHudVisible = !debugHudVisible;
  const hud = $('debug-hud');
  if (hud) hud.hidden = !debugHudVisible;
  if (debugHudVisible) updateDebugHud();
}
function updateDebugHud() {
  if (!debugHudVisible) return;
  const hud = $('debug-hud');
  if (!hud || !activeChar) return;
  // x/z y moving prueban la traslación real: animState=walk sin que
  // x/z cambien (o con moving=false) delata un bloqueo de tryMove.
  hud.textContent = `${activeChar.name}: animState=${activeChar.animState} animSpeed=${activeChar.animSpeed.toFixed(2)} poseNow=${poseNow.toFixed(2)} clip=${activeChar.rig ? activeChar.rig.currentClip || '—' : '—'}\n` +
    `x=${activeChar.x.toFixed(2)} z=${activeChar.z.toFixed(2)} moving=${activeChar.animState === 'walk'} stepPhase=${activeChar.animStepPhase.toFixed(2)} animKind=${activeChar.animKind} clip=${activeChar.rig ? activeChar.rig.currentClip || '—' : '—'}`;
}
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyP') { toggleDebugHud(); return; }
  if (event.code === 'KeyM') { if (mapOpen || state.started) toggleMap(); return; }
  if (mapOpen) {
    if (event.code === 'Escape') closeMap();
    return;
  }
  if (dialogOpen) {
    if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat || !onLastDialogLine()) advanceDialog(); // mantenerla pulsada no cierra
    }
    const digit = event.code.match(/^(?:Digit|Numpad)([1-4])$/);
    if (digit && !event.repeat) $('dialog-choices').children[digit[1] - 1]?.click();
    return;
  }
  if (event.code === 'Escape') {
    if (!$('inventory-overlay').hidden) closeInventory();
    else if (state.started) setPaused(!paused);
    return;
  }
  if (event.code === 'Tab') { event.preventDefault(); setActive(activeChar === carl ? donut : carl); return; }
  if (event.code === 'Space') { event.preventDefault(); tryDodge(activeChar, currentInput()); return; }
  if (event.code === 'KeyE') { interact(); return; }
  if (event.code === 'KeyI') { if ($('inventory-overlay').hidden) openInventory(); else closeInventory(); return; }
  if (event.code === 'KeyQ') { useQuickItem(); return; }
  if (event.code === 'KeyJ' || event.code === 'KeyF') { tryAttack(activeChar); return; }
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

const joystick = { active: false, id: null, originX: 0, originY: 0, vec: { x: 0, z: 0 } };
const joystickEl = $('joystick'), knobEl = $('joystick-knob');
const activePointers = new Map();
let pinchStartDist = 0, pinchStartZoom = 1;
function setJoystickPosition() {
  joystickEl.style.left = joystick.originX + 'px'; joystickEl.style.top = joystick.originY + 'px';
  joystickEl.classList.add('visible');
  knobEl.style.transform = `translate(${joystick.vec.x * 34}px, ${joystick.vec.z * 34}px)`;
}
container.addEventListener('pointerdown', (event) => {
  if (mapOpen || event.target.closest('button') || dialogOpen || !$('inventory-overlay').hidden || state.titleVisible) return;
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (activePointers.size === 2) {
    const [a, b] = [...activePointers.values()];
    pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y); pinchStartZoom = zoomFactor;
    joystick.active = false; joystickEl.classList.remove('visible'); return;
  }
  if (event.pointerType === 'mouse') {
    updateMouseAim(event);
    if (mouseAim) {
      const dx = mouseAim.x - activeChar.x, dz = mouseAim.z - activeChar.z;
      if (Math.hypot(dx, dz) > 0.1) tryAttack(activeChar, { x: dx, z: dz });
    }
    return;
  }
  if (event.clientX < window.innerWidth / 2 && !joystick.active) {
    joystick.active = true; joystick.id = event.pointerId;
    joystick.originX = event.clientX; joystick.originY = event.clientY; joystick.vec = { x: 0, z: 0 };
    setJoystickPosition();
  }
});
container.addEventListener('pointermove', (event) => {
  if (activePointers.has(event.pointerId)) activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (activePointers.size === 2 && pinchStartDist > 0) {
    const [a, b] = [...activePointers.values()];
    zoomFactor = clamp(pinchStartZoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinchStartDist), ZOOM_MIN, ZOOM_MAX);
    return;
  }
  if (joystick.active && event.pointerId === joystick.id) {
    let dx = event.clientX - joystick.originX, dz = event.clientY - joystick.originY;
    const dist = Math.hypot(dx, dz), cap = 60;
    if (dist > cap) { dx = (dx / dist) * cap; dz = (dz / dist) * cap; }
    joystick.vec = { x: dx / cap, z: dz / cap }; setJoystickPosition();
  } else if (event.pointerType === 'mouse') updateMouseAim(event);
});
function endPointer(event) {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) pinchStartDist = 0;
  if (joystick.active && event.pointerId === joystick.id) {
    joystick.active = false; joystick.vec = { x: 0, z: 0 }; joystickEl.classList.remove('visible');
  }
}
container.addEventListener('pointerup', endPointer);
container.addEventListener('pointercancel', endPointer);
container.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoomFactor = clamp(zoomFactor * (1 - event.deltaY * 0.001), ZOOM_MIN, ZOOM_MAX);
}, { passive: false });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Actualización por fotograma ---
// Animación procedural (sin esqueleto, un solo mesh): máquina de
// estados idle/walk/attack/dodge/hit/down con blending entre poses.
// Todo el movimiento es de cuerpo entero (bob, lean, roll, yaw,
// stretch/squash, lunge) sobre el modelo 3D o el sprite billboard.
const RED_COLOR = new THREE.Color(0xff3333);
const WHITE_COLOR = new THREE.Color(0xffffff);
const ANIM_POSE_FIELDS = ['y', 'leanX', 'rollZ', 'yawExtra', 'scaleX', 'scaleY', 'scaleZ', 'lateral', 'lunge', 'glow'];
const _poseCur = { y: 0, leanX: 0, rollZ: 0, yawExtra: 0, scaleX: 1, scaleY: 1, scaleZ: 1, lateral: 0, lunge: 0, glow: 0 };
const _posePrev = { y: 0, leanX: 0, rollZ: 0, yawExtra: 0, scaleX: 1, scaleY: 1, scaleZ: 1, lateral: 0, lunge: 0, glow: 0 };
// poseNow avanza solo sin hitstop ni pausa: durante el hitstop las
// envolventes se comparan contra poseNow, así que la pose se congela.
let poseNow = 0;
let hitstopRemaining = 0;
function triggerHitstop(seconds) { hitstopRemaining = Math.max(hitstopRemaining, seconds); }
function advanceAnimation(entity, moving, speedRatio = 0) {
  const dtAnim = entity.animPrevPose === undefined ? 0 : clamp(poseNow - entity.animPrevPose, 0, 0.1);
  entity.animPrevPose = poseNow;
  let next = 'idle';
  if (entity.down) next = 'down';
  else if (poseNow < entity.dodgePoseUntil && entity.dodgePoseStart >= 0) next = 'dodge';
  else if (poseNow < entity.attackPoseUntil) next = 'attack';
  else if (poseNow < entity.flashPoseUntil) next = 'hit';
  else if (moving && speedRatio > 0.05) next = 'walk';
  if (next !== entity.animState) {
    entity.animPrevState = entity.animState;
    entity.animState = next;
    entity.animBlend = 0;
    entity.animStateTime = 0;
    if (next === 'hit') {
      const d = Math.hypot(entity.kx, entity.kz);
      if (d > 0.01) { entity.animHitX = entity.kx / d; entity.animHitZ = entity.kz / d; }
      else { entity.animHitX = -entity.dirX; entity.animHitZ = -entity.dirZ; }
    }
    if (next === 'down') entity.animDownStart = poseNow;
  }
  entity.animStateTime += dtAnim;
  entity.animBlend = Math.min(1, entity.animBlend + dtAnim / 0.08);
  if (next === 'walk') {
    const srWalk = clamp(speedRatio, 0, 1);
    // Solo a velocidad alta el ciclo acelera de verdad (carrera):
    // 3.5 rad/s a parado -> 15.5 rad/s a sr=1 (un paso de PI cada
    // ~0.20 s), frente a ~0.29 s antes. A sr bajo el paso sigue lento.
    const runBoost = srWalk >= 0.75 ? (srWalk - 0.75) / 0.25 : 0;
    const prevStep = Math.floor(entity.animStepPhase / Math.PI);
    entity.animStepPhase += dtAnim * (3.5 + 9 * srWalk + 3 * runBoost);
    const step = Math.floor(entity.animStepPhase / Math.PI);
    if (step !== prevStep) {
      entity.animLastStep = step;
      // Polvo tras el pie que acaba de apoyar, no bajo el modelo.
      spawnDust(entity.x - (entity.dirX || 0) * 0.3, entity.z - (entity.dirZ || 0) * 0.3, srWalk >= 0.75);
    }
  }
  entity.animSpeed = speedRatio;
}
function computeAnimPose(entity, stateName, pose) {
  pose.y = 0; pose.leanX = 0; pose.rollZ = 0; pose.yawExtra = 0;
  pose.scaleX = 1; pose.scaleY = 1; pose.scaleZ = 1; pose.lateral = 0; pose.lunge = 0; pose.glow = 0;
  if (stateName === 'idle') {
    const t = poseNow + entity.bobPhase;
    pose.y = Math.sin(t * 2.1) * 0.015;
    pose.scaleY = 1 + Math.sin(t * 2.1) * 0.012;
    // Desplazamiento ocasional: envolvente lenta y periódica.
    const shift = Math.pow(Math.max(0, Math.sin(t * 0.23 + entity.bobPhase * 3)), 4);
    pose.lateral = Math.sin(t * 0.45) * 0.02 + shift * 0.03;
    pose.leanX = Math.sin(t * 0.6) * 0.015 + shift * 0.045;
    pose.rollZ = Math.sin(t * 0.4 + 1) * 0.01;
  } else if (stateName === 'walk') {
    const ph = entity.animStepPhase;
    const sr = clamp(entity.animSpeed, 0, 1);
    // Carrera solo a velocidad alta (sr >= 0.75): más lean, más hop
    // y un empuje al frente en cada paso. El paseo (sr bajo) se
    // mantiene con un paso más bajo y un lean moderado.
    const runBoost = sr >= 0.75 ? (sr - 0.75) / 0.25 : 0;
    const stepLift = Math.abs(Math.sin(ph)); // 0..1, pica una vez por paso de PI
    pose.y = stepLift * 0.16 * (0.7 + 0.6 * sr) * (1 + 0.35 * runBoost);
    pose.lateral = Math.sin(ph) * (0.13 + 0.03 * runBoost);
    pose.rollZ = Math.sin(ph) * (0.16 + 0.04 * runBoost);
    pose.leanX = 0.14 + 0.24 * sr + 0.18 * runBoost;
    pose.lunge = stepLift * 0.06 * runBoost;
    pose.scaleY = 1 + 0.05 * stepLift + 0.07 * runBoost * stepLift;
    pose.scaleX = 1 - 0.03 * stepLift - 0.04 * runBoost * stepLift;
    pose.scaleZ = pose.scaleX;
  } else if (stateName === 'attack') {
    const p = clamp(1 - (entity.attackPoseUntil - poseNow) / 0.22, 0, 1);
    const kind = entity.animKind || 'swipe';
    if (kind === 'swing') {
      if (p < 0.45) { const w = p / 0.45; pose.yawExtra = -1.5 * w; pose.leanX = -0.30 * w; pose.scaleY = 1 - 0.09 * w; pose.y = -0.04 * w; }
      else {
        const s = (p - 0.45) / 0.55; const swing = 1 - Math.pow(1 - s, 2);
        pose.yawExtra = -1.5 + 3.0 * swing; pose.leanX = 0.38 * swing;
        pose.lunge = 0.42 * Math.sin(s * Math.PI);
        // Salto de cuerpo entero en el golpe.
        pose.y = 0.14 * Math.sin(s * Math.PI);
        pose.scaleY = 1 + 0.16 * Math.sin(s * Math.PI);
        pose.scaleX = 1 - 0.06 * Math.sin(s * Math.PI); pose.scaleZ = pose.scaleX;
      }
    } else if (kind === 'cast') {
      if (p < 0.4) { const w = p / 0.4; pose.leanX = -0.55 * w; pose.yawExtra = -1.7 * w; pose.glow = 3.0 * w; pose.y = 0.09 * w; }
      else {
        const s = (p - 0.4) / 0.6;
        pose.leanX = -0.55 + 0.85 * s; pose.yawExtra = -1.7 + 3.1 * s;
        pose.glow = 3.0 * (1 - s * 0.5); pose.lunge = 0.26 * Math.sin(s * Math.PI);
        pose.y = 0.12 * Math.sin(s * Math.PI);
        pose.scaleY = 1 + 0.10 * Math.sin(s * Math.PI);
      }
    } else if (kind === 'claw') {
      const env = Math.sin(p * Math.PI);
      pose.lunge = 0.34 * env; pose.leanX = 0.34 * env; pose.yawExtra = 0.55 * env;
      pose.y = 0.10 * env;
      pose.scaleY = 1 + 0.13 * env; pose.scaleX = 1 - 0.05 * env; pose.scaleZ = pose.scaleX;
    } else { // swipe (enemigos)
      const env = Math.sin(p * Math.PI);
      pose.lunge = 0.30 * env; pose.leanX = 0.28 * env; pose.yawExtra = 0.48 * env;
      pose.y = 0.08 * env;
      pose.scaleY = 1 + 0.09 * env;
    }
  } else if (stateName === 'dodge') {
    const p = clamp((poseNow - entity.dodgePoseStart) / 0.18, 0, 1);
    pose.y = Math.sin(p * Math.PI) * 0.34;
    pose.rollZ = Math.sin(p * Math.PI) * 0.45;
    pose.yawExtra = Math.sin(p * Math.PI) * 0.3;
    pose.leanX = 0.2 * Math.sin(p * Math.PI);
    if (p < 0.5) {
      pose.scaleY = 1 + 0.15 * Math.sin(p * Math.PI);
      pose.scaleX = 1 - 0.05 * Math.sin(p * Math.PI); pose.scaleZ = pose.scaleX;
    } else {
      const land = (p - 0.5) / 0.5;
      pose.scaleY = 1 - 0.18 * land; pose.scaleX = 1 + 0.12 * land; pose.scaleZ = pose.scaleX;
    }
  } else if (stateName === 'hit') {
    const p = clamp(1 - (entity.flashPoseUntil - poseNow) / 0.22, 0, 1);
    const env = Math.sin(p * Math.PI);
    const away = (entity.dirX || entity.dirZ) ? (-entity.dirX * entity.animHitX - entity.dirZ * entity.animHitZ) : 0;
    pose.yawExtra = away * 0.45 * env;
    pose.leanX = -0.25 * env; pose.y = 0.05 * env;
    pose.scaleY = 1 - 0.08 * env; pose.scaleX = 1 + 0.06 * env; pose.scaleZ = pose.scaleX;
  } else if (stateName === 'down') {
    const p = clamp((poseNow - entity.animDownStart) / 0.45, 0, 1);
    const e = 1 - Math.pow(1 - p, 2);
    pose.leanX = -1.35 * e;
    pose.y = -0.12 * e;
    pose.scaleY = 1 - 0.7 * e; pose.scaleX = 1 + 0.25 * e; pose.scaleZ = 1 + 0.25 * e;
    pose.yawExtra = 0.2 * e;
  }
  return pose;
}
// El mixer es dueño del movimiento de los huesos: al cambiar de clip se
// hace crossFadeTo (0.15 s) y cada fotograma se avanza con mixer.update(dt).
// Sin asignaciones por fotograma en el camino del mixer: solo se lee el
// estado ya calculado por advanceAnimation. El cuerpo entero solo aplica
// el bob (pose.y) y el yaw de orientación; lean/roll quedan en los clips.
function playRigClip(entity, clipName) {
  const rig = entity.rig; if (!rig) return;
  const action = rig.actions[clipName]; if (!action) return;
  if (rig.currentAction === action) return;
  if (rig.currentAction) rig.currentAction.crossFadeTo(action, 0.15, true);
  action.reset(); action.play();
  rig.currentAction = action; rig.currentClip = clipName;
}
function updateRigVisual(entity, pose, dt) {
  const rig = entity.rig; if (!rig) return;
  let clip = 'idle';
  if (entity.animState === 'down') clip = 'down';
  else if (entity.animState === 'dodge') clip = 'dodge';
  else if (entity.animState === 'attack') clip = entity.animKind === 'cast' ? 'cast' : 'attack';
  else if (entity.animState === 'hit') clip = 'hit';
  else if (entity.animState === 'walk') clip = entity.animSpeed >= 0.75 ? 'run' : 'walk';
  playRigClip(entity, clip);
  if (dt > 0) rig.mixer.update(dt);
  rig.group.position.set(0, pose.y * 0.6, 0);
  if (entity.dirX || entity.dirZ) rig.group.rotation.y = Math.atan2(entity.dirX, entity.dirZ);
  rig.group.rotation.x = 0; rig.group.rotation.z = 0;
  const flash = poseNow < entity.flashPoseUntil ? clamp((entity.flashPoseUntil - poseNow) / 0.22, 0, 1) : 0;
  for (const entry of rig.materials) {
    if (flash > 0) entry.material.color.lerpColors(entry.color, RED_COLOR, flash);
    else entry.material.color.copy(entry.color);
  }
  entity.group.position.set(entity.x, 0, entity.z);
}
function syncSpriteVisual(entity, moving, speedRatio = 0, dt = 0.016) {
  advanceAnimation(entity, moving, speedRatio);
  computeAnimPose(entity, entity.animState, _poseCur);
  if (entity.animBlend < 1) {
    computeAnimPose(entity, entity.animPrevState, _posePrev);
    for (const f of ANIM_POSE_FIELDS) _poseCur[f] += (_posePrev[f] - _poseCur[f]) * (1 - entity.animBlend);
  }
  const pose = _poseCur;
  if (entity.rig) { updateRigVisual(entity, pose, dt); return; }
  const flashStrength = poseNow < entity.flashPoseUntil ? clamp((entity.flashPoseUntil - poseNow) / 0.22, 0, 1) : 0;
  const shakeStrength = poseNow < entity.shakePoseUntil ? clamp((entity.shakePoseUntil - poseNow) / 0.18, 0, 1) : 0;
  const shakeX = Math.sin(poseNow * 55 + entity.bobPhase) * 0.035 * shakeStrength;
  const shakeZ = Math.cos(poseNow * 47 + entity.bobPhase) * 0.035 * shakeStrength;
  const lateralX = -entity.dirZ * pose.lateral;
  const lateralZ = entity.dirX * pose.lateral;
  if (entity.ballMesh) {
    // Paso F (§12): la rotación de rodadura la aplica updateBall; aquí solo
    // posición y escala leve en jammed.
    entity.group.position.set(entity.x, 0, entity.z);
    entity.ballMesh.scale.setScalar(entity.ballState === 'jammed' ? 0.94 : 1);
    return;
  }
  if (entity.juicerMesh) {
    // Paso E (§11): mismo tratamiento de pose que la llama (lean/roll/scale),
    // sobre el reptil primitivo de The Juicer.
    entity.group.position.set(entity.x, 0, entity.z);
    entity.juicerMesh.position.set(lateralX + shakeX, pose.y, lateralZ + shakeZ);
    entity.juicerMesh.rotation.x = pose.leanX;
    entity.juicerMesh.rotation.z = pose.rollZ;
    if (entity.dirX || entity.dirZ) entity.juicerMesh.rotation.y = Math.atan2(entity.dirX, entity.dirZ);
    entity.juicerMesh.scale.set(pose.scaleX, pose.scaleY, pose.scaleZ);
    if (entity.juicerMesh.userData.bodyMat) {
      entity.juicerMesh.userData.bodyMat.emissiveIntensity = 0.6 + Math.sin(poseNow * 4 + entity.bobPhase) * 0.25 + pose.glow;
    }
    if (flashStrength > 0 && entity.juicerMesh.userData.bodyMat) entity.juicerMesh.userData.bodyMat.emissive.setHex(0xff3333);
    else if (entity.juicerMesh.userData.bodyMat) entity.juicerMesh.userData.bodyMat.emissive.setHex(0x1a3300);
    return;
  }
  if (entity.flameMesh) {
    entity.group.position.set(entity.x, 0, entity.z);
    entity.flameMesh.position.set(lateralX + shakeX, pose.y, lateralZ + shakeZ);
    entity.flameMesh.rotation.x = pose.leanX;
    entity.flameMesh.rotation.z = pose.rollZ;
    entity.flameMesh.scale.set(pose.scaleX, pose.scaleY, pose.scaleZ);
    if (entity.flameMesh.userData.bodyMat) {
      entity.flameMesh.userData.bodyMat.emissiveIntensity = entity.charging ? 3.2 : 1.2 + Math.sin(poseNow * 5 + entity.bobPhase) * 0.3 + pose.glow;
    }
    return;
  }
  if (entity.model) {
    const model = entity.model;
    const ud = model.userData;
    if (flashStrength > 0) {
      if (entity.modelHasEmissive) {
        for (const entry of entity.modelMaterials) {
          if (entry.emissive !== undefined) {
            entry.material.emissive.setHex(0xff3333);
            entry.material.emissiveIntensity = (entry.emissiveIntensity || 1) + flashStrength * 1.4;
          }
        }
      } else {
        for (const entry of entity.modelMaterials) {
          if (entry.color) entry.material.color.lerpColors(entry.color, RED_COLOR, flashStrength);
        }
      }
    } else {
      for (const entry of entity.modelMaterials) {
        if (entry.emissive !== undefined) {
          entry.material.emissive.setHex(entry.emissive);
          entry.material.emissiveIntensity = entry.emissiveIntensity;
        }
        if (entry.color) entry.material.color.copy(entry.color);
      }
    }
    if (pose.glow > 0 && entity.modelHasEmissive) {
      for (const entry of entity.modelMaterials) {
        if (entry.emissive !== undefined) entry.material.emissiveIntensity = (entry.emissiveIntensity || 1) + pose.glow;
      }
    }
    const downFade = entity.animState === 'down' ? clamp((poseNow - entity.animDownStart) / 0.45, 0, 1) : 0;
    if (downFade > 0 && !entity.animDownFadeOn) {
      entity.animDownFadeOn = true;
      for (const entry of entity.modelMaterials) { entry.material.transparent = true; entry.material.needsUpdate = true; }
    } else if (downFade === 0 && entity.animDownFadeOn) {
      entity.animDownFadeOn = false;
      for (const entry of entity.modelMaterials) { entry.material.transparent = false; entry.material.opacity = 1; entry.material.needsUpdate = true; }
    }
    if (entity.animDownFadeOn) {
      for (const entry of entity.modelMaterials) entry.material.opacity = 1 - 0.55 * downFade;
    }
    model.scale.set(ud.baseScale * pose.scaleX, ud.baseScale * pose.scaleY, ud.baseScale * pose.scaleZ);
    model.position.set(
      ud.basePosition.x + entity.dirX * pose.lunge + lateralX + shakeX,
      ud.basePosition.y - ud.minY * (pose.scaleY - 1) + pose.y,
      ud.basePosition.z + entity.dirZ * pose.lunge + lateralZ + shakeZ,
    );
    if (entity.dirX || entity.dirZ) {
      model.rotation.y = Math.atan2(entity.dirX, entity.dirZ) + (ud.yawOffset ?? MODEL_YAW_OFFSET[entity.currentModelKey] ?? 0) + pose.yawExtra;
    }
    // Orden YXZ (ver prepareModelGroup): lean hacia la proa y sway lateral.
    model.rotation.x = pose.leanX;
    model.rotation.z = pose.rollZ;
    entity.group.position.set(entity.x, 0, entity.z);
    return;
  }
  const aspect = entity.sprite.userData.aspect || 1;
  entity.sprite.material.rotation = pose.rollZ * 0.5; // sway del sprite de respaldo al andar
  entity.sprite.scale.set(entity.facing * entity.baseWidth * aspect * pose.scaleX, entity.baseWidth * pose.scaleY, 1);
  entity.sprite.position.set(shakeX + lateralX, (entity.baseWidth / 2) * pose.scaleY + pose.y, shakeZ + lateralZ);
  entity.group.position.set(entity.x, 0, entity.z);
  if (flashStrength > 0) entity.sprite.material.color.lerpColors(WHITE_COLOR, RED_COLOR, flashStrength);
  else if (poseNow >= entity.flashPoseUntil) entity.sprite.material.color.set(0xffffff);
  if (entity.animState === 'down') {
    entity.sprite.material.transparent = true;
    entity.sprite.material.opacity = 1 - 0.45 * clamp((poseNow - entity.animDownStart) / 0.45, 0, 1);
  } else if (entity.state !== 'dying' && entity.sprite.material.opacity !== 1) {
    entity.sprite.material.opacity = 1;
  }
}
function applyKnockback(entity, dt) {
  if (entity.kx !== 0 || entity.kz !== 0) {
    tryMove(entity, entity.kx * dt, entity.kz * dt);
    const decay = Math.exp(-8 * dt); entity.kx *= decay; entity.kz *= decay;
  }
}
// Caído, sea el activo o el compañero: a los 3,5 s se levanta donde cayó.
function updateDown(char, dt) {
  if (nowSeconds() - char.downAt > 3.5) {
    char.down = false; char.hp = Math.ceil(effectiveMaxHp(char) * 0.5);
    toast(`${char.name} se recupera`); updateHUD();
  }
  syncSpriteVisual(char, false, 0, dt);
}
function updatePlayer(char, dt) {
  if (char.down) { updateDown(char, dt); return; }
  applyKnockback(char, dt);
  const input = currentInput();
  const dodging = nowSeconds() < char.dodgeUntil;
  let vx = 0, vz = 0, moving = false;
  if (dodging) { vx = char.dodgeDirX * 6; vz = char.dodgeDirZ * 6; moving = true; }
  else if (Math.hypot(input.x, input.z) > 0.05) {
    const speed = char.speed * (mounted && char === carl ? 1.8 : 1); // moto de carbón (S4)
    vx = input.x * speed; vz = input.z * speed; moving = true;
    if (input.x < -0.1) char.facing = -1; else if (input.x > 0.1) char.facing = 1;
    char.dirX = input.x; char.dirZ = input.z;
  }
  // La pose de caminar/corre solo avanza si el personaje se desplazó
  // de verdad: contra un muro la entrada inclina (input) pero sin
  // desplazamiento la pose pasa a idle en vez de simular pasos.
  const beforeX = char.x, beforeZ = char.z;
  if (moving) tryMove(char, vx * dt, vz * dt);
  const movedDist = Math.hypot(char.x - beforeX, char.z - beforeZ);
  const actuallyMoving = movedDist > 1e-6;
  syncSpriteVisual(char, actuallyMoving,
    actuallyMoving ? clamp(movedDist / Math.max(dt, 1e-6) / char.speed, 0, 1) : 0, dt);
}
// Un paso hacia `target` rodeando muros y cajas; false si no hay camino.
function walkToward(char, target, dt) {
  const point = pathWaypoint(char, target);
  if (!point) return false;
  const dx = point.x - char.x, dz = point.z - char.z, dist = Math.hypot(dx, dz) || 1;
  const step = Math.min(char.speed * dt, dist);
  tryMove(char, (dx / dist) * step, (dz / dist) * step);
  char.dirX = dx / dist; char.dirZ = dz / dist;
  if (dx < -0.1) char.facing = -1; else if (dx > 0.1) char.facing = 1;
  return true;
}
function updateCompanion(char, dt) {
  if (char === activeChar) return;
  if (char.down) { updateDown(char, dt); return; }
  applyKnockback(char, dt);
  const target = nearestEnemy(char, 5);
  let moving = false;
  if (target) {
    const dx = target.x - char.x, dz = target.z - char.z, dist = Math.hypot(dx, dz) || 1;
    // Dónut sin donutPrincess: sin misiles, solo melee -> cierra a
    // 1.2 (tryAttack ya bloquea spawnProjectile sin la bandera).
    const desired = (char.kind === 'carl' || (char.kind === 'donut' && !state.flags.donutPrincess)) ? 1.2 : 2.0;
    if (dist > desired) moving = walkToward(char, target, dt);
    char.dirX = dx / dist; char.dirZ = dz / dist;
    if (dx < -0.1) char.facing = -1; else if (dx > 0.1) char.facing = 1;
    tryAttack(char, { x: dx, z: dz });
  } else {
    const dist = Math.hypot(activeChar.x - char.x, activeChar.z - char.z);
    if (dist > 1.8 || !lineIsFree(char, activeChar, isFree)) {
      moving = walkToward(char, activeChar, dt);
      if (!moving) { char.x = activeChar.x; char.z = activeChar.z; } // sin camino: junto al activo
    }
  }
  syncSpriteVisual(char, moving, moving ? 1 : 0, dt);
}
function updateEnemy(enemy, dt) {
  if (enemy.state === 'dying') {
    const t = clamp((nowSeconds() - enemy.deathAt) / 0.8, 0, 1);
    if (enemy.sprite) {
      enemy.sprite.material.opacity = 1 - t;
      enemy.sprite.scale.y = enemy.baseWidth * (1 - t * 0.7);
    } else if (enemy.ballMesh) {
      enemy.ballMesh.scale.setScalar(1 - t * 0.5);
    } else if (enemy.model) {
      const ud = enemy.model.userData;
      enemy.model.scale.setScalar(ud.baseScale * (1 - t * 0.5));
      enemy.model.rotation.x = -t * 1.2;
    }
    enemy.group.position.y = -t * 0.4;
    if (t >= 1) removeEnemy(enemy);
    return;
  }
  if (enemy.state !== 'alive') return;
  // Telegrafía del goblin explosivo: parpadea en rojo antes de explotar.
  if (enemy.explosive && enemy.sprite) enemy.sprite.material.color.set(Math.floor(nowSeconds() * 6) % 2 ? 0xff3333 : 0xffffff);
  // Paso E (§10): hielo de Elle — los enemigos del refugio quedan congelados.
  if (nowSeconds() < (enemy.freezeUntil || -10)) { syncSpriteVisual(enemy, false, 0, dt); return; }
  applyKnockback(enemy, dt);
  const target = nearestCharacter(enemy);
  if (!target) { syncSpriteVisual(enemy, false, 0, dt); return; }
  const dx = target.x - enemy.x, dz = target.z - enemy.z, dist = Math.hypot(dx, dz);
  if (dx < -0.1) enemy.facing = -1; else if (dx > 0.1) enemy.facing = 1;
  // El modelo 3D de la hoarder se orienta con dirX/dirZ (syncSpriteVisual
  // aplica atan2 + MODEL_YAW_OFFSET.hoarder), no con facing del sprite.
  if (enemy.type === 'hoarder' && dist > 0) { enemy.dirX = dx / dist; enemy.dirZ = dz / dist; }
  if (enemy.type === 'hoarder') {
    if (enemy.charging) {
      // Telegrafía: resplandor y línea de aviso hacia el jugador.
      hoarderWarning.visible = true;
      hoarderWarning.position.set((enemy.x + target.x) / 2, 0.06, (enemy.z + target.z) / 2);
      hoarderWarning.scale.set(Math.max(dist, 0.1), 1, 1);
      hoarderWarning.rotation.y = -Math.atan2(dz, dx);
      hoarderWarning.material.opacity = 0.35 + (Math.floor(nowSeconds() * 8) % 2) * 0.3;
      if (nowSeconds() >= enemy.chargeUntil) {
        enemy.charging = false; enemy.lastAttack = nowSeconds();
        hoarderWarning.visible = false;
        spawnSparks(enemy.x, 1.6, enemy.z, 0x88ff33);
        const baseAngle = Math.atan2(dz, dx);
        for (let i = -2; i <= 2; i++) {
          const a = baseAngle + i * 0.14;
          spawnCockroachProjectile(enemy, Math.cos(a), Math.sin(a));
        }
      } else {
        syncSpriteVisual(enemy, false, 0, dt);
        if (enemy.sprite) enemy.sprite.material.color.set(Math.floor(nowSeconds() * 8) % 2 ? 0xaaff33 : 0xffffff);
        return;
      }
    } else hoarderWarning.visible = false;
    if (dist <= enemy.attackRange && nowSeconds() - enemy.lastAttack >= enemy.cooldown) {
      // Golpe de garra / embestida cuerpo a cuerpo (slam).
      enemy.lastAttack = nowSeconds(); squash(enemy);
      spawnSparks(target.x, 0.6, target.z, 0xff5533); triggerScreenShake(0.2, 0.12);
      damageCharacter(target, enemy.damage, enemy.x, enemy.z);
      syncSpriteVisual(enemy, false, 0, dt); return;
    }
    if (dist <= enemy.vomitRange && dist > enemy.attackRange && nowSeconds() - enemy.lastAttack >= enemy.cooldown) {
      enemy.charging = true; enemy.chargeUntil = nowSeconds() + 0.8;
      syncSpriteVisual(enemy, false, 0, dt); return;
    }
    if (dist <= enemy.chaseRange) {
      tryMove(enemy, (dx / dist) * enemy.speed * dt, (dz / dist) * enemy.speed * dt);
      syncSpriteVisual(enemy, true, 1, dt); return;
    }
    syncSpriteVisual(enemy, false, 0, dt); return;
  }
  if (enemy.type === 'ball') { updateBall(enemy, dt); return; }
  if (enemy.type === 'juicer') {
    // Paso E (§11): melee pesado (golpe + sacudón). El agarre es el
    // diálogo guionizado de damageEnemy (66% / 33% de vida).
    if (enemy.grabbing) { syncSpriteVisual(enemy, false, 0, dt); return; }
    if (dist <= enemy.attackRange && nowSeconds() - enemy.lastAttack >= enemy.cooldown) {
      enemy.lastAttack = nowSeconds(); squash(enemy);
      spawnSparks(target.x, 0.8, target.z, 0xff5533); triggerScreenShake(0.3, 0.25);
      damageCharacter(target, enemy.damage, enemy.x, enemy.z);
      syncSpriteVisual(enemy, false, 0, dt); return;
    }
    if (dist <= enemy.chaseRange && dist > enemy.attackRange) {
      tryMove(enemy, (dx / dist) * enemy.speed * dt, (dz / dist) * enemy.speed * dt);
      if (dist > 0) { enemy.dirX = dx / dist; enemy.dirZ = dz / dist; }
      syncSpriteVisual(enemy, true, 1, dt); return;
    }
    syncSpriteVisual(enemy, false, 0, dt); return;
  }
  if (enemy.type === 'flame') {
    if (enemy.charging) {
      if (nowSeconds() >= enemy.chargeUntil) {
        enemy.charging = false; enemy.lastAttack = nowSeconds();
        spawnLavaProjectile(enemy, dx, dz);
      }
      syncSpriteVisual(enemy, false, 0, dt); return;
    }
    if (dist <= enemy.attackRange && nowSeconds() - enemy.lastAttack >= enemy.cooldown) {
      enemy.charging = true; enemy.chargeUntil = nowSeconds() + 0.6;
      syncSpriteVisual(enemy, false, 0, dt); return;
    }
    if (dist <= enemy.chaseRange && dist > enemy.attackRange) {
      tryMove(enemy, (dx / dist) * enemy.speed * dt, (dz / dist) * enemy.speed * dt);
      syncSpriteVisual(enemy, true, 1, dt); return;
    }
    syncSpriteVisual(enemy, false, 0, dt); return;
  }
  let moving = false;
  if (dist <= enemy.chaseRange && dist > enemy.attackRange) {
    tryMove(enemy, (dx / dist) * enemy.speed * dt, (dz / dist) * enemy.speed * dt); moving = true;
  } else if (dist <= enemy.attackRange && nowSeconds() - enemy.lastAttack >= enemy.cooldown) {
    enemy.lastAttack = nowSeconds(); squash(enemy);
    damageCharacter(target, enemy.damage, enemy.x, enemy.z);
  }
  syncSpriteVisual(enemy, moving, moving ? 1 : 0, dt);
}
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    const speed = p.speed || 14;
    p.mesh.position.x += p.dx * speed * dt; p.mesh.position.z += p.dz * speed * dt;
    let hit = p.life <= 0 || !isWalkable(p.mesh.position.x, p.mesh.position.z, 0.1);
    if (!hit && p.hostile) {
      for (const c of characters) {
        if (!c.down && nowSeconds() >= c.dodgeUntil && Math.hypot(c.x - p.mesh.position.x, c.z - p.mesh.position.z) < 0.55) {
          damageCharacter(c, p.damage, p.mesh.position.x - p.dx * 0.2, p.mesh.position.z - p.dz * 0.2);
          hit = true; break;
        }
      }
    } else if (!hit) {
      for (const e of enemies) {
        if (e.state === 'alive' && Math.hypot(e.x - p.mesh.position.x, e.z - p.mesh.position.z) < (e.type === 'ball' ? 1.25 : 0.55)) {
          damageEnemy(e, p.damage, p.mesh.position.x - p.dx * 0.2, p.mesh.position.z - p.dz * 0.2);
          hit = true; break;
        }
      }
    }
    if (hit) { scene.remove(p.mesh); projectiles.splice(i, 1); }
  }
}
function updateSparks(dt) {
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life += dt;
    s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt;
    s.mesh.material.opacity = 1 - s.life / s.max;
    if (s.life >= s.max) { scene.remove(s.mesh); sparks.splice(i, 1); }
  }
}
function updateEnemyVisibility() {
  for (const e of enemies) e.group.visible = !!state.visitedZones[zoneAt(e.x, e.z)?.id];
}
function updateWalls() {
  const camDir = new THREE.Vector3().subVectors(activeChar.group.position, camera.position);
  const distPlayer = camDir.length(); camDir.normalize();
  for (const wall of wallMeshes) {
    // Zonas no visitadas: completamente invisibles. El fundido
    // entre-cámara (0.25) solo aplica a muros de zonas visitadas.
    if (!state.visitedZones[wall.userData.zoneId]) {
      wall.visible = false;
      wall.material.opacity = 0;
      continue;
    }
    wall.visible = true;
    const toWall = new THREE.Vector3().subVectors(wall.position, camera.position);
    const distWall = toWall.length(); toWall.normalize();
    const between = toWall.dot(camDir) > 0.85 && distWall < distPlayer - 0.3;
    wall.material.opacity = between ? 0.25 : 1;
    wall.material.depthWrite = !between; // atenuado no recorta los marcadores de detrás
  }
}
function updateCamera(dt) {
  const desired = new THREE.Vector3(clamp(activeChar.x, -8, 16), 0, clamp(activeChar.z, -11, 7));
  cameraFocus.lerp(desired, 1 - Math.exp(-4 * dt));
  camera.position.copy(cameraFocus).addScaledVector(CAM_OFFSET, CAM_BASE_DIST * zoomFactor);
  if (nowSeconds() < shakeUntil) {
    const k = shakeAmp * (shakeUntil - nowSeconds()) / 0.6;
    camera.position.x += (Math.random() - 0.5) * k;
    camera.position.y += (Math.random() - 0.5) * k;
    camera.position.z += (Math.random() - 0.5) * k;
  }
  camera.lookAt(cameraFocus);
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (hitstopRemaining > 0) {
    // Hitstop: la simulación y poseNow quedan congeladas; solo se
    // renderiza la última pose. Las mecánicas ya se resolvieron al
    // aplicar el daño, así que no se pierde ningún estado.
    hitstopRemaining -= dt;
    updateCamera(dt); updateWalls(); renderer.render(scene, camera);
    return;
  }
  if (trapGroup.visible && trapGroup.userData.lampMat) {
    trapGroup.userData.lampMat.emissiveIntensity = 1.5 + Math.sin(nowSeconds() * 6) * 1.2; // trampa explosiva activa (D2)
  }
  if (!isFrozen()) {
    poseNow += dt;
    updatePlayer(activeChar, dt);
    if (mounted) { donut.x = carl.x; donut.z = carl.z; if (donut.down) updateDown(donut, dt); }
    else for (const c of characters) if (c !== activeChar) updateCompanion(c, dt);
    updateMotoVisual();
    for (const e of [...enemies]) updateEnemy(e, dt);
    updateResidents(dt); updateYolandaCover();
    updateProjectiles(dt);
    updateSparks(dt);
    detectZone();
  }
  updateEnemyVisibility(); updateToasts(dt);
  updateInteractPrompt(); // también en pausa o diálogo, para ocultarlo
  updateCamera(dt);
  updateWalls();
  updateDebugHud();
  drawMinimap();
  if (mapOpen) drawFloorMap($('full-map-canvas'), { labels: true });
  renderer.render(scene, camera);
}
updateVisitedVisibility();
updateHUD();
animate();
window.__gameReady = true;
export { SCENES }; // referencia explícita: las escenas viven en story.js
