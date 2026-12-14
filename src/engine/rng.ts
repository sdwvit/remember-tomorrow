// MSVCR100 rand()/srand(): the exe links the Microsoft CRT, so the stream is the 32-bit LCG state = state * 214013 + 2531011,
// result = (state >> 16) & 0x7fff. Verified against rt-w2's gdb rand log (fixtures/king_queues.json, RT_SEED=1).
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
  skip(n: number): void {
    for (let i = 0; i < n; i++) {
      this.rand();
    }
  }
}
