import { Look } from './entities';

export interface NpcDef {
  id: string;
  name: string;
  role: string;
  lines: string[];
  /** Handed over the first time you finish talking to them. */
  gift?: string;
  look: Look;
}

export const NPCS: NpcDef[] = [
  {
    id: 'trevor',
    name: 'TREVOR',
    role: 'HUMIDITY EXPERT',
    lines: [
      'It is not the heat. It is the humidity. And the heat. And the lizard people who run the utility company.',
      'I have filed eleven complaints. They sent me a coupon for a smoothie. It melted in the envelope.',
      'Anyway. The whole state is one strip mall on top of a swamp. You get used to it. That is the scary part.',
    ],
    look: { skin: '#c98d63', skinDark: '#ab7350', hair: '#2b2724', shirt: '#e0ad3c', pants: '#4a4237', hairStyle: 3 },
  },
  {
    id: 'deb',
    name: 'DEB',
    role: 'STRIP MALL QUEEN',
    lines: [
      'Everything is a dollar. Except the things that are not a dollar.',
      'We got a nail salon, a vape shop, and a store that sells only phone cases for phones that do not exist.',
      'Cash only. Or vibes. I take vibes.',
    ],
    look: { skin: '#f2d3b3', skinDark: '#d8b189', hair: '#c9a227', shirt: '#6b4b8a', pants: '#2b2724', hairStyle: 0 },
  },
  {
    id: 'dale',
    name: 'DALE',
    role: 'RETIRED. VERY RETIRED.',
    lines: [
      'You are new. I can tell, you still walk like you got somewhere to be.',
      'I moved here for the weather. Turns out the weather is a war crime.',
      'Do not drink the tap water. Do not drink the bottled water either. Same water, now with a picture of a beach on it.',
    ],
    look: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#d9d3c5', shirt: '#d9d3c5', pants: '#7a6a52', hairStyle: 0 },
  },
  {
    id: 'marla',
    name: 'MARLA',
    role: 'REALTOR',
    lines: [
      'This unit has great natural light. It is mostly natural heat, but it is light-shaped.',
      'The HOA is very active. They recently voted to ban fun. It passed unanimously.',
      'If you hear screaming at three in the morning, that is the plumbing. Probably. Sign here.',
    ],
    look: { skin: '#f2d3b3', skinDark: '#d8b189', hair: '#8a5b3a', shirt: '#c8493d', pants: '#3d4e69', hairStyle: 3 },
  },
  {
    id: 'buck',
    name: 'BUCK',
    role: 'GATOR WRESTLER',
    lines: [
      'You look like you could use a shotgun. Take mine. I got nine.',
      'Rule one with gators: they do not want to fight. Rule two: they are lying.',
      'I named my boat after my ex-wife. It also sinks.',
    ],
    gift: 'shotgun',
    look: { skin: '#8a5b3a', skinDark: '#6f4830', hair: '#2b2724', shirt: '#4e8a4a', pants: '#3f4a35', hairStyle: 2 },
  },
  {
    id: 'shirley',
    name: 'SHIRLEY',
    role: 'MOTEL CLERK',
    lines: [
      'Room twelve is available. Room twelve is always available.',
      'The pool is closed. The pool has been closed since the last hurricane took it.',
      'Ice machine is out. So is the wall behind it. Enjoy your stay.',
    ],
    look: { skin: '#c98d63', skinDark: '#ab7350', hair: '#2b2724', shirt: '#3f80b2', pants: '#2b2724', hairStyle: 1 },
  },
  {
    id: 'kayla',
    name: 'KAYLA',
    role: 'SUNSCREEN VENDOR',
    lines: [
      'SPF four. It is basically a suggestion.',
      'The sun here does not tan you. It interrogates you.',
      'Buy two and I will throw in a hat that is mostly a visor.',
    ],
    look: { skin: '#f2d3b3', skinDark: '#d8b189', hair: '#d9a227', shirt: '#e07b39', pants: '#7a6a52', hairStyle: 3 },
  },
  {
    id: 'ray',
    name: 'OFFICER RAY',
    role: 'SWEATPORT POLICE',
    lines: [
      'I have been on shift for nineteen hours. The sun is my supervisor.',
      'If you see a guy in a gator costume, do not shoot him. That is my brother.',
      'Wanted level goes up, cops come out. That is the system. I did not build it, I just wear it.',
    ],
    look: { skin: '#8a5b3a', skinDark: '#6f4830', hair: '#2b2724', shirt: '#2f5d86', pants: '#2b2724', hairStyle: 1 },
  },
  {
    id: 'penny',
    name: 'PENNY',
    role: 'SWAMP TOUR GUIDE',
    lines: [
      'This is a swamp. It is also a lake with opinions.',
      'You see that log? Not a log.',
      'Tour is forty minutes. Bring your own machete. Bring your own legs.',
    ],
    look: { skin: '#c98d63', skinDark: '#ab7350', hair: '#5b3c2a', shirt: '#55684a', pants: '#3f4a35', hairStyle: 2 },
  },
  {
    id: 'gus',
    name: 'GUS',
    role: 'DOCKSIDE FISHER',
    lines: [
      'Caught a fish this big. Then it caught me.',
      'The water is fine. Define fine.',
      'There is a duffel bag out here somewhere. Belongs to a guy who no longer needs it.',
    ],
    look: { skin: '#e9bb92', skinDark: '#cf9d73', hair: '#d9d3c5', shirt: '#7fa8c9', pants: '#3d4e69', hairStyle: 0 },
  },
];

/** Which district each one stands in, and where inside it. */
export const NPC_SPOTS: { def: number; district: number; ox: number; oz: number }[] = [
  { def: 0, district: 4, ox: 150, oz: -640 },
  { def: 1, district: 4, ox: -260, oz: 250 },
  { def: 2, district: 1, ox: 120, oz: -120 },
  { def: 3, district: 8, ox: 90, oz: 140 },
  { def: 4, district: 0, ox: -120, oz: 160 },
  { def: 5, district: 7, ox: 60, oz: -80 },
  { def: 6, district: 3, ox: 180, oz: 120 },
  { def: 7, district: 2, ox: -140, oz: 100 },
  { def: 8, district: 6, ox: 100, oz: -140 },
  { def: 9, district: 2, ox: 220, oz: -260 },
];

export interface Npc {
  def: NpcDef;
  x: number;
  z: number;
  seed: number;
  talked: boolean;
  /** Which way they are standing, so you can walk round behind them. */
  face: number;
}

export function districtCentre(x0: number, z0: number, x1: number, z1: number): { x: number; z: number } {
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
}
