// The alien's voice (race-party.js, 01/12): a robot's buzz over the natural voice, as in the old
// films and video games: the sound times a wave (a ring modulator), mixed with the sound itself.

const RING_WET = 0.6; // of the robot's buzz, the rest the voice as it is (still understood)

export function robot(ctx, source, out, hz) {
  const dry = ctx.createGain();
  dry.gain.value = 1 - RING_WET;
  const wet = ctx.createGain();
  wet.gain.value = 0; // moved only by the wave below
  const wave = ctx.createOscillator();
  const depth = ctx.createGain();
  wave.frequency.value = hz;
  depth.gain.value = RING_WET;
  wave.connect(depth).connect(wet.gain);
  source.connect(dry).connect(out);
  source.connect(wet).connect(out);
  wave.start();
  source.addEventListener("ended", () => wave.stop());
}
