import {
  BatteryCharging,
  Book,
  Briefcase,
  Camera,
  CreditCard,
  CupSoda,
  FileText,
  Footprints,
  Glasses,
  Headphones,
  IdCard,
  Key,
  Laptop,
  Notebook,
  Package,
  PenTool,
  Pill,
  Plane,
  Plug,
  Shirt,
  Smartphone,
  Umbrella,
  Wallet,
  Watch,
  Wrench,
  type LucideIcon,
} from "lucide-react";

interface Look {
  icon: LucideIcon;
  /** The tile's colour, from the category set. */
  color: string;
}

const PAPERS = "var(--cat-work)";
const TECH = "var(--cat-study)";
const WEAR = "var(--cat-health)";
const DAILY = "var(--cat-errand)";
const DESK = "var(--cat-personal)";

/** Singular words, by the icon they get. */
const LOOKS: [words: string, icon: LucideIcon, color: string][] = [
  ["key", Key, DAILY],
  ["wallet purse cash", Wallet, DAILY],
  ["umbrella", Umbrella, DAILY],
  ["bag backpack briefcase suitcase", Briefcase, DAILY],
  ["bottle flask thermos", CupSoda, DAILY],
  ["phone mobile", Smartphone, TECH],
  ["charger powerbank battery", BatteryCharging, TECH],
  ["cable adapter plug", Plug, TECH],
  ["laptop computer tablet ipad macbook", Laptop, TECH],
  ["headphone earphone earbud airpod", Headphones, TECH],
  ["camera", Camera, TECH],
  ["passport visa ticket", Plane, PAPERS],
  ["card", CreditCard, PAPERS],
  ["id licence license", IdCard, PAPERS],
  [
    "paper document certificate warranty receipt contract bill",
    FileText,
    PAPERS,
  ],
  ["glasses sunglasses spectacles", Glasses, WEAR],
  ["watch", Watch, WEAR],
  ["shoe boot sneaker trainer", Footprints, WEAR],
  ["glove coat jacket scarf hat shirt sweater hoodie", Shirt, WEAR],
  ["medicine pill tablets vitamin", Pill, WEAR],
  ["notebook journal diary", Notebook, DESK],
  ["book novel textbook", Book, DESK],
  ["pen pencil marker", PenTool, DESK],
  ["tool screwdriver hammer drill wrench", Wrench, DESK],
];

const BY_WORD = new Map<string, Look>(
  LOOKS.flatMap(([words, icon, color]) =>
    words.split(" ").map((word) => [word, { icon, color }] as const),
  ),
);
const OTHER: Look = { icon: Package, color: "var(--cat-other)" };

/** A thing's icon and colour, from the words in its name. */
export function thingLook(name: string): Look {
  // The last known word names the thing: "phone charger" is a charger.
  for (const word of name
    .toLowerCase()
    .split(/[^a-z]+/)
    .reverse()) {
    const look = BY_WORD.get(word) ?? BY_WORD.get(word.replace(/s$/, ""));
    if (look) return look;
  }
  return OTHER;
}
