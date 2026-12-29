/** Häufige Wörter in Videotiteln; daraus entstehen die Stichwörter. */

const STOP = new Set<string>(
  ("aber alle allem allen aller alles also andere auch auf aus bei beim bin bis dann darum dass dein deine dem den der des dich die dies diese diesen dieser " +
    "dieses doch dort durch ein eine einem einen einer eines euch euer ganz gegen haben habe hat hatte hier ich ihr ihre immer ist jetzt kann kein keine mehr " +
    "mein meine mich mir mit muss nach neue neuen neuer neues nicht nichts noch nur oder ohne schon sehr sein seine sich sie sind und uns unser unsere vom von vor " +
    "warum was weil wenn wer werden wie wieder wir wird wurde über unter zum zur zwischen heute video videos shorts short official offizielles musikvideo offizieller " +
    "trailer german deutsch folge with your this that from what when have the and for you").split(" "),
);

export const wordsOf = (title: string): string[] => title.toLowerCase().match(/\p{L}{4,}/gu) ?? [];

export const hasWord = (video: { title: string }, word: string) => wordsOf(video.title).includes(word);

/** In wie vielen Titeln jedes Wort vorkommt. */
export function wordCounts(videos: ReadonlyArray<{ title: string }>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const video of videos) {
    for (const word of new Set(wordsOf(video.title))) {
      if (!STOP.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return counts;
}

/** Stichwörter zum gewählten Video, gemerkte zuerst. */
export function keywordsFor(title: string, counts: Map<string, number>, favorites: readonly string[]): [string, number][] {
  const own = [...new Set(wordsOf(title))]
    .filter((w) => !STOP.has(w) && !favorites.includes(w))
    .map((w): [string, number] => [w, counts.get(w) ?? 1])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"));
  return [...favorites.map((w): [string, number] => [w, counts.get(w) ?? 0]), ...own];
}

/** „651-mal mehr als der Kanal groß ist“; leer, wenn das Video nicht über den Kanal hinausging. */
export function reachText(reach: number | null): string {
  if (reach === null || reach < 1) return "";
  const rounded = reach >= 10 ? Math.round(reach) : Math.round(reach * 10) / 10;
  return `${rounded.toLocaleString("de-DE")}-mal mehr als der Kanal groß ist`;
}
