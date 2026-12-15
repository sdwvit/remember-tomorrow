// Token reader shared by the decoders of the original game's save files (all of them text once decrypted).
// Native: the same tokenizer reads every file (FUN_00486770 reads a token, 004866f0 consumes it); a token is a run of non-blank
// characters or a "quoted string"; numbers are atoi'd (the native reader also accepts a #define'd symbol: never written by a save).
// A mismatch is the native fatal "Expected %s, found %s" (004859c0).

export const nativeText = (bytes: Uint8Array): string =>
  new TextDecoder("windows-1251").decode(bytes).replace(/\r/g, "");

export class Tokens {
  private readonly t: string[];
  private i = 0;
  constructor(
    text: string,
    readonly file: string,
  ) {
    this.t = text.match(/"[^"]*"|\S+/g) ?? [];
  }
  get done(): boolean {
    return this.i >= this.t.length;
  }
  peek(): string | undefined {
    return this.t[this.i];
  }
  /** Next raw token (quotes kept). */
  raw(): string {
    if (this.i >= this.t.length) {
      throw new Error(`${this.file}: unexpected end`);
    }
    return this.t[this.i++];
  }
  /** Next token, which must equal `word` (case-insensitive, as the native compare through the DAT_004de160 case table). */
  expect(word: string): void {
    const t = this.raw();
    if (t.toLowerCase() !== word.toLowerCase()) {
      throw new Error(`${this.file}: Expected ${word}, found ${t}`);
    }
  }
  /** True and consumed when the next token is `word` (case-insensitive). */
  accept(word: string): boolean {
    const t = this.t[this.i];
    if (t === undefined || t.toLowerCase() !== word.toLowerCase()) {
      return false;
    }
    this.i++;
    return true;
  }
  int(): number {
    const t = this.raw();
    const n = parseInt(t, 10);
    if (!Number.isFinite(n)) {
      throw new Error(`${this.file}: expected a number, found ${t}`);
    }
    return n | 0; // MSVC atoi accumulates modulo 2^32 (SAVE1's monitor.st holds 4294967295, read as -1)
  }
  ints(n: number): number[] {
    return Array.from({ length: n }, () => this.int());
  }
  /** A "quoted string" without the quotes. */
  str(): string {
    const t = this.raw();
    if (t.length < 2 || t[0] !== '"' || t[t.length - 1] !== '"') {
      throw new Error(`${this.file}: expected a quoted string, found ${t}`);
    }
    return t.slice(1, -1);
  }
}
