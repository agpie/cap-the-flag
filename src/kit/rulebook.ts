/** Shows RULES.md inside the app, so there is only ever one copy of the rules. */
import text from '../../RULES.md?raw';
import { drawing, icon, type Icon } from '../icons';
import { CARDS } from './card-engine';
import { CHALLENGES } from './challenge-engine';

const make = (tag: string, cls = '') => Object.assign(document.createElement(tag), { className: cls });

/** Plain words, with **bold** ones. */
function words(el: HTMLElement, line: string) {
  line.split(/\*\*(.+?)\*\*/).forEach((part, i) => {
    if (part) el.append(i % 2 ? Object.assign(document.createElement('strong'), { textContent: part }) : part);
  });
  return el;
}

const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
/** The picture and colour of whatever a row is about, if the app has one. */
function pictures() {
  const all = new Map<string, { icon?: string; tone: string }>();
  for (const { deck, file } of CARDS.values()) if (deck !== 'event') all.set(key(file.title), { icon: file.icon, tone: deck });
  for (const c of CHALLENGES.values()) all.set(key(c.title), { icon: c.icon, tone: 'dare' });
  return all;
}

/** A table as a list, because three columns are too narrow to read on a phone. */
function rows(lines: string[], known: ReturnType<typeof pictures>) {
  const [head, , ...body] = lines.map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  // With two columns, short answers go on the right. With more, the longest column is the explanation.
  const size = head.map((_, i) => Math.max(...body.map((r) => r[i].length)));
  const long = head.length === 2 ? (size[1] > 24 ? 1 : -1) : size.indexOf(Math.max(...size.slice(1)), 1);
  const list = make('ul', 'rule-rows');
  for (const r of body) {
    const li = make('li'), main = make('div');
    const pic = known.get(key(r[0]));
    if (pic?.icon) { const b = make('b', pic.tone); b.append(drawing(pic.icon, 30)); li.append(b); }
    main.append(words(make('strong'), r[0]));
    if (long > 0) main.append(words(make('span'), r[long]));
    li.append(main);
    r.forEach((cell, i) => {
      if (!i || i === long || !cell) return;
      const side = words(make('em'), cell);
      if (head.length > 2) side.prepend(Object.assign(make('small'), { textContent: head[i] }));
      li.append(side);
    });
    list.append(li);
  }
  return list;
}

const LOOK: [RegExp, Icon, string][] = [
  [/short/i, 'help', ''], [/scor/i, 'clock', ''], [/settings/i, 'menu', ''], [/setting up/i, 'map', ''], [/runner/i, 'runner', 'runner'], [/chasers/i, 'chaser', 'chaser'],
  [/escape/i, 'exit', 'exit'], [/challenges/i, 'deck', 'dare'], [/curses/i, 'card', 'curse'],
];

export function rulebook(): HTMLElement[] {
  const known = pictures();
  return text.split(/^## /m).slice(1).map((part) => {
    const [title, ...rest] = part.split('\n');
    const [, name, tone] = LOOK.find(([match]) => match.test(title)) ?? [null, 'help' as Icon, ''];
    const box = make('details', `rules ${tone}`), top = make('summary');
    top.append(icon(name, 28), Object.assign(make('span'), { textContent: title.trim() }));
    box.append(top);
    // Blank lines separate the pieces, and a heading is a piece by itself.
    for (const piece of rest.join('\n').replace(/^(### .*)$/gm, '$1\n').split(/\n\s*\n/)) {
      const lines = piece.trim().split('\n');
      if (!lines[0]) continue;
      if (lines[0].startsWith('### ')) box.append(words(make('h3'), lines[0].slice(4)));
      else if (lines[0].startsWith('|')) box.append(rows(lines, known));
      else if (/^(-|\d+\.) /.test(lines[0])) {
        const list = make(lines[0].startsWith('-') ? 'ul' : 'ol');
        list.append(...lines.map((l) => words(make('li'), l.replace(/^(-|\d+\.) /, ''))));
        box.append(list);
      } else box.append(words(make('p'), lines.join(' ')));
    }
    return box;
  });
}
