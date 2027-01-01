/** Match history: every game kept in the repository, the records from them, and a way to open anyone's replay file. */
import games from 'virtual:past-games';
import { icon, type Icon } from '../icons';
import { readReplay, type Replay, type Summary } from './file';
import { dayOf, longClock } from './film';

const make = (tag: string, cls = '', words = '') => Object.assign(document.createElement(tag), { className: cls, textContent: words });
const button = (words: string, cls: string, act: () => void, art?: Icon) => {
  const b = make('button', cls) as HTMLButtonElement;
  b.type = 'button';
  if (art) b.append(icon(art, 24));
  b.append(make('span', '', words));
  b.addEventListener('click', act);
  return b;
};
const key = (name: string) => name.trim().toLowerCase();

export interface Best { what: string; value: string; who: string }
/** The best of everything. Without accounts, the same name is taken to be the same person. */
export function records(all: readonly Summary[]): Best[] {
  const counts = (of: (p: Summary['players'][number]) => number) => {
    const sums = new Map<string, { name: string; n: number }>();
    for (const g of all) for (const p of g.players) { const s = sums.get(key(p.name)) ?? { name: p.name, n: 0 }; s.n += of(p); sums.set(key(p.name), s); }
    return [...sums.values()].sort((a, b) => b.n - a.n)[0];
  };
  const longest = (game: Summary['game']) => all.filter((g) => g.game === game).flatMap((g) => g.players.filter((p) => p.ms !== undefined)).sort((a, b) => b.ms! - a.ms!)[0];
  const out: Best[] = [];
  const classic = longest('classic'), zombies = longest('zombies');
  if (classic) out.push({ what: 'Best score', value: longClock(classic.ms!), who: classic.name });
  if (zombies) out.push({ what: 'Longest in Zombies', value: longClock(zombies.ms!), who: zombies.name });
  const wins = counts((p) => (p.won ? 1 : 0)), catches = counts((p) => p.catches), far = counts((p) => p.km);
  if (wins?.n) out.push({ what: 'Most wins', value: String(wins.n), who: wins.name });
  if (catches?.n) out.push({ what: 'Most catches', value: String(catches.n), who: catches.name });
  if (far?.n) out.push({ what: 'Furthest travelled', value: `${far.n.toFixed(1)} km`, who: far.name });
  return out;
}

export interface HistoryHost { watch(r: Replay): void; say(words: string): void }

export class History {
  private one: (Summary & { file?: string; replay?: Replay }) | null = null;
  constructor(private box: HTMLElement, private title: HTMLElement, private host: HistoryHost, private all: readonly (Summary & { file: string })[] = games) {
    box.classList.add('past');
  }
  /** Back to the list. Returns false if it's already there. */
  back(): boolean { if (!this.one) return false; this.one = null; this.draw(); return true; }
  open() { this.one = null; this.draw(); }
  /** Goes straight to one game, for links. */
  async openGame(file: string): Promise<boolean> {
    const g = this.all.find((x) => x.file === file || x.file === `${file}.txt`);
    if (g) { this.one = g; this.draw(); }
    return !!g;
  }

  private async load(file: string): Promise<Replay | null> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}${file}`);
      return res.ok ? readReplay(await res.text()) : null;
    } catch { return null; }
  }
  private async watch(g: { file?: string; replay?: Replay }) {
    const r = g.replay ?? (g.file ? await this.load(`replays/${encodeURIComponent(g.file)}`) : null);
    if (r) this.host.watch(r); else this.host.say('That replay couldn’t be opened');
  }

  private draw() {
    this.title.textContent = this.one ? 'Match' : 'Match history';
    this.box.replaceChildren(...(this.one ? this.game(this.one) : this.list()));
  }
  private list(): HTMLElement[] {
    const file = Object.assign(make('input') as HTMLInputElement, { type: 'file', accept: '.txt,text/plain', hidden: true });
    file.addEventListener('change', async () => {
      const got = file.files?.[0];
      file.value = '';
      const r = got ? readReplay(await got.text()) : null;
      if (!got) return;
      if (!r) return this.host.say('That isn’t a replay file, or it’s from a newer version');
      this.one = { ...r, replay: r };
      this.draw();
    });
    const opener = [button('Open a replay file', 'wide open', () => file.click(), 'plus'), file];
    const example = button('Watch an example', 'wide open', () => void this.load('example-replay.txt').then((r) => (r ? this.host.watch(r) : this.host.say('That replay couldn’t be opened'))), 'flag');
    if (!this.all.length) return [make('p', 'empty', 'No games have been kept yet. At the end of a game, choose Keep forever to add it here for everyone.'), example, ...opener];
    const best = make('dl', 'best');
    for (const b of records(this.all)) { const d = make('div'); d.append(make('dt', '', b.what), make('dd', '', b.value), make('span', '', b.who)); best.append(d); }
    const list = make('ol', 'games');
    for (const g of this.all) {
      const li = make('li', g.game), b = button('', '', () => { this.one = g; this.draw(); }), words = make('div'), art = make('b');
      art.append(icon(g.game === 'zombies' ? 'white' : 'flag', 30));
      words.append(make('strong', '', g.result), make('small', '', `${dayOf(g.when)} · ${g.players.length} players · ${longClock(g.ms)}`));
      b.replaceChildren(art, words);
      li.append(b); list.append(li);
    }
    return [make('h3', '', 'Records'), best, make('h3', '', `${this.all.length} ${this.all.length === 1 ? 'game' : 'games'}`), list, ...opener, example];
  }
  private game(g: Summary & { file?: string; replay?: Replay }): HTMLElement[] {
    const table = make('table'), head = make('tr');
    head.append(...['Player', g.game === 'zombies' ? 'Lasted' : 'Score', 'Catches', 'Km'].map((w) => make('th', '', w)));
    table.append(head);
    for (const p of [...g.players].sort((a, b) => Number(!!b.won) - Number(!!a.won) || (b.ms ?? -1) - (a.ms ?? -1))) {
      const tr = make('tr');
      tr.append(...[p.name, p.ms === undefined ? 'Chaser' : longClock(p.ms), p.catches ? String(p.catches) : '–', p.km.toFixed(1)].map((w) => make('td', '', w)));
      table.append(tr);
    }
    const map = { zone1: 'Zone 1', zones12: 'Zones 1 and 2', test: 'Quick test' }[g.map];
    const out = [make('p', 'result', g.result), make('p', '', `${dayOf(g.when)}. ${g.game === 'zombies' ? 'Zombies' : 'Classic'}, ${map}, ${longClock(g.ms)}.`), button('Watch the replay', 'main wide open', () => void this.watch(g), 'flag'), make('h3', '', 'Players'), table];
    if (g.file) out.push(button('Copy link', 'wide open', () => {
      const url = `${location.origin}${location.pathname}?match=${encodeURIComponent(g.file!.replace(/\.txt$/, ''))}`;
      navigator.clipboard.writeText(url).then(() => this.host.say('Link copied'), () => this.host.say(url));
    }, 'share'));
    return out;
  }
}
