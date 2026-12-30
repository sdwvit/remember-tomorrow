// A paused field still needs a fresh draw when a fallback sprite can be replaced.
export let spriteRevision = 0;
export const spriteLoaded = () => {
  spriteRevision++;
};
