import { DEFAULT_DO_CATEGORIES } from "@/lib/constants";
import {
  parseTaskText,
  stripLeadIn,
  type ParsedTaskText,
} from "@/lib/nlp/parse-task-text";
import type { UserSettings } from "@/store/useAppStore";

// ─── Keyword arrays (from spec Section 12.3) ────────────────────────────────

const TASK_KW = [
  "remind",
  "remember to",
  "need to",
  "have to",
  "must",
  "gotta",
  "buy",
  "call",
  "submit",
  "finish",
  "complete",
  "due",
  "deadline",
  "by friday",
  "by tomorrow",
  "by next",
  "before",
  "fix",
  "send",
  "pay",
  "book",
  "schedule",
  "prepare",
  "check",
];

const LOCATION_KW = [
  "is in",
  "is at",
  "is on",
  "are in",
  "are at",
  "are on",
  "put it",
  "put them",
  "left it",
  "left them",
  "found it in",
  "located in",
  "sits in",
];

const THOUGHT_KW = [
  "i think",
  "i wonder",
  "what if",
  "maybe i",
  "maybe we",
  "idea:",
  "goal:",
  "planning to",
  "i feel like",
  "i believe",
  "curious about",
  "been thinking",
  "realised",
  "realized",
];

/**
 * Verbs that start a to-do ("email Sarah", "renew car insurance"). Only
 * checked at the start, after lead-ins like "please" or "don't forget to",
 * so "I think we should call it Presense" isn't one.
 */
const TASK_VERBS = [
  "email",
  "e-mail",
  "text",
  "ring",
  "phone",
  "call",
  "message",
  "msg",
  "reply",
  "respond",
  "ask",
  "tell",
  "invite",
  "remind",
  "follow up",
  "chase",
  "contact",
  "pick up",
  "drop off",
  "collect",
  "renew",
  "cancel",
  "return",
  "order",
  "buy",
  "get",
  "grab",
  "pay",
  "book",
  "schedule",
  "reschedule",
  "arrange",
  "organise",
  "organize",
  "plan",
  "prep",
  "prepare",
  "clean",
  "tidy",
  "wash",
  "hoover",
  "vacuum",
  "do",
  "make",
  "write",
  "draft",
  "edit",
  "review",
  "read",
  "watch",
  "listen to",
  "research",
  "look into",
  "look up",
  "find",
  "fix",
  "repair",
  "replace",
  "install",
  "update",
  "upgrade",
  "set up",
  "sort",
  "file",
  "print",
  "sign",
  "post",
  "mail",
  "send",
  "submit",
  "finish",
  "complete",
  "start",
  "check",
  "confirm",
  "visit",
  "go",
  "take",
  "bring",
  "water",
  "feed",
  "walk",
  "cook",
  "bake",
  "practise",
  "practice",
  "study",
  "learn",
  "apply",
  "register",
  "sign up",
  "upload",
  "download",
  "back up",
  "backup",
  "move",
  "pack",
  "unpack",
  "donate",
  "sell",
  "clear",
  "empty",
  "change",
  "charge",
  "top up",
  "transfer",
  "meet",
  "see",
  "try",
  "test",
  "put",
  "hang",
  "turn",
  "switch",
  "add",
  "look at",
  "open",
  "lock",
  "unlock",
  "remove",
  "delete",
  "share",
  "plant",
  "run",
  "wrap",
  "iron",
  "mow",
  "declutter",
  "defrost",
];

const escapeRegExp = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole words only: "must" shouldn't match "mustard", nor "book" "notebook". */
const words = (list: string[]) =>
  new RegExp(`\\b(?:${list.map(escapeRegExp).join("|")})(?![\\w'’-])`, "i");
const TASK_RE = words(TASK_KW);
export const TASK_VERB_RE = new RegExp(`^${words(TASK_VERBS).source}`, "i");
const THOUGHT_RE = words(THOUGHT_KW);
const LOCATION_RE = words(LOCATION_KW);
// "is under the flowerpot". These words often aren't about a place ("under
// review", "behind schedule"), so one has to follow: "the …", "my …",
// "Mum's …".
const IS_BESIDE =
  /^(.+?)\s+(?:is|are)\s+((?:under|inside|behind|beside)\s+(?:(?:my|the|our|his|her|their|a|an|your)|[\w-]+['’]s)\s+.+)$/i;
// "under the weather", "behind the schedule": sayings and abstractions.
const NOT_A_PLACE =
  /\b(?:a\s+(?:lot|bit|great\s+deal)\s+of|weather|impression|influence|pressure|stress|microscope|spotlight|radar|circumstances?|control|law|rules?|terms|budget|schedule|plan|curve|times|deadline|management|review|investigation|discussion|construction|consideration|delay|decision|idea)\b/i;
const ASKS_OR_WONDERS =
  /^(?:why|how|where|when|what|who|which|if|whether|maybe|perhaps)\b/i;
// "this is in progress": a pronoun isn't a thing you put somewhere.
const NOT_AN_ITEM =
  /^(?:this|that|it|everything|nothing|something|there|here|he|she|they|we|i|you|which|what|who)$/i;
// "Do I need a visa?" asks rather than instructs.
const QUESTION =
  /^(?:do|does|did|can|could|should|would|will|is|are|am|was|were|have|has|shall|may|might)\s+(?:i|we|you|they|he|she|it|there)\b/i;

// A full stop starts a new item, except after "Dr." and friends.
// Case-sensitive on purpose: only a capital after the full stop starts a
// new item ("meet at 5 p.m. tomorrow" is one).
const SENTENCE_BREAK =
  /(?<!\b(?:[Dd]r|[Mm]rs?|[Mm][sx]|[Ss]t|[Pp]rof|[Ss]r|[Jj]r|vs|etc|approx|[Nn]o|e\.g|i\.e|[ap]\.m))\.\s+(?=[A-Z])/;
const ALSO = /(,?\s+(?:and\s+)?also\s+)/i;
// "I also need to…", "we should also…": the words before "also" aren't an
// item of their own.
export const INCOMPLETE_END =
  /\b(?:i|we|you|they|he|she|it|should|could|would|will|can|must|might|may|to|and|or|but)$/i;

/** One capture can hold several items: "Buy milk. Call mom", "…also…". */
function splitCapture(text: string): string[] {
  return text.split(SENTENCE_BREAK).flatMap((sentence) => {
    const [first, ...rest] = sentence.split(ALSO);
    const items = [first];
    for (let i = 0; i < rest.length; i += 2) {
      const sep = rest[i];
      const next = rest[i + 1] ?? "";
      const prev = items[items.length - 1];
      const startsItem =
        TASK_VERB_RE.test(stripLeadIn(next)) ||
        stripLeadIn(next) !== next.trim();
      if (startsItem && !INCOMPLETE_END.test(prev.trim())) items.push(next);
      else items[items.length - 1] = prev + sep + next;
    }
    return items.map((t) => t.trim()).filter(Boolean);
  });
}
// A thought label up front wins even when a task verb follows it.
export const THOUGHT_LEAD =
  /^(?:(?:idea|thought|shower thought|random idea)\s*[:\-–]|(?:shower thought|what if|i wonder)\b)/i;

// "I left my keys in the kitchen drawer", "stashed the cash under the bed".
// Imperative "put ..." needs the "I" ("put up shelves in the lounge").
export const PUT_AWAY =
  /^(?:i\s+(?:just\s+)?(?:left|put|placed|stored|kept|hid|stashed)|i(?:['’]ve|\s+have)\s+(?:left|put|placed|stored|kept|hidden|stashed)|(?:left|placed|stored|hid|stashed))\s+(?:(?:my|the|our|his|her|their|a|an|your)\s+)?(.+?)\s+(in|on|at|under|behind|inside|beside|next\s+to|by)\s+(.+)$/i;
const ARTICLE = /^(my|the|our|his|her|their|a|an|your)\s+/i;

// ─── Reflections ────────────────────────────────────────────────────────────
// "Why do I focus better at night?", "I met a kind stranger today": a time
// is mentioned, but there is nothing to do. Deliberately narrow: whatever
// these don't clearly match is sorted as before.

// "Why not call Mum?" and "why don't we meet?" suggest doing something.
const WHY_I =
  /^(?:why|how\s+come)\s+(?!not\b|don['’]?t\s+(?:i|we|you)\b)(?:[\w'’]+\s+)?(?:i|i['’]m|we|my|our)\b/i;

const WHEN_FIRST =
  "(?:(?:today|tonight|yesterday|last\\s+night|this\\s+(?:morning|afternoon|evening))\\s*,?\\s+)?";
const WHO =
  "(?:i|we|he|she|they)\\s+(?:(?:just|really|finally|also|actually)\\s+)?";
// Verbs that can only tell what happened, whatever day is named. Not
// "booked", "agreed" or "planned": those often carry a date to come.
const HAPPENED = new RegExp(
  `^${WHEN_FIRST}${WHO}(?:met|saw|went|felt|ate|slept|woke|walked|ran|swam|cycled|hiked|danced|played|cooked|talked|spoke|chatted|laughed|cried|smiled|enjoyed|loved|liked|hated|learned|learnt|noticed|watched|visited|finished|heard|dreamed|dreamt|helped|thanked)\\b`,
  "i",
);
// These also start plans ("I had a call at 5"), so only with a day that is
// already here and no clock time.
const HAPPENED_TODAY = new RegExp(
  `^${WHEN_FIRST}${WHO}(?:had|was|were|found|made|bought|called|gave|took)\\b`,
  "i",
);
const TODAY_OR_BEFORE =
  /\b(?:today|yesterday|earlier|last\s+night|this\s+(?:morning|afternoon))\b/i;
const CLOCK_TIME =
  /\bat\s+\d|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\d:\d{2}|\b(?:noon|midday|midnight)\b/i;
// Something still to do, or a day to come, anywhere in the text.
const STILL_TO_DO =
  /\b(?:remind|remember\s+to|forg[eo]t\s+to|needs?|have\s+to|has\s+to|had\s+to|got\s+to|gotta|must|should|(?:going|supposed|meant|about)\s+to|due|deadline|to-?do|tomorrow|tmrw|next)\b/i;
// "I met Sam today, send him the photos": a task joined on.
const THEN_A_TASK = new RegExp(
  `(?:[,;:\\-–]|\\b(?:and|so|then))\\s+(?:then\\s+)?${words(TASK_VERBS).source}`,
  "i",
);

function isReflection(text: string): boolean {
  if (WHY_I.test(text)) return true;
  if (STILL_TO_DO.test(text) || THEN_A_TASK.test(text)) return false;
  return (
    HAPPENED.test(text) ||
    (HAPPENED_TODAY.test(text) &&
      TODAY_OR_BEFORE.test(text) &&
      !CLOCK_TIME.test(text))
  );
}

const capitalise = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ─── Types ──────────────────────────────────────────────────────────────────

export type RoutedItemType = "task" | "location" | "thought" | "unknown";

/** What the item would be as a task: its shortened title and the details. */
export interface TaskReading {
  title: string;
  deadline: string | null;
  recurrence: string | null;
  priority: 1 | 2 | 3 | 4 | null;
  estimateMinutes: number | null;
  category: string | null;
}

export interface RoutedItem {
  type: RoutedItemType;
  title: string;
  destination: string;
  destinationId: "do" | "inbox" | "locations" | "think";
  confidence: number;
  reason: string;
  person?: string;
  deadline?: string | null;
  url?: string;
  item_name?: string;
  recurrence?: string | null;
  /** 1 = urgent … 4 = low, from an explicit "p1" / "!!" marker. */
  priority?: 1 | 2 | 3 | 4 | null;
  estimateMinutes?: number | null;
  /** One of the user's categories, from a "#tag". */
  category?: string | null;
  /**
   * This item's own words as they were captured. `title` can be shorter (a
   * date or a thing's name taken out), so changing the space starts here:
   * see capture-destination.ts.
   */
  sourceText?: string;
  taskReading?: TaskReading;
  /** What was changed by hand in Review. */
  edited?: CaptureEdits;
}

export interface CaptureEdits {
  /** The title, in Do, Think or Inbox. */
  words?: string;
  /** The thing and its place, in Remember. */
  place?: PlaceReading;
  deadline?: string | null;
}

/** What is kept, and where. */
export interface PlaceReading {
  name: string;
  place: string;
}

export function destinationToId(
  destination: string,
): RoutedItem["destinationId"] {
  if (destination === "Do") return "do";
  if (destination === "Inbox" || destination === "Choose space...")
    return "inbox";
  if (destination.includes("Locations")) return "locations";
  if (destination === "Think") return "think";
  return "inbox";
}

export function destinationIdToLabel(
  destinationId: RoutedItem["destinationId"],
): string {
  const labels: Record<RoutedItem["destinationId"], string> = {
    do: "Do",
    inbox: "Inbox",
    locations: "Locations",
    think: "Think",
  };
  return labels[destinationId];
}

function routedItem(
  item: Omit<RoutedItem, "destinationId" | "confidence" | "reason"> &
    Partial<Pick<RoutedItem, "destinationId" | "confidence" | "reason">>,
): RoutedItem {
  return {
    ...item,
    destinationId: item.destinationId ?? destinationToId(item.destination),
    confidence: item.confidence ?? 0.72,
    reason: item.reason ?? `${item.type}_rule`,
  };
}

function toTaskReading(parsed: ParsedTaskText): TaskReading {
  return {
    title: parsed.title,
    deadline: parsed.deadline ? parsed.deadline.toISOString() : null,
    recurrence: parsed.recurrence,
    priority: parsed.priority,
    estimateMinutes: parsed.estimateMinutes,
    category: parsed.category,
  };
}

/** "I left my keys in the drawer". */
function readPutAway(text: string): PlaceReading | null {
  const match = text.match(PUT_AWAY);
  if (!match) return null;
  const [, rawItem, prep, rawPlace] = match;
  const inOnAt = /^(?:in|on|at)$/i.test(prep);
  return {
    name: /^(?:it|them)$/i.test(rawItem) ? "Item" : capitalise(rawItem),
    place: inOnAt ? rawPlace.replace(ARTICLE, "") : `${prep} ${rawPlace}`,
  };
}

/** "The spare key is under the flowerpot". */
function readBeside(text: string): PlaceReading | null {
  const match = text.match(IS_BESIDE);
  if (!match) return null;
  const [, rawThing, place] = match;
  const thing = rawThing.replace(ARTICLE, "");
  // "Check the cat is inside the house" is something to do; "iron is under
  // the sink" isn't, though "iron" can be a verb.
  const instructs =
    /\s/.test(rawThing) && TASK_VERB_RE.test(stripLeadIn(rawThing));
  if (
    instructs ||
    // "in the box that is under the stairs": the first place wins.
    LOCATION_RE.test(rawThing) ||
    NOT_AN_ITEM.test(thing) ||
    ASKS_OR_WONDERS.test(rawThing) ||
    THOUGHT_RE.test(rawThing) ||
    NOT_A_PLACE.test(place)
  )
    return null;
  return { name: capitalise(thing), place };
}

/** "My keys are in the drawer". */
function readKeptIn(text: string): PlaceReading | null {
  const beside = readBeside(text);
  if (beside) return beside;
  const match = text.match(LOCATION_RE);
  if (!match) return null;
  const at = match.index ?? 0;
  const thing = text.slice(0, at).trim().replace(ARTICLE, "");
  if (NOT_AN_ITEM.test(thing)) return null;
  // "Put it on the shelf" doesn't say what "it" is.
  if (!thing) return { name: "Item", place: text };
  // Everything after the first match: a place can say where it is itself
  // ("in the box that is in the hall").
  const place = text
    .slice(at + match[0].length)
    .trim()
    .replace(ARTICLE, "");
  return { name: capitalise(thing), place: place || text };
}

/** The thing and its place, when the words say both. */
export function readPlace(text: string): PlaceReading | null {
  return readPutAway(text.trim()) ?? readKeptIn(text.trim());
}

// ─── Main router ────────────────────────────────────────────────────────────

export async function routeCapture(
  text: string,
  userSettings: Partial<UserSettings> = {},
): Promise<RoutedItem[]> {
  const lower = text.toLowerCase().trim();
  const results: RoutedItem[] = [];

  const segments = splitCapture(text);

  if (segments.length > 1) {
    // Recursively route each segment
    const routedSegments = await Promise.all(
      segments.map((segment) => routeCapture(segment, userSettings)),
    );
    return routedSegments.flat();
  }

  const sourceText = text.trim();
  // Task details, read once: a date means "the dentist is at 3pm" is an
  // appointment, not where something is kept.
  const parsing = parseTaskText(text, {
    categories: userSettings?.do_categories ?? DEFAULT_DO_CATEGORIES,
  });

  // 1. Location
  const putAway = readPutAway(sourceText);
  if (putAway) {
    // Sorting this needs no dates, so it still works when the date parser
    // can't load (offline).
    const parsed = await parsing.catch(() => null);
    results.push(
      routedItem({
        type: "location",
        title: putAway.place,
        destination: "Remember → Locations",
        destinationId: "locations",
        item_name: putAway.name,
        confidence: 0.86,
        reason: "location_put_away",
        sourceText,
        taskReading: parsed ? toTaskReading(parsed) : undefined,
      }),
    );
    return results;
  }

  const parsed = await parsing;
  const taskReading = toTaskReading(parsed);

  const kept =
    parsed.deadline || parsed.recurrence ? null : readKeptIn(sourceText);
  if (kept) {
    results.push(
      routedItem({
        type: "location",
        title: kept.place,
        destination: "Remember → Locations",
        destinationId: "locations",
        item_name: kept.name,
        confidence: 0.86,
        reason: "location_keyword",
        sourceText,
        taskReading,
      }),
    );
    return results;
  }

  // 2. A thought label up front ("idea: call it Presense").
  if (THOUGHT_LEAD.test(lower)) {
    results.push(
      routedItem({
        type: "thought",
        title: sourceText,
        destination: "Think",
        destinationId: "think",
        sourceText,
        taskReading,
        confidence: 0.84,
        reason: "thought_label",
      }),
    );
    return results;
  }

  // A reflection that mentions a time. A priority or #tag is typed on
  // purpose, so that still makes it a task.
  if (
    parsed.priority === null &&
    parsed.category === null &&
    isReflection(sourceText)
  ) {
    results.push(
      routedItem({
        type: "thought",
        title: sourceText,
        destination: "Think",
        destinationId: "think",
        sourceText,
        taskReading,
        confidence: 0.78,
        reason: "thought_reflection",
      }),
    );
    return results;
  }

  // 3. Task: repeats, dates, priority, estimate, category and a cleaned
  // title from the shared parser (also used by the task panel, so both read
  // text the same way).
  const startsWithVerb = TASK_VERB_RE.test(stripLeadIn(parsed.title));
  const hasDetail =
    parsed.deadline ||
    parsed.recurrence ||
    parsed.priority !== null ||
    parsed.category !== null ||
    parsed.estimateMinutes !== null;

  // A question ("Can I pay by card?") is only a task when it carries a
  // date, repeat or other detail.
  const soundsLikeTask =
    !QUESTION.test(lower) && (TASK_RE.test(lower) || startsWithVerb);
  if (soundsLikeTask || hasDetail) {
    results.push(
      routedItem({
        ...taskReading,
        type: "task",
        destination: "Do",
        destinationId: "do",
        sourceText,
        taskReading,
        confidence: parsed.deadline || parsed.recurrence ? 0.9 : 0.82,
        reason: parsed.deadline
          ? "task_keyword_with_date"
          : parsed.recurrence
            ? "task_recurrence_rule"
            : startsWithVerb
              ? "task_verb"
              : "task_keyword",
      }),
    );
    return results;
  }

  // 4. Thought → Think
  if (THOUGHT_RE.test(lower)) {
    results.push(
      routedItem({
        type: "thought",
        title: sourceText,
        destination: "Think",
        destinationId: "think",
        sourceText,
        taskReading,
        confidence: 0.78,
        reason: "thought_keyword",
      }),
    );
    return results;
  }

  // 5. Unknown — routes to Inbox
  results.push(
    routedItem({
      type: "unknown",
      title: sourceText,
      sourceText,
      taskReading,
      destination: "Inbox",
      destinationId: "inbox",
      confidence: 0.45,
      reason: "fallback_inbox",
    }),
  );
  return results;
}
