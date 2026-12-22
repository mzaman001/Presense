/**
 * Which words of a captured line were understood as something other than its
 * title ("tomorrow at 2", "p1", "#health"): the words the parser left out of
 * the title. Returned as [start, end) ranges, neighbours joined, so they can
 * be underlined while typing.
 */
export function understoodRanges(
  text: string,
  title: string,
): [number, number][] {
  const words = [...text.matchAll(/\S+/g)].map((match) => ({
    word: match[0].toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
  const kept = title.toLowerCase().split(/\s+/).filter(Boolean);

  // Longest common subsequence: the title's words in order, so a word that
  // appears twice is matched where the title has it.
  const longest = Array.from({ length: words.length + 1 }, () =>
    new Array<number>(kept.length + 1).fill(0),
  );
  for (let i = words.length - 1; i >= 0; i--)
    for (let j = kept.length - 1; j >= 0; j--)
      longest[i][j] =
        words[i].word === kept[j]
          ? longest[i + 1][j + 1] + 1
          : Math.max(longest[i + 1][j], longest[i][j + 1]);

  // A title with words of its own was rewritten, not trimmed: no telling
  // which of the typed words it stands for.
  if (longest[0][0] < kept.length) return [];

  const ranges: [number, number][] = [];
  let joined = false;
  for (let i = 0, j = 0; i < words.length; i++) {
    if (
      j < kept.length &&
      words[i].word === kept[j] &&
      longest[i][j] === longest[i + 1][j + 1] + 1
    ) {
      j++;
      joined = false;
    } else if (joined) {
      ranges[ranges.length - 1][1] = words[i].end;
    } else {
      ranges.push([words[i].start, words[i].end]);
      joined = true;
    }
  }
  return ranges;
}
