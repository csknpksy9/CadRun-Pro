// What the graphics card needs to open the picture of the model: any union of convex pieces is left out, and the cut faces are hatched.
import * as THREE from "three";

// three leaves out what lies behind all planes at once (clipIntersection). A plane without a direction, which three never needs, starts the next piece here.
const HEAD = "bool clipped = true;", STEP = "clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;", END = "if ( clipped ) discard;";
export function manyPieces(chunk) {
  if (chunk.includes("anyPiece")) return chunk;
  if (![HEAD, STEP, END].every((x) => chunk.split(x).length === 2)) throw new Error("clipping_planes_fragment");
  return chunk.replace(HEAD, `${HEAD} bool anyPiece = false;`).replace(STEP, `if ( dot( plane.xyz, plane.xyz ) < 0.5 ) { anyPiece = anyPiece || clipped; clipped = true; } else ${STEP}`).replace(END, "if ( clipped || anyPiece ) discard;");
}
THREE.ShaderChunk.clipping_planes_fragment = manyPieces(THREE.ShaderChunk.clipping_planes_fragment);

const V = (p) => new THREE.Vector3(...p);
export const planesOf = (groups) => groups.flatMap((g, i) => [...(i ? [new THREE.Plane(new THREE.Vector3(0, 0, 0), 0)] : []), ...g.map((h) => new THREE.Plane(V(h.n).negate(), V(h.n).dot(V(h.p))))]);

// One cut face; span is the size of one hatch pattern on the model
export function capShape({ n, x, poly }, span) {
  const y = V(n).cross(V(x)), g = new THREE.BufferGeometry(), o = V(poly[0]);
  g.setAttribute("position", new THREE.Float32BufferAttribute(poly.flat(), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(poly.flatMap(() => n), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(poly.flatMap((p) => { const d = V(p).sub(o); return [d.dot(V(x)) / span, d.dot(y) / span]; }), 2));
  g.setIndex(poly.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
  return g;
}
// Neighbouring parts are hatched the other way round, then closer
const PATTERNS = [[1, 1], [-1, 1], [1, 2], [-1, 2]], pictures = [];
export function hatchOf(i) {
  const k = i % PATTERNS.length, [way, dense] = PATTERNS[k];
  if (!pictures[k]) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), S = 128, step = S / dense;
    c.width = c.height = S;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, S, S);
    g.strokeStyle = "#4a2c12"; g.lineWidth = 9; g.beginPath();
    for (let a = -S; a <= 2 * S; a += step) { g.moveTo(a, way > 0 ? S : 0); g.lineTo(a + S, way > 0 ? 0 : S); }
    g.stroke();
    pictures[k] = c;
  }
  const t = new THREE.CanvasTexture(pictures[k]);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
