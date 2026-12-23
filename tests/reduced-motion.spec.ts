import { test, expect, type Page } from "@playwright/test";

// Reduce motion used to give every element a 0.01ms transition. That is
// short, but for that one frame styles still read as their old values, and
// growing text boxes (react-textarea-autosize) size themselves by restyling
// one hidden box and measuring it at once. They measured the previous box's
// font: a thread's title showed 29px of its 54px.

/** Restyles a box like that and measures it in the same breath. */
const measure = (page: Page) =>
  page.evaluate(async () => {
    const box = document.createElement("textarea");
    box.style.cssText =
      "position:absolute;visibility:hidden;height:0;padding:0;border:0;font-size:16px;line-height:16px";
    box.value = "x";
    document.body.append(box);
    const before = box.scrollHeight;
    box.style.fontSize = "48px";
    box.style.lineHeight = "48px";
    const atOnce = box.scrollHeight;
    await new Promise((done) => setTimeout(done, 100));
    const settled = box.scrollHeight;
    box.remove();
    return { before, atOnce, settled };
  });

test.describe("reduced motion", () => {
  test("a box restyled and measured at once has its new size (app setting)", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.evaluate(() =>
      document.documentElement.classList.add("reduce-motion"),
    );
    const { before, atOnce, settled } = await measure(page);
    expect(settled).toBeGreaterThan(before);
    expect(atOnce).toBe(settled);
  });

  test("a box restyled and measured at once has its new size (system setting)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    const { before, atOnce, settled } = await measure(page);
    expect(settled).toBeGreaterThan(before);
    expect(atOnce).toBe(settled);
  });

  test("a change with its own transition still lands at once", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    const opacity = await page.evaluate(() => {
      const box = document.createElement("div");
      box.style.cssText = "opacity:1;transition:opacity 2s";
      document.body.append(box);
      void box.offsetWidth;
      box.style.opacity = "0";
      const seen = getComputedStyle(box).opacity;
      box.remove();
      return seen;
    });
    expect(opacity).toBe("0");
  });
});
