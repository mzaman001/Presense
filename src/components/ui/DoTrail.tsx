/**
 * How far up Do's mountain today has come. The drawing is in the page's
 * layout, above the list that knows the number, so it travels as a custom
 * property on .do-page: in the server's HTML too, with no effect to wait for.
 */
export function DoTrail({
  progress,
  allDone,
}: {
  progress: number;
  allDone: boolean;
}) {
  return (
    <style data-all-done={allDone || undefined}>
      {`.do-page{--walk:${progress.toFixed(4)}}`}
    </style>
  );
}
