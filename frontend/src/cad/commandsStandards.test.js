import P from "./testdata/standard-shapes.json";
import { getState, newDoc, resetDoc, runtime, setState } from "./store";
import { run } from "./engine";
import { proposals, refuseStandards, takeStandards } from "./commandsStandards";

const open = (features = [{ id: "s", type: "imported", params: {} }]) => { resetDoc({ ...newDoc(), features }); setState({ bodies: [{ ...P.plate, id: features[0].id, solid: true }] }); };

test("the word after opening comes once; the list writes what was chosen and can be undone", () => {
  open(); const n = () => getState().log.filter((l) => /standart ölçülere uyan 3 yer/.test(l.t)).length;
  runtime.modelReady(); expect(n()).toBe(0); runtime.askStandards = true; runtime.modelReady(); runtime.modelReady(); expect(n()).toBe(1);
  run("STANDARDS"); expect(getState().stdPanel).toBe(true);
  const q = proposals(); takeStandards([[q[0], 0], [q[2], 0]]); expect(getState().doc.pmi.map((e) => e.k)).toEqual(["note", "dia", "note"]); expect(proposals()).toHaveLength(q.length - 2);
  refuseStandards([proposals()[0]]); expect(proposals()).toHaveLength(q.length - 3);
  run("U"); run("U"); expect(getState().doc.pmi || []).toEqual([]); expect(proposals()).toHaveLength(q.length);
});
test("what stands in an assembly is not touched there", () => { open([{ id: "c", type: "component", params: {} }]); expect(proposals()).toEqual([]); });
