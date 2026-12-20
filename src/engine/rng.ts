// MSVCR100 rand()/srand(): the exe links the Microsoft CRT, so the stream is the 32-bit LCG state = state * 214013 + 2531011,
// result = (state >> 16) & 0x7fff. Verified against rt-w2's gdb rand log (native-save/fixtures/king/king_queues.json, RT_SEED=1).
export class MsvcRng {
  private state: number;
  draws = 0; // number of rand() calls made (including skip)
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  rand(): number {
    this.draws++;
    this.state = (Math.imul(this.state, 214013) + 2531011) >>> 0;
    return (this.state >>> 16) & 0x7fff;
  }
  /** The generator state for a save: the 32-bit LCG state and the draw count. */
  dump(): { state: number; draws: number } {
    return { state: this.state, draws: this.draws };
  }
  load(s: { state: number; draws: number }): void {
    this.state = s.state >>> 0;
    this.draws = s.draws;
  }
  skip(n: number): void {
    for (let i = 0; i < n; i++) {
      this.rand();
    }
  }
}
