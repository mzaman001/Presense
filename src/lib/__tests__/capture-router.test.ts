import { describe, it, expect } from "vitest";
import { routeCapture } from "@/lib/capture-router";

describe("routeCapture", () => {
  const defaults = {};

  describe("task routing", () => {
    it("returns stable destination ids alongside display labels", async () => {
      const result = await routeCapture(
        "Remind me to submit report tomorrow",
        defaults,
      );
      expect(result[0].destinationId).toBe("do");
      expect(result[0].destination).toBe("Do");
      expect(result[0].confidence).toBeGreaterThan(0);
      expect(result[0].reason).toContain("task");
    });

    it("routes task keywords to Do", async () => {
      const result = await routeCapture("buy milk", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].destination).toBe("Do");
    });

    it("routes 'remind me to' to Do", async () => {
      const result = await routeCapture("remind me to call mom", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].title).toMatch(/Call mom/i);
    });

    it("strips date text from title", async () => {
      const result = await routeCapture("buy milk tomorrow at 9pm", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].title).not.toContain("tomorrow at 9pm");
      expect(result[0].deadline).toBeTruthy();
    });

    it("detects recurrence 'every day'", async () => {
      const result = await routeCapture("every day brush teeth", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=DAILY");
      expect(result[0].title).not.toContain("every day");
    });

    it("detects recurrence 'every Monday and Wednesday'", async () => {
      const result = await routeCapture(
        "every Monday and Wednesday see Max",
        defaults,
      );
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=WEEKLY;BYDAY=MO,WE");
    });

    // "mon" inside "month" used to match the every-<weekday> pattern, so
    // "every month" saved as weekly on Mondays.
    it("reads 'every month' as monthly, not every Monday", async () => {
      const result = await routeCapture(
        "Pay rent every month on the 1st",
        defaults,
      );
      // Monthly on the 1st: the day of the month is kept too.
      expect(result[0].recurrence).toBe("FREQ=MONTHLY;BYMONTHDAY=1");
      expect(result[0].title).toBe("Pay rent");
    });

    it("still reads 'every mon' and 'every monday' as weekly on Monday", async () => {
      for (const text of ["Gym every mon", "Standup every monday"]) {
        const result = await routeCapture(text, defaults);
        expect(result[0].recurrence).toBe("FREQ=WEEKLY;BYDAY=MO");
      }
    });

    it("detects recurrence 'daily'", async () => {
      const result = await routeCapture("daily meditation", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=DAILY");
    });

    it("detects recurrence 'weekly'", async () => {
      const result = await routeCapture("weekly report", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=WEEKLY");
    });

    it("detects recurrence 'every other day'", async () => {
      const result = await routeCapture("every other day exercise", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=DAILY;INTERVAL=2");
    });

    it("detects recurrence 'every weekday'", async () => {
      const result = await routeCapture("every weekday standup", defaults);
      expect(result[0].type).toBe("task");
      expect(result[0].recurrence).toBe("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    });

    it("capitalizes first letter of cleaned title", async () => {
      const result = await routeCapture("buy milk", defaults);
      expect(result[0].title).toBe("Buy milk");
    });
  });

  describe("everyday task wording", () => {
    it.each([
      "email Sarah about the invoice",
      "text mum",
      "ring the plumber",
      "pick up dry cleaning",
      "renew car insurance",
      "cancel netflix",
      "return the amazon parcel",
      "order more printer ink",
      "reply to John",
      "clean the bathroom",
      "do laundry",
      "write blog post",
      "look into ISA options",
      "Read 'Atomic Habits'",
      "follow up with recruiter",
      "don't forget to water plants",
      "please sort out the car tax",
    ])("sends %s to Do", async (text) => {
      const [item] = await routeCapture(text, defaults);
      expect(item.type).toBe("task");
      expect(item.destinationId).toBe("do");
    });

    it("matches keywords as whole words only", async () => {
      for (const text of [
        "mustard seeds",
        "old notebook",
        "recall that film",
      ]) {
        const [item] = await routeCapture(text, defaults);
        expect(item.type, text).toBe("unknown");
      }
    });

    it("sets the category from a #tag of the user's own categories", async () => {
      const [item] = await routeCapture("vitamins #health", {
        ...defaults,
        do_categories: ["work", "health"],
      });
      expect(item).toMatchObject({
        type: "task",
        title: "Vitamins",
        category: "health",
      });
    });

    it("uses the default categories when the user has none saved", async () => {
      const [item] = await routeCapture("renew insurance #errand", defaults);
      expect(item.category).toBe("errand");
    });

    it("leaves an untagged task uncategorised", async () => {
      const [item] = await routeCapture("buy milk", defaults);
      expect(item.category ?? null).toBeNull();
    });

    it("carries priority and estimate through", async () => {
      const [item] = await routeCapture("p2 30 min run tomorrow", defaults);
      expect(item).toMatchObject({
        type: "task",
        title: "Run",
        priority: 2,
        estimateMinutes: 30,
      });
      expect(item.deadline).toBeTruthy();
    });

    it("reads an idea as a thought even with a task verb in it", async () => {
      const [item] = await routeCapture(
        "idea: call the app Presense",
        defaults,
      );
      expect(item.type).toBe("thought");
    });

    it("reads a shower thought as a thought", async () => {
      const [item] = await routeCapture(
        "shower thought - podcasts about maps",
        defaults,
      );
      expect(item.type).toBe("thought");
    });
  });

  describe("regressions from the adversarial review", () => {
    it("doesn't split after an abbreviation like Dr.", async () => {
      const items = await routeCapture("Call Dr. Smith tomorrow", defaults);
      expect(items.map((i) => i.title)).toEqual(["Call Dr. Smith"]);
    });

    it("splits on 'also' only before a new item", async () => {
      const split = async (t: string) =>
        (await routeCapture(t, defaults)).map((i) => i.title);
      expect(await split("I also need to call the bank")).toEqual([
        "Call the bank",
      ]);
      expect(await split("we should also paint the fence")).toHaveLength(1);
      expect(await split("buy milk and also call the bank")).toEqual([
        "Buy milk",
        "Call the bank",
      ]);
      expect(await split("Buy milk. Also call mom")).toEqual([
        "Buy milk",
        "Call mom",
      ]);
    });

    it("treats an appointment with a time as a task, not a location", async () => {
      const [item] = await routeCapture(
        "the dentist is at 3pm tomorrow",
        defaults,
      );
      expect(item.type).toBe("task");
    });

    it("doesn't file pronouns or 'kept thinking' as locations", async () => {
      for (const text of ["this is in progress", "I kept thinking about it"]) {
        const [item] = await routeCapture(text, defaults);
        expect(item.type, text).not.toBe("location");
      }
    });

    it("doesn't read a question as an instruction", async () => {
      for (const text of ["Do I need a visa?", "Can I pay by card?"]) {
        const [item] = await routeCapture(text, defaults);
        expect(item.type, text).not.toBe("task");
      }
    });

    it("keeps a lowercase word after a full stop in the same item", async () => {
      const items = await routeCapture("meet Sam at 5 p.m. tomorrow", defaults);
      expect(items).toHaveLength(1);
    });

    it("matches whole words only, hyphens included", async () => {
      const [item] = await routeCapture("Post-it notes", defaults);
      expect(item.type).toBe("unknown");
    });

    it("counts an estimate as a task detail", async () => {
      const [item] = await routeCapture("90 min deep work", defaults);
      expect(item).toMatchObject({ type: "task", estimateMinutes: 90 });
    });
  });

  // Any time in the text used to make a task of it: "Why do I focus better
  // at night?" was filed as "Why do I focus better?", due tonight.
  describe("a time mentioned in passing", () => {
    it.each([
      "Why do I focus better at night?",
      "why do I always check my phone at night",
      "Why am I so tired every Monday?",
      "How come I sleep badly on Sundays?",
      "I met a kind stranger today",
      "Today I met a kind stranger",
      "This morning, I saw a heron by the river",
      "I just finished a wonderful book tonight",
      "We walked for 30 minutes today",
      "I saw Sam on Friday",
      "I had a lovely lunch with Priya today",
      "I was really happy this morning",
      "I called Mum today",
    ])("keeps a reflection whole, in Think: %s", async (text) => {
      const items = await routeCapture(text, defaults);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        type: "thought",
        title: text,
        destinationId: "think",
      });
      expect(items[0].deadline ?? null).toBeNull();
      expect(items[0].recurrence ?? null).toBeNull();
    });

    it.each([
      // The other half of each pair: near the same words, but to be done.
      ["Call Mum tonight", "Call Mum"],
      ["Dentist tomorrow at 10", "Dentist"],
      ["Submit the report Friday", "Submit the report"],
      ["Focus session tonight", "Focus session"],
      ["Why not call Mum tonight?", "Why not call Mum?"],
      ["Why don't we meet tomorrow?", "Why don't we meet?"],
      ["Meet a friend today", "Meet a friend"],
      ["I meet Sam tomorrow", "I meet Sam"],
      ["I need to see Sam on Friday", "See Sam"],
      ["I met Sam today, send him the photos", null],
      ["I met Sam today and need to call him back", null],
      ["I saw the rent is due Friday", null],
      ["I booked the dentist for tomorrow at 10", null],
      ["I had to call Mum today", null],
      ["I was going to call Mum tonight", null],
      ["I was supposed to pay rent today", null],
      ["I had a call today at 5pm", null],
      ["I forgot to call Mum today", null],
      ["I finished the draft, final version tomorrow", null],
      ["Why do I feel tired today #health", null],
    ] as const)("still makes a dated task of: %s", async (text, title) => {
      const [item] = await routeCapture(text, defaults);
      expect(item.type).toBe("task");
      expect(item.deadline).toBeTruthy();
      if (title) expect(item.title).toBe(title);
    });

    it("still sorts each sentence on its own", async () => {
      const items = await routeCapture(
        "I met a kind stranger today. Call Mum tonight",
        defaults,
      );
      expect(items.map((i) => [i.destinationId, i.title])).toEqual([
        ["think", "I met a kind stranger today"],
        ["do", "Call Mum"],
      ]);
    });
  });

  describe("location wording", () => {
    it("reads 'I left my keys in the kitchen drawer'", async () => {
      const [item] = await routeCapture(
        "I left my keys in the kitchen drawer",
        defaults,
      );
      expect(item).toMatchObject({
        type: "location",
        item_name: "Keys",
        title: "kitchen drawer",
      });
    });

    it("keeps prepositions other than in/on/at", async () => {
      const [item] = await routeCapture(
        "I put the spare key under the doormat",
        defaults,
      );
      expect(item).toMatchObject({
        type: "location",
        item_name: "Spare key",
        title: "under the doormat",
      });
    });

    it("does not treat an instruction to put something up as a location", async () => {
      const [item] = await routeCapture(
        "put up shelves in the lounge",
        defaults,
      );
      expect(item.type).toBe("task");
    });
  });

  describe("places under, inside, behind and beside", () => {
    it("splits at the first place when there are two", async () => {
      const [item] = await routeCapture(
        "My key is in the box that is under the stairs",
        defaults,
      );
      expect(item).toMatchObject({
        item_name: "Key",
        title: "box that is under the stairs",
      });
    });

    it.each([
      [
        "The spare key is under the flowerpot",
        "Spare key",
        "under the flowerpot",
      ],
      [
        "My passport is inside the blue folder",
        "Passport",
        "inside the blue folder",
      ],
      ["The ladder is behind the shed", "Ladder", "behind the shed"],
      ["The bins are beside our garage", "Bins", "beside our garage"],
      ["the book is under Mum's bed", "Book", "under Mum's bed"],
      ["Iron is under the sink", "Iron", "under the sink"],
      [
        "The key is under the box that is in the hall",
        "Key",
        "under the box that is in the hall",
      ],
    ])("remembers %s", async (text, name, place) => {
      const [item] = await routeCapture(text, defaults);
      expect(item).toMatchObject({
        type: "location",
        item_name: name,
        title: place,
      });
    });

    it.each([
      "the project is under review",
      "The project is under the new budget",
      "The house is under construction",
      "Mum is under the weather",
      "The team is under a lot of pressure",
      "The report is behind schedule",
      "The worst is behind us",
      "The kids are inside",
      "She is behind the shed",
      "I think the answer is inside the question",
      "What is behind the delay?",
      "Check the cat is inside the house",
      "The meeting is behind the school tomorrow at 10",
    ])("doesn't take it for a place: %s", async (text) => {
      const [item] = await routeCapture(text, defaults);
      expect(item.type).not.toBe("location");
    });
  });

  describe("location routing", () => {
    it("routes 'is in' to Locations", async () => {
      const result = await routeCapture("keys are in the drawer", defaults);
      expect(result[0].type).toBe("location");
      expect(result[0].destination).toBe("Remember → Locations");
      expect(result[0].item_name).toBe("Keys");
    });

    it("strips possessive pronouns from item name", async () => {
      const result = await routeCapture("My purse is in the jacket", defaults);
      expect(result[0].item_name).toBe("Purse");
    });

    it("keeps the original case and splits at the keyword whatever its case", async () => {
      const result = await routeCapture(
        "Passport IS IN the Blue Folder",
        defaults,
      );
      expect(result[0].item_name).toBe("Passport");
      expect(result[0].title).toBe("Blue Folder");
    });

    it("handles 'put it'", async () => {
      const result = await routeCapture("put it on the shelf", defaults);
      expect(result[0].type).toBe("location");
    });

    it("handles 'left it'", async () => {
      const result = await routeCapture("left it in the car", defaults);
      expect(result[0].type).toBe("location");
    });
  });

  describe("thought routing", () => {
    it("routes 'i think' to Think", async () => {
      const result = await routeCapture("i think this could work", defaults);
      expect(result[0].type).toBe("thought");
      expect(result[0].destination).toBe("Think");
    });

    it("routes 'what if' to Think", async () => {
      const result = await routeCapture(
        "what if we tried a different approach",
        defaults,
      );
      expect(result[0].type).toBe("thought");
    });

    it("routes 'idea:' to Think", async () => {
      const result = await routeCapture(
        "idea: build a habit tracker",
        defaults,
      );
      expect(result[0].type).toBe("thought");
    });
  });

  describe("unknown/inbox routing", () => {
    it("routes unmatched text to Inbox", async () => {
      const result = await routeCapture(
        "random thought with no keywords",
        defaults,
      );
      expect(result[0].type).toBe("unknown");
      expect(result[0].destination).toBe("Inbox");
    });
  });

  describe("multi-segment capture", () => {
    it("splits on 'also' and routes each segment", async () => {
      const result = await routeCapture("buy milk also call mom", defaults);
      expect(result.length).toBe(2);
      expect(result[0].type).toBe("task");
      expect(result[1].type).toBe("task");
    });

    it("splits on '. ' followed by capital letter", async () => {
      const result = await routeCapture("Buy milk. Call mom", defaults);
      expect(result.length).toBe(2);
    });
  });
});
