// What you are carrying: a paper wheel of weapons. No grid, no bags — a gun
// takes the next empty spoke and you flick the ring to reach it.

export type ItemKind = 'weapon' | 'bag' | 'outfit' | 'junk';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  w: number;
  h: number;
  color: string;
  note: string;
  /** weapon */
  dmg?: number;
  mag?: number;
  rate?: number;
  spread?: number;
  /** bag */
  rows?: number;
  /** outfit */
  shirt?: string;
  pants?: string;
}

/**
 * The balance contract, so a gun's tier can be read before it is fired. Every
 * weapon is set from the same two anchors: hits to drop a walker (60 hp) and
 * hits to drop a bruiser (150 hp). dps is dmg x rate and ignores the reload, so
 * the magazine is the other half of the trade — the double barrel wins the first
 * bruiser in one and then stands there empty. The README carries the table; if a
 * number moves here, move it there too.
 */
export const ITEMS: Record<string, ItemDef> = {
  pistol: {
    id: 'pistol',
    name: 'TAPE PISTOL',
    kind: 'weapon',
    w: 2,
    h: 1,
    color: '#4f5d69',
    dmg: 30,
    mag: 12,
    rate: 6.5,
    spread: 0.045,
    note: 'Reliable. Mostly tape.',
  },
  smg: {
    id: 'smg',
    name: 'SWAMP SMG',
    kind: 'weapon',
    w: 3,
    h: 2,
    color: '#3b4653',
    dmg: 20,
    mag: 30,
    rate: 12,
    spread: 0.055,
    note: 'Sprays like a sprinkler.',
  },
  shotgun: {
    id: 'shotgun',
    name: 'GATOR BREACHER',
    kind: 'weapon',
    w: 4,
    h: 2,
    color: '#6b4a2f',
    dmg: 95,
    mag: 6,
    rate: 1.7,
    spread: 0.05,
    note: 'Loud. Very Florida.',
  },
  rifle: {
    id: 'rifle',
    name: 'PALMETTO AR',
    kind: 'weapon',
    w: 4,
    h: 2,
    color: '#6f6352',
    dmg: 42,
    mag: 20,
    rate: 8,
    spread: 0.02,
    note: 'For when the gators fight back.',
  },
  revolver: {
    id: 'revolver',
    name: 'SALTWATER SIX',
    kind: 'weapon',
    w: 3,
    h: 2,
    color: '#5a6472',
    dmg: 72,
    mag: 6,
    rate: 2,
    spread: 0.015,
    note: 'Six paper rounds. Count them.',
  },
  uzi: {
    id: 'uzi',
    name: 'POCKET BUZZ',
    kind: 'weapon',
    w: 3,
    h: 2,
    color: '#464f5a',
    dmg: 12,
    mag: 25,
    rate: 18,
    spread: 0.11,
    note: 'Chatters like a cicada.',
  },
  lever: {
    id: 'lever',
    name: 'BAYOU LEVER',
    kind: 'weapon',
    w: 4,
    h: 2,
    color: '#7a5a34',
    dmg: 100,
    mag: 8,
    rate: 1.5,
    spread: 0.008,
    note: 'One lever, eight arguments.',
  },
  double: {
    id: 'double',
    name: 'DOUBLE TROUBLE',
    kind: 'weapon',
    w: 4,
    h: 2,
    color: '#6b4a2f',
    dmg: 150,
    mag: 2,
    rate: 1.3,
    spread: 0.09,
    note: 'Two barrels. No third chance.',
  },
  fanny: {
    id: 'fanny',
    name: 'FANNY PACK',
    kind: 'bag',
    w: 2,
    h: 1,
    color: '#c96a2f',
    rows: 1,
    note: 'One more row of pockets.',
  },
  duffel: {
    id: 'duffel',
    name: 'DUFFEL BAG',
    kind: 'bag',
    w: 3,
    h: 2,
    color: '#3f6b4a',
    rows: 2,
    note: 'Two more rows. Smells like a motel.',
  },
  ruck: {
    id: 'ruck',
    name: 'HUMID RUCK',
    kind: 'bag',
    w: 4,
    h: 3,
    color: '#55684a',
    rows: 4,
    note: 'Four more rows. Heavy with regret.',
  },
  tank: {
    id: 'tank',
    name: 'TANK TOP',
    kind: 'outfit',
    w: 1,
    h: 1,
    color: '#d9d3c5',
    shirt: '#d9d3c5',
    pants: '#3d4e69',
    note: 'Peak Sweatport formal.',
  },
  hawaiian: {
    id: 'hawaiian',
    name: 'HAWAIIAN SHIRT',
    kind: 'outfit',
    w: 2,
    h: 2,
    color: '#e0ad3c',
    shirt: '#e0ad3c',
    pants: '#c2b184',
    note: 'Loud enough to scare cops.',
  },
  camo: {
    id: 'camo',
    name: 'SWAMP CAMO',
    kind: 'outfit',
    w: 2,
    h: 2,
    color: '#4e7b3f',
    shirt: '#4e7b3f',
    pants: '#3f4a35',
    note: 'Blends into the bayou. Mostly.',
  },
  poncho: {
    id: 'poncho',
    name: 'PONCHO',
    kind: 'outfit',
    w: 2,
    h: 2,
    color: '#8a5b3a',
    shirt: '#8a5b3a',
    pants: '#5b6e4a',
    note: 'A tarp with ambitions.',
  },
  soda: {
    id: 'soda',
    name: 'WARM SODA',
    kind: 'junk',
    w: 1,
    h: 1,
    color: '#b8332c',
    note: 'Been in the sun since Tuesday.',
  },
  tooth: {
    id: 'tooth',
    name: 'GATOR TOOTH',
    kind: 'junk',
    w: 1,
    h: 1,
    color: '#e6dcc0',
    note: 'Somebody is missing this.',
  },
  cream: {
    id: 'cream',
    name: 'SUN CREAM',
    kind: 'junk',
    w: 1,
    h: 2,
    color: '#f2e3b8',
    note: 'SPF 4. Optimistic.',
  },
  phone: {
    id: 'phone',
    name: 'CRACKED PHONE',
    kind: 'junk',
    w: 1,
    h: 2,
    color: '#2b2724',
    note: 'Still has 3% and one contact.',
  },
};

/**
 * The wheel's eight spokes, in order. Slot 0 is the pistol you start with;
 * picking a gun up drops it in the next empty spoke, the way a wheel in any
 * open world fills itself as you go.
 */
export class Loadout {
  slots: (string | null)[] = ['pistol', null, null, null, null, null, null, null];
  /** The spoke currently in hand. */
  sel = 0;

  get current(): ItemDef {
    return ITEMS[this.slots[this.sel] ?? 'pistol'];
  }

  has(def: string): boolean {
    return this.slots.includes(def);
  }

  equip(i: number): boolean {
    if (!this.slots[i]) return false;
    const changed = this.sel !== i;
    this.sel = i;
    return changed;
  }

  /** A weapon takes a spoke of its own; anything else is just carried along. */
  add(def: string): boolean {
    const d = ITEMS[def];
    if (!d) return false;
    if (d.kind !== 'weapon') return true;
    if (this.has(def)) return true;
    const free = this.slots.indexOf(null);
    if (free < 0) return false;
    this.slots[free] = def;
    return true;
  }
}
