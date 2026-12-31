import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { manyPieces, planesOf } from "./sectionLayer";
import { cutting, fitted, goneAt } from "@/cad/section3d";
import { STD_FRAMES } from "@/cad/solid";

describe("opening the picture", () => {
  it("patches the shader of three once", () => {
    const c = THREE.ShaderChunk.clipping_planes_fragment;
    expect(c).toContain("anyPiece");
    expect(manyPieces(c)).toBe(c);
    expect(() => manyPieces("void main() {}")).toThrow();
  });
  it("gives the card the same pieces as the pointer uses", () => {
    const B = [{ bbox: [0, 0, 0, 100, 60, 20] }], F = { ...STD_FRAMES.XZ, o: [50, 30, 10] };
    for (const kind of ["full", "half", "corner", "step", "aligned", "local", "slice"]) {
      const { groups } = cutting(fitted({ kind, F, d: 2, flip: false }, B), 500), P = planesOf(groups);
      for (let i = 0; i < 200; i++) {
        const p = [(i * 37.3) % 100, (i * 23.7) % 60, (i * 7.93 + 0.013) % 20], v = new THREE.Vector3(...p);
        let any = false, all = true;
        for (const q of P) if (q.normal.lengthSq() < 0.5) { any = any || all; all = true; } else all = all && q.distanceToPoint(v) < 0;
        expect([kind, i, any || all]).toEqual([kind, i, goneAt(groups, p, 0)]);
      }
    }
  });
});
