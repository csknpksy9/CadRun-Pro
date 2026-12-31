import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// A helper of the 3D view once had the name of reach(px): nothing in the model could be picked any more, and no test saw it.
test("nothing in the 3D view hides reach() of touch.js", () => {
  const src = readFileSync("src/components/cad/Viewport3D.jsx", "utf8");
  expect(src).toMatch(/import \{[^}]*\breach\b[^}]*\} from "@\/cad\/touch"/);
  expect(src).not.toMatch(/\b(const|let|var|function)\s+reach\b/);
});
