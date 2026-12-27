'use client';
import { useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { distance, findPath, walkable, type Point } from '@/lib/navigation';
import { objectRoom, scenarios } from '@/lib/scenarios';
import { asset, paperDoors, papers, paperTownBlocks, roomBlocks, type Paper, type Prop } from '@/lib/paper';
import type { WorldProps } from './World';

// 종이 인형 장면: 공간·빛·그림자·카메라는 3D, 인물과 소품은 투명 배경 그림을 세운 판이다.
const wx = (x: number) => (x - 400) / 40;
const wz = (y: number) => (y - 220) / 40;
const TALL = { town: 2.3, room: 2.7, prologue: 2.3, trial: 2.75 };
const FRAMES = 12;

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(name: string) {
  let hit = images.get(name);
  if (!hit) {
    hit = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { images.delete(name); reject(new Error(name)); };
      img.src = asset(name);
    });
    images.set(name, hit);
  }
  return hit;
}

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

const tiles = (base: string, line: string, repeat: [number, number]) => canvasTexture(128, 128, g => {
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = line; g.lineWidth = 3;
  g.strokeRect(0, 0, 64, 64); g.strokeRect(64, 64, 64, 64);
  g.strokeRect(64, 0, 64, 64); g.strokeRect(0, 64, 64, 64);
}, repeat);

const planks = (repeat: [number, number]) => canvasTexture(256, 128, g => {
  ['#c79a68', '#bf9160', '#cda271', '#c4965f'].forEach((c, i) => {
    g.fillStyle = c; g.fillRect(0, i * 32, 256, 32);
    g.fillStyle = '#9b6f45'; g.fillRect(0, i * 32, 256, 2); g.fillRect((i * 97) % 256, i * 32, 2, 32);
  });
}, repeat);

const floors = {
  tile: () => tiles('#e6dfd0', '#cbbfa9', [27, 6]),
  wood: () => planks([13.5, 6]),
  paving: () => tiles('#c9c4ba', '#a9a397', [27, 6]),
  stone: () => tiles('#cfcbd0', '#b3aeb8', [18, 4]),
};

class Stage {
  /** 밤 장면에서 건물과 나무 그림을 어둡게 하는 색 */
  tint = '#ffffff';
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 800 / 440, 0.1, 120);
  renderer: THREE.WebGLRenderer;
  dead = false;
  private textures = new Map<string, THREE.Texture>();
  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'world-canvas';
    host.appendChild(this.renderer.domElement);
  }
  texture(name: string) {
    let t = this.textures.get(name);
    if (!t) {
      t = new THREE.Texture();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.textures.set(name, t);
      const target = t;
      loadImage(name).then(img => { if (!this.dead) { target.image = img; target.needsUpdate = true; } }).catch(() => {});
    }
    return t;
  }
  light(sky: string, ground: string, sun: string, power: number, from: [number, number, number], ambient = 2.1, span = 14) {
    this.scene.add(new THREE.HemisphereLight(sky, ground, ambient));
    const d = new THREE.DirectionalLight(sun, power);
    d.position.set(...from);
    d.castShadow = true;
    d.shadow.mapSize.set(1024, 1024);
    Object.assign(d.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: 60 });
    d.shadow.bias = -0.002;
    this.scene.add(d);
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }
  floor(w: number, d: number, x: number, z: number, y: number, look: string | THREE.Texture) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial(typeof look === 'string' ? { color: look } : { map: look }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }
  /** 바닥에 세운 그림. 높이에 맞춰 폭은 그림 비율대로 정한다. */
  cutout(name: string, height: number, x: number, z: number, lift = 0, color = '#ffffff') {
    const mat = new THREE.MeshBasicMaterial({ color, map: this.texture(name), alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), mat);
    m.position.set(x, lift, z);
    m.scale.set(height, height, 1);
    m.castShadow = true;
    m.visible = false;
    loadImage(name).then(img => { m.scale.set(height * img.width / img.height, height, 1); m.visible = true; }).catch(() => {});
    this.scene.add(m);
    return m;
  }
  /** 뒷벽. 아주 넓은 화면에서도 비지 않게 양옆에 좌우를 뒤집은 벽을 잇는다. */
  backdrop(name: string, width: number, height: number, z: number) {
    for (const i of [-1, 0, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: this.texture(name), side: THREE.DoubleSide }));
      m.position.set(i * width, height / 2, z);
      if (i) m.scale.x = -1;
      this.scene.add(m);
    }
  }
  building(name: string, label: string, w: number, h: number, x: number, front: number, wall: string, signY: number, ink: string, signSize = 0.105) {
    const depth = 3.4;
    const side = new THREE.MeshLambertMaterial({ color: wall });
    const face = new THREE.MeshBasicMaterial({ color: this.tint });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), [side, side, side, side, face, side]);
    m.position.set(x, h / 2, front - depth / 2);
    m.castShadow = true;
    this.scene.add(m);
    this.box(w + 0.35, 0.22, depth + 0.35, '#3a4560', x, h, front - depth / 2);
    loadImage(name).then(img => {
      if (this.dead) return;
      face.map = canvasTexture(img.width, img.height, g => {
        g.drawImage(img, 0, 0);
        if (!label) return;
        g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
        let size = img.height * signSize;
        g.font = `900 ${size}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
        size *= Math.min(1, img.width * 0.78 / g.measureText(label).width);
        g.font = `900 ${size}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
        g.fillText(label, img.width / 2, img.height * signY);
      });
      face.needsUpdate = true;
    }).catch(() => {});
  }
  lamp(x: number, z: number) {
    this.box(0.09, 2.7, 0.09, '#33405a', x, 0, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe9ad' }));
    bulb.position.set(x, 2.85, z);
    this.scene.add(bulb);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: canvasTexture(64, 64, g => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, '#ffe2a0aa'); r.addColorStop(1, '#ffe2a000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
      transparent: true, depthWrite: false,
    }));
    glow.position.set(x, 2.85, z + 0.05);
    glow.scale.setScalar(2.4);
    this.scene.add(glow);
  }
  sky(top: string, bottom: string) {
    this.scene.background = canvasTexture(4, 256, g => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, top); l.addColorStop(0.75, bottom); g.fillStyle = l; g.fillRect(0, 0, 4, 256); });
  }
  dispose() {
    this.dead = true;
    this.scene.traverse(o => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshBasicMaterial[]) { m.map?.dispose(); m.dispose(); }
    });
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

function buildTown(s: Stage, look: Paper, names: string[], benches: boolean) {
  s.sky(...look.sky);
  s.tint = look.tint;
  s.scene.fog = new THREE.Fog(look.fog, 24, 52);
  s.light('#fff0dc', '#7f8a6b', look.sun, look.sunPower, [-9, 13, 11], look.ambient);
  s.floor(90, 60, 0, -6, -0.03, '#90a56b');
  s.floor(60, 3, 0, 0.05, 0.02, tiles('#d8cbb2', '#bfb095', [30, 1.5]));
  s.floor(60, 1.4, 0, 3.75, 0.02, tiles('#d8cbb2', '#bfb095', [30, 0.7]));
  s.floor(60, 1.7, 0, 2.25, 0, '#5a6275');
  s.floor(2.4, 14, wx(500), -7.4, 0.01, '#5a6275');
  for (let x = -29; x < 30; x += 2) s.floor(1, 0.09, x, 2.25, 0.012, '#f1e6c4');
  for (let i = 0; i < 6; i++) s.floor(0.28, 1.6, wx(455) + i * 0.48, 2.25, 0.014, '#f3ecd9');
  for (const z of [1.47, 3.08]) s.box(60, 0.1, 0.12, '#b9ab91', 0, 0, z);
  const front = wz(184);
  look.buildings.forEach((b, i) => s.building(b.image, names[i], [4.7, 4.7, 5.35][i], [3.65, 3.65, 4][i], wx([120, 336, 673][i]), front, b.wall, b.signY, b.ink, b.signSize));
  s.building('f_cafe', '법률 상담소', 5, 3.7, wx(120) - 5.6, front, '#d8bd92', 0.235, '#5d3b22');
  s.building('f_house', '', 4.6, 4.6, wx(673) + 5.4, front, '#a0503d', 0, '');
  // 뒷줄 집들은 멀리 겹쳐 마을 깊이를 만든다.
  for (const [x, h, z] of [[-13, 6.4, -8], [-6.6, 6, -8.3], [-1.6, 6.6, -7.8], [6.5, 6.8, -8], [12.5, 6.1, -8.3]]) s.building('f_house', '', h, h, x, z, '#96503f', 0, '');
  for (const [x, z, h] of [[wx(228), -0.55, 2.7], [wx(541), -0.5, 2.8], [-13.5, 4.6, 3.1], [13.8, 4.6, 3.2], [wx(500) - 1.7, -5.4, 3.4], [wx(500) + 1.7, -5, 3.2]]) s.cutout('p_tree', h, x, z, 0, look.tint);
  for (const x of [-9.7, 1.5, 9.8]) s.lamp(x, 1.3);
  if (benches) for (const x of [-4.6, 4.4]) {
    s.box(1.7, 0.1, 0.5, '#a9703f', x, 0.42, 4.55);
    s.box(1.7, 0.5, 0.08, '#b97c49', x, 0.55, 4.8);
    for (const d of [-0.7, 0.7]) s.box(0.1, 0.42, 0.42, '#3f4a60', x + d, 0, 4.58);
  }
  for (let i = 0; i < 16; i++) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshLambertMaterial({ color: ['#6f8f55', '#7f9c5c', '#d99a5b'][i % 3], flatShading: true }));
    bush.position.set(-9 + i * 1.2, 0.2, 5.5 + (i % 2) * 0.2);
    bush.castShadow = true;
    s.scene.add(bush);
  }
}

function buildRoom(s: Stage, wall: string, floor: THREE.Texture) {
  s.scene.background = new THREE.Color('#2a2f45');
  s.light('#fff4e2', '#9c8468', '#ffe7c2', 2, [-5, 12, 9]);
  s.floor(54, 12, 0, 2.6, 0, floor);
  s.backdrop(wall, 18.2, 7.8, wz(96));
  s.box(54, 0.28, 0.12, '#7d5c43', 0, 0, wz(96) + 0.06);
}

export default function World3D({ room, scenario, scene = 0, mode, onInteract, direction, ref, onNearby, reaction = 'calm' }: WorldProps) {
  const host = useRef<HTMLDivElement>(null);
  const actor = useRef<Point>({ x: 400, y: 300 });
  const live = useRef({ onInteract, onNearby, direction, scene, reaction });
  live.current = { onInteract, onNearby, direction, scene, reaction };
  useImperativeHandle(ref, () => ({ interact: () => live.current.onInteract({ ...actor.current }) }), []);

  useEffect(() => {
    const el = host.current!;
    const sc = scenarios[scenario];
    const set = papers[scenario];
    const s = new Stage(el);
    const hero = TALL[mode], indoor = mode === 'room', walking = mode === 'town' || indoor;
    const objects = indoor ? sc.objects.filter((_, i) => objectRoom(sc, i) === room) : [];
    const blocks = indoor ? roomBlocks(objects.map(o => set.props[o.id]).filter((p): p is Prop => !!p)) : paperTownBlocks;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const p = actor.current = indoor ? { x: 312, y: 330 } : { x: 400, y: 236 };
    const anchors = new Map<string, THREE.Vector3>();
    let path: Point[] = [], raf = 0, last = 0, t = 0, near = '', facing: 'side' | 'front' | 'back' = 'front', turn = 0, sceneAt = 0, shownScene = -1;

    let targets: (Point & { name: string })[] = [];
    if (mode === 'room') {
      const inside = set.rooms[room === 0 ? 0 : 1];
      buildRoom(s, inside.wall, floors[inside.floor]());
      for (const o of objects) {
        const prop = set.props[o.id];
        if (!prop) continue;
        s.cutout(prop.image, prop.height, wx(prop.x), wz(prop.y), prop.lift);
        anchors.set(o.id, new THREE.Vector3(wx(prop.x), (prop.lift ?? 0) + prop.height + 0.3, wz(prop.y)));
      }
      targets = objects;
    } else if (mode === 'trial') {
      buildRoom(s, set.trial.wall, floors[set.trial.floor]());
      s.cutout(set.trial.desk, 1.75, 0, 1.15);
      s.cutout(set.trial.official, 2.75, 0, -0.9);
    } else {
      buildTown(s, set, [...sc.rooms, sc.venue], mode === 'town');
      targets = paperDoors.map(d => ({ ...d, name: d.room === 2 ? sc.venue : sc.rooms[d.room] }));
      paperDoors.forEach(d => anchors.set(`door-${d.room}`, new THREE.Vector3(wx(d.x), 1.9, wz(196))));
      if (mode === 'town' && set.greeter) s.cutout(set.greeter, 2.1, wx(735), wz(208));
    }

    // 주인공: 걷기 그림판(옆·앞·뒤 12장씩)과 서 있는 그림
    const sheet = s.texture('haru_walk');
    sheet.repeat.set(1 / FRAMES, 1 / 3);
    const walker = s.cutout('haru_walk', hero, 0, 0);
    loadImage('haru_walk').then(() => { walker.scale.set(hero * 2 / 3, hero, 1); }).catch(() => {});
    const idle = s.cutout('haru', hero, 0, 0);
    const pose = mode === 'trial' ? { point: s.cutout('haru_point', 2.85, -2.7, 1.7), stand: s.cutout('haru', 2.75, -2.9, 1.7), rival: s.cutout(set.rival, 2.95, 2.9, 1.7), shaken: s.cutout(`${set.rival}_shaken`, 2.95, 2.9, 1.7) } : null;
    const shock = mode === 'prologue' ? s.cutout(set.shock, hero, wx(170), 1.1) : null;
    const met = mode === 'prologue' && set.meets ? s.cutout(set.rival, 2.45, wx(170) + 1.6, 0.9) : null;
    const goal = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 24), new THREE.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.9, depthWrite: false }));
    goal.rotation.x = -Math.PI / 2; goal.position.y = 0.05; goal.visible = false;
    s.scene.add(goal);

    // 가을 잎
    const leaves = !indoor && mode !== 'trial' && !calm ? new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#f3a03f', size: 0.13 })) : null;
    if (leaves) {
      const pos = new Float32Array(60 * 3);
      for (let i = 0; i < 60; i++) pos.set([Math.random() * 26 - 13, Math.random() * 7, Math.random() * 8 - 2], i * 3);
      leaves.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      s.scene.add(leaves);
    }

    const keys = new Set<string>();
    const busy = () => !!document.querySelector('[role="dialog"]');
    const down = (e: KeyboardEvent) => {
      if (!walking || (e.target as HTMLElement).matches('input,select,textarea') || busy()) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'e'].includes(k)) return;
      e.preventDefault();
      keys.add(k);
      if (k === 'e' && !e.repeat) live.current.onInteract({ ...p });
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const clear = () => keys.clear();
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', clear);

    const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
    const click = (e: MouseEvent) => {
      if (!walking) return;
      const b = s.renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), s.camera);
      if (ray.ray.intersectPlane(ground, hit)) path = findPath(p, { x: hit.x * 40 + 400, y: hit.z * 40 + 220 }, indoor, blocks);
    };
    s.renderer.domElement.addEventListener('click', click);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      s.renderer.setSize(w, h, false);
      s.camera.aspect = w / h;
      s.camera.updateProjectionMatrix();
    };
    const watch = new ResizeObserver(resize);
    watch.observe(el);
    resize();

    const eye = new THREE.Vector3(), look = new THREE.Vector3(), eyeTo = new THREE.Vector3(), lookTo = new THREE.Vector3(), v = new THREE.Vector3();
    let first = true;

    const walk = (dt: number) => {
      const dir = live.current.direction;
      const l = keys.has('ArrowLeft') || keys.has('a') || dir === 'left', r = keys.has('ArrowRight') || keys.has('d') || dir === 'right';
      const u = keys.has('ArrowUp') || keys.has('w') || dir === 'up', d = keys.has('ArrowDown') || keys.has('s') || dir === 'down';
      let dx = 0, dy = 0;
      const step = 125 * dt;
      if (busy()) { keys.clear(); path = []; }
      else if (l || r || u || d) {
        path = [];
        dx = +r - +l; dy = +d - +u;
        const n = Math.hypot(dx, dy) || 1;
        dx = dx / n * step; dy = dy / n * step;
      } else if (path.length) {
        const n = distance(p, path[0]);
        if (n <= step) { dx = path[0].x - p.x; dy = path[0].y - p.y; path.shift(); }
        else { dx = (path[0].x - p.x) / n * step; dy = (path[0].y - p.y) / n * step; }
      }
      const from = { ...p };
      if (walkable({ x: p.x + dx, y: p.y }, indoor, blocks)) p.x += dx;
      if (walkable({ x: p.x, y: p.y + dy }, indoor, blocks)) p.y += dy;
      const mx = p.x - from.x, my = p.y - from.y, moving = Math.abs(mx) + Math.abs(my) > 0.05;
      if (moving) {
        if (Math.abs(mx) >= Math.abs(my) * 0.9) { facing = 'side'; turn = mx < 0 ? Math.PI : 0; }
        else facing = my > 0 ? 'front' : 'back';
      }
      return moving;
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
      last = now; t += dt;
      const breathe = calm ? 1 : 1 + Math.sin(t * 2.4) * 0.008;
      walker.visible = idle.visible = false;

      if (walking) {
        const moving = walk(dt);
        const x = wx(p.x), z = wz(p.y);
        const body = moving || facing === 'back' ? walker : idle;
        body.visible = true;
        body.position.set(x, 0, z);
        if (body === walker) {
          const row = { side: 0, front: 1, back: 2 }[facing];
          sheet.offset.set((moving ? Math.floor(t * 15) % FRAMES : 3) / FRAMES, (2 - row) / 3);
        } else idle.scale.y = hero * breathe;
        // 방향이 바뀌면 종이가 뒤집히듯 돈다.
        const want = facing === 'side' && moving ? turn : 0;
        walker.rotation.y += (want - walker.rotation.y) * Math.min(1, dt * 14);
        goal.visible = path.length > 0;
        if (path.length) { const g = path[path.length - 1]; goal.position.set(wx(g.x), 0.05, wz(g.y)); goal.scale.setScalar(1 + Math.sin(t * 6) * 0.12); }
        const close = targets.reduce<(typeof targets)[number] | undefined>((a, b) => !a || distance(p, b) < distance(p, a) ? b : a, undefined);
        const name = close && distance(p, close) < 135 ? close.name : '';
        if (name !== near) { near = name; live.current.onNearby?.(name); }
        const narrow = s.camera.aspect < 1.5 ? 1.12 : 1;
        if (indoor) { eyeTo.set(x * 0.35, 4.4, 11 * narrow); lookTo.set(x * 0.28, 1.75, -1); }
        else { eyeTo.set(x * 0.72, 4.6, 11.6 * narrow + z * 0.25); lookTo.set(x * 0.7, 1.5, -0.6); }
      } else if (pose) {
        const shaken = live.current.reaction === 'shaken';
        pose.point.visible = shaken; pose.stand.visible = !shaken;
        pose.shaken.visible = shaken; pose.rival.visible = !shaken;
        pose.stand.scale.y = 2.75 * breathe;
        pose.rival.scale.y = 2.95 * (2 - breathe);
        pose.shaken.position.x = 2.9 + (calm ? 0 : Math.sin(t * 34) * 0.025);
        eyeTo.set(Math.sin(t * 0.25) * (calm ? 0 : 0.5), 2.4, s.camera.aspect > 2.4 ? (shaken ? 7.6 : 8) : (shaken ? 8.6 : 9) * Math.max(1, 1.95 / s.camera.aspect)); lookTo.set(0, 1.6, 0);
      } else {
        const n = live.current.scene;
        if (n !== shownScene) { shownScene = n; sceneAt = t; }
        const pop = calm ? 1 : 1 + Math.exp(-(t - sceneAt) * 5) * 0.16 * Math.cos((t - sceneAt) * 18);
        const surprised = n === 1;
        shock!.visible = surprised;
        if (met) met.position.y = n > 0 ? 0 : -9;
        shock!.scale.y = hero * pop;
        idle.visible = !surprised;
        idle.position.set(wx(170), 0, 1.1);
        idle.scale.y = hero * breathe;
        const k = [0, 1, 0.45][n] ?? 0;
        eyeTo.set(wx(170) - 0.6 + k * 0.6, 2.6 - k * 0.5, 9.4 - k * 2.6); lookTo.set(wx(170) - 0.6 + k * 0.6, 0.35 + k * 0.1, 0);
      }

      if (leaves) {
        const a = leaves.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i++) {
          let y = a.getY(i) - dt * (0.35 + i % 5 * 0.07);
          if (y < 0.05) y = 6.5;
          a.setXYZ(i, a.getX(i) + Math.sin(t + i) * dt * 0.4, y, a.getZ(i));
        }
        a.needsUpdate = true;
      }

      const ease = first || calm ? 1 : 1 - Math.exp(-dt * 3.2);
      first = false;
      eye.lerp(eyeTo, ease); look.lerp(lookTo, ease);
      s.camera.position.copy(eye); s.camera.lookAt(look);
      s.renderer.render(s.scene, s.camera);

      // 이름표(HTML 단추)를 3D 위치에 붙인다. 화면 밖 대상은 가장자리에 남기고, 겹치면 가장 가까운 빈자리로 옮긴다.
      if (!anchors.size) return;
      const w = el.clientWidth, h = el.clientHeight, placed: { x: number; y: number; w: number; h: number }[] = [];
      const exit = el.parentElement?.querySelector<HTMLElement>('.room-exit');
      if (exit) placed.push({ x: exit.offsetLeft + exit.offsetWidth / 2, y: exit.offsetTop + exit.offsetHeight + 4, w: exit.offsetWidth + 8, h: exit.offsetHeight + 8 });
      el.parentElement?.querySelectorAll<HTMLElement>('[data-anchor]').forEach(tag => {
        const a = anchors.get(tag.dataset.anchor!);
        if (!a) return;
        v.copy(a).project(s.camera);
        const tw = tag.offsetWidth + 8, th = tag.offsetHeight + 8;
        const x = Math.min(w - tw / 2, Math.max(tw / 2, (v.x + 1) / 2 * w));
        const base = Math.max(th, (1 - v.y) / 2 * h);
        // y는 이름표의 아래 끝이다.
        const free = (y: number) => y >= th && y <= h && placed.every(o => Math.abs(o.x - x) >= (o.w + tw) / 2 || y <= o.y - o.h || y - th >= o.y);
        const y = [base, ...placed.flatMap(o => [o.y - o.h, o.y + th])].filter(free).sort((a, b) => Math.abs(a - base) - Math.abs(b - base))[0] ?? base;
        placed.push({ x, y, w: tw, h: th });
        tag.style.left = `${x}px`;
        tag.style.top = `${y}px`;
      });
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
      removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', clear);
      s.dispose();
    };
  }, [mode, room, scenario]);

  const label = mode === 'town' ? '하루동 마을 3D 장면' : mode === 'trial' ? '심문 공방 3D 장면' : '사건 3D 장면';
  return <div ref={host} className="paper-stage" role="img" aria-label={label} />;
}
