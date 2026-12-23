import {
  destinationIdToLabel,
  readPlace,
  type PlaceReading,
  type RoutedItem,
} from "@/lib/capture-router";

/**
 * What a captured item becomes in each space. Every reading starts from the
 * item's own words (`sourceText`), never from the title another space
 * shortened, so changing the space can't lose any of them, and switching
 * away and back gives the same item. What was typed in Review wins.
 */

/** The item in full, as Think and Inbox keep it. */
function wordsOf(item: RoutedItem): string {
  const { words, place } = item.edited ?? {};
  if (words?.trim()) return words;
  if (place) return `${place.name}: ${place.place}`;
  return item.sourceText ?? item.title;
}

/** All of the words as both parts, when they don't say where it is. */
export function placeFor(words: string): PlaceReading {
  return readPlace(words) ?? { name: words, place: words };
}

const NO_DETAILS = {
  deadline: null,
  recurrence: null,
  priority: null,
  estimateMinutes: null,
  category: null,
};

function detailsFor(item: RoutedItem, id: RoutedItem["destinationId"]) {
  const { deadline } = item.edited ?? {};
  // Only a task keeps its details in Inbox: a time mentioned in a thought
  // isn't a due date until the user says it's something to do.
  const applies = id === "do" || (id === "inbox" && item.type === "task");
  const { deadline: due, ...rest } = applies
    ? (item.taskReading ?? item)
    : NO_DETAILS;
  return {
    deadline: deadline === undefined ? due : deadline,
    recurrence: rest.recurrence,
    priority: rest.priority,
    estimateMinutes: rest.estimateMinutes,
    category: rest.category,
  };
}

export function withDestination(
  item: RoutedItem,
  id: RoutedItem["destinationId"],
): RoutedItem {
  const words = wordsOf(item);
  const base: RoutedItem = {
    ...item,
    sourceText: item.sourceText ?? item.title,
    destinationId: id,
    destination: destinationIdToLabel(id),
  };
  if (id === "locations") {
    const { name, place } = item.edited?.place ?? placeFor(words);
    return { ...base, title: place, item_name: name };
  }
  const isEdited = Boolean(item.edited?.words?.trim() || item.edited?.place);
  return {
    ...base,
    ...detailsFor(item, id),
    title:
      id === "do" && !isEdited ? (item.taskReading?.title ?? words) : words,
  };
}

/** A change typed in Review. The last one wins, in every space. */
export function editCaptureItem(
  item: RoutedItem,
  change: Partial<Pick<RoutedItem, "title" | "item_name" | "deadline">>,
): RoutedItem {
  const next = { ...item, ...change };
  const edited = { ...item.edited };
  if (change.deadline !== undefined) edited.deadline = change.deadline;
  if (change.title !== undefined || change.item_name !== undefined) {
    delete edited.words;
    delete edited.place;
    // Typing something and taking it back isn't a change.
    const read = withDestination({ ...item, edited }, item.destinationId);
    if (item.destinationId === "locations") {
      const name = next.item_name ?? "";
      if (next.title !== read.title || name !== read.item_name)
        edited.place = { name, place: next.title };
    } else if (next.title !== read.title) edited.words = next.title;
  }
  return { ...next, edited };
}
