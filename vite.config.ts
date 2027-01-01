import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Lists the games in public/replays for Match history, from the second line of each file. One that can't be read is left out, never an error. */
function pastGames(folder = 'public/replays'): Plugin {
  const name = 'virtual:past-games', id = `\0${name}`;
  return {
    name: 'past-games',
    resolveId: (x) => (x === name ? id : null),
    load(x) {
      if (x !== id) return null;
      let files: string[] = [];
      try { files = readdirSync(folder).filter((f) => f.endsWith('.txt')); } catch { /* no games yet */ }
      const games = files.flatMap((file) => {
        try { return [{ ...(JSON.parse(readFileSync(`${folder}/${file}`, 'utf8').split('\n')[1]) as { when: number }), file }]; } catch {
          console.warn(`Not a replay, so it's left out: ${file}`);
          return [];
        }
      });
      return `export default ${JSON.stringify(games.sort((a, b) => b.when - a.when))};`;
    },
  };
}

// A relative base lets the same build work on GitHub Pages and locally.
export default defineConfig({
  base: './',
  plugins: [pastGames()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1_200 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 15000 },
});
