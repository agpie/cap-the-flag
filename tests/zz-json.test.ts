import { writeFileSync } from 'node:fs'; import { it } from 'vitest'; import { exampleGame } from './example-game';
it('x', () => { const r = exampleGame().replay; writeFileSync('/tmp/example.json', JSON.stringify(r)); });
