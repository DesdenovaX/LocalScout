const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-30: rating control exposes accessibility adjustment actions", () => {
  const source = read("src/components/ui/RatingStars.tsx");
  // The editable control must offer the standard adjustable actions and
  // handle them with the same step size as the gesture (0.5), bounded 0..5.
  assert.match(
    source,
    /accessibilityActions=/,
    "RatingStars must declare accessibilityActions"
  );
  assert.match(
    source,
    /onAccessibilityAction=/,
    "RatingStars must handle accessibility actions"
  );
  assert.match(
    source,
    /"increment"[\s\S]*?"decrement"/,
    "actions must include increment and decrement"
  );
  // Step size must match the gesture's half-star granularity.
  assert.match(
    source,
    /Math\.min\(5, ratingValue \+ 0\.5\)/,
    "increment must add a half star, bounded at 5"
  );
  assert.match(
    source,
    /Math\.max\(0, ratingValue - 0\.5\)/,
    "decrement must subtract a half star, bounded at 0"
  );
});
