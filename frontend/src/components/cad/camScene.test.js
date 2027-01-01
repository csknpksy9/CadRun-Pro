import { expect, test } from "vitest";
import * as THREE from "three";
import { getState, setState } from "@/cad/store";
import { camScene } from "./camScene";

// The 3D view draws without a pause only while this says so. In 0.71 it did so all the time in the CAM tab, and a heavy part left the graphics card no time for the panel.
test("the CAM scene asks for new pictures only while a simulation runs", () => {
  const cam = camScene(new THREE.Scene());
  setState({ ribbon: "cam", mode: "3d" });
  cam.sync(getState());
  expect(cam.moving()).toBe(false);
  setState({ camSim: { playing: true, speed: 1 } }); // wanted, but nothing to show yet
  expect(cam.moving()).toBe(false);
  setState({ camSim: null });
});
