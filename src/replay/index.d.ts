declare module 'virtual:past-games' {
  /** Every replay in public/replays that could be read when the site was built, newest first. */
  const games: (import('./file').Summary & { file: string })[];
  export default games;
}
