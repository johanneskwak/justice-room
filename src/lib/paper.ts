import type { Block, Point } from './navigation';

export const asset = (name: string) => `/paper/${name}.webp`;

// 좌표는 도트 화면과 같은 800x440 칸을 쓴다. 카메라가 남쪽에 있어 문은 모두 앞(아래)쪽을 본다.
export const paperTownBlocks: Block[] = [[22, 20, 196, 166], [238, 20, 196, 166], [566, 10, 214, 176]];
export const paperDoors: (Point & { room: number })[] = [{ x: 120, y: 210, room: 0 }, { x: 336, y: 210, room: 1 }, { x: 673, y: 210, room: 2 }];

/** 조사 대상 소품. x, y는 바닥 위치, lift는 벽에 걸린 높이, note는 조사 창에 띄우는 글자. */
export type Prop = { image: string; x: number; y: number; height: number; lift?: number; note?: string };
type Facade = { image: string; wall: string; signY: number; signSize?: number; ink: string };
type Floor = 'tile' | 'wood' | 'paving' | 'stone';
export type Paper = {
  /** 사건의 시간대. tint는 건물과 나무 그림에 곱하는 색. */
  sky: [string, string]; fog: string; sun: string; sunPower: number; ambient: number; tint: string;
  buildings: [Facade, Facade, Facade];
  rooms: [{ wall: string; floor: Floor }, { wall: string; floor: Floor }];
  props: Record<string, Prop>;
  trial: { wall: string; floor: Floor; desk: string; official: string };
  /** 상대방 그림. 당황한 그림은 이름 뒤에 _shaken이 붙는다. */
  rival: string;
  /** 도입부 두 번째 장면의 하루. meets면 상대방도 함께 나온다. */
  shock: string; meets: boolean;
  /** 마을에 서 있는 기관 직원 */
  greeter?: string;
};

// 도트 화면의 조사 대상 자리 다섯 곳에 맞춘 소품 자리
const wall = (image: string, height = 1.5, note?: string): Prop => ({ image, x: 220, y: 108, height, lift: 1.7, note });
const back = (image: string, height: number, note?: string): Prop => ({ image, x: 215, y: 152, height, note });
const middle = (image: string, height: number, note?: string): Prop => ({ image, x: 400, y: 190, height, note });
const table = (image: string, height = 1.5, note?: string): Prop => ({ image, x: 575, y: 262, height, note });
const left = (image: string, height = 1.4, note?: string): Prop => ({ image, x: 188, y: 250, height, note });
const codex: Prop = { image: 'p_codex', x: 668, y: 150, height: 1.4 };

/** 사건별 3D 장면. 순서는 scenarios와 같다. */
export const papers: Paper[] = [
  {
    sky: ['#4a5f94', '#f7c79b'], fog: '#efbf9b', sun: '#ffd9a6', sunPower: 2.4, ambient: 2.1, tint: '#ffffff',
    buildings: [{ image: 'f_store', wall: '#cfe0d2', signY: 0.135, ink: '#2f6f55' }, { image: 'f_shop', wall: '#ead9b8', signY: 0.12, ink: '#a4452f' }, { image: 'f_police', wall: '#8d9dbb', signY: 0.09, ink: '#26365f' }],
    rooms: [{ wall: 'w_store', floor: 'tile' }, { wall: 'w_shop', floor: 'wood' }],
    props: { calendar: wall('p_calendar', 1.5, '08 / 15'), terminal: middle('p_terminal', 2.7), box: table('p_box'), phone: table('p_phone'), bank: middle('p_bank', 2.7), codex, tip: { image: 'p_tip', x: 215, y: 160, height: 1.3 } },
    trial: { wall: 'w_police', floor: 'wood', desk: 'p_desk', official: 'officer' },
    rival: 'seller', shock: 'haru_shock', meets: false, greeter: 'officer',
  },
  {
    sky: ['#141c3c', '#565a92'], fog: '#3c4274', sun: '#aebcff', sunPower: 1.3, ambient: 1.5, tint: '#c3c9ec',
    buildings: [{ image: 'f_store', wall: '#8f9fa8', signY: 0.135, ink: '#2f6f55' }, { image: 'f_labor', wall: '#a39f94', signY: 0.15, ink: '#1f5a5c' }, { image: 'f_commission', wall: '#8f94a6', signY: 0.132, signSize: 0.08, ink: '#26365f' }],
    rooms: [{ wall: 'w_store', floor: 'tile' }, { wall: 'w_labor', floor: 'stone' }],
    props: { calendar: wall('p_schedule', 1.6, '21 : 30'), terminal: middle('p_pos', 1.9), roster: table('p_roster', 1.7), tip: left('p_tip'), text: middle('p_textphone', 2.2), record: back('p_kiosk', 2.6), phone: table('p_leaflet'), codex },
    trial: { wall: 'w_commission', floor: 'wood', desk: 'p_desk', official: 'commissioner' },
    rival: 'boss', shock: 'haru_labor', meets: true, greeter: 'commissioner',
  },
  {
    sky: ['#5fa8dc', '#dcf0f7'], fog: '#cfe6ee', sun: '#fff4dc', sunPower: 2.8, ambient: 2.3, tint: '#ffffff',
    buildings: [{ image: 'f_scene', wall: '#a86a4c', signY: 0.155, ink: '#a4452f' }, { image: 'f_repair', wall: '#dbe9f2', signY: 0.12, ink: '#1f5f94' }, { image: 'f_court', wall: '#d9c49c', signY: 0.19, signSize: 0.075, ink: '#5d3b22' }],
    rooms: [{ wall: 'w_street', floor: 'paving' }, { wall: 'w_repair', floor: 'tile' }],
    props: { calendar: wall('p_form', 1.5, '14 : 20'), terminal: middle('p_kiosk', 2.7), scene: table('p_sign', 2.3), tip: left('p_memo'), phone: table('p_estimate', 1.5, '180,000원'), codex },
    trial: { wall: 'w_court', floor: 'wood', desk: 'p_bench', official: 'judge' },
    rival: 'rider', shock: 'haru_tort', meets: true,
  },
  {
    sky: ['#7d86c4', '#ffd3c9'], fog: '#f3c6c4', sun: '#ffe0cc', sunPower: 2.4, ambient: 2.2, tint: '#fff6f6',
    buildings: [{ image: 'f_goods', wall: '#c9a5d6', signY: 0.15, ink: '#6a3b8c' }, { image: 'f_post', wall: '#c8604c', signY: 0.215, ink: '#a4322a' }, { image: 'f_mediation', wall: '#e6d9c2', signY: 0.222, ink: '#5d3b22' }],
    rooms: [{ wall: 'w_goods', floor: 'wood' }, { wall: 'w_post', floor: 'tile' }],
    props: { calendar: wall('p_contract', 1.7), chat: middle('p_order', 2.3), allowance: table('p_ledger', 1.5, '월 50,000원'), terms: left('p_norefund', 1.9, '환불 불가'), terminal: middle('p_postdesk', 2), phone: table('p_leaflet'), family: back('p_issuer', 2.6, '생년월일'), codex },
    trial: { wall: 'w_mediation', floor: 'wood', desk: 'p_desk', official: 'mediator' },
    rival: 'dealer', shock: 'haru_contract', meets: true, greeter: 'mediator',
  },
  {
    sky: ['#0d1230', '#3a4278'], fog: '#2a3160', sun: '#a2b2ff', sunPower: 1.1, ambient: 1.4, tint: '#b2badf',
    buildings: [{ image: 'f_library', wall: '#7c4a42', signY: 0.145, signSize: 0.075, ink: '#7a3426' }, { image: 'f_lawoffice', wall: '#33466b', signY: 0.19, ink: '#26365f' }, { image: 'f_constcourt', wall: '#9a9aa6', signY: 0.145, signSize: 0.075, ink: '#3a3560' }],
    rooms: [{ wall: 'w_library', floor: 'wood' }, { wall: 'w_lawoffice', floor: 'wood' }],
    props: { calendar: back('p_bookcase', 2.9), terminal: middle('p_search', 2.3), bill: table('p_bill', 1.8), stats: left('p_stats'), impact: middle('p_survey', 2.3), aid: back('p_aid', 1.7), phone: table('p_notepad'), codex },
    trial: { wall: 'w_constcourt', floor: 'stone', desk: 'p_bench', official: 'justice' },
    rival: 'attorney', shock: 'haru_const', meets: false,
  },
];

/** 바닥에 선 소품은 지나갈 수 없다. 벽에 붙은 것(y가 작은 것)은 걷는 범위 밖이라 뺀다. */
export const roomBlocks = (props: Prop[]): Block[] => props.filter(p => p.lift === undefined && p.y > 170).map(p => [p.x - 44, p.y - 30, 88, 40]);

let webgl: boolean | undefined;
export function canUsePaper(scenario: number): boolean {
  if (!papers[scenario] || typeof document === 'undefined') return false;
  if (new URLSearchParams(location.search).has('classic')) return false;
  if (webgl === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webgl = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { webgl = false; }
  }
  return webgl;
}
