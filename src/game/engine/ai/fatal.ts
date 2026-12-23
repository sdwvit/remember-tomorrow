/** 00487700 fatal_error(fmt, ...): the native game logs "Fatal." plus the message and calls exit(). The TS engine cannot exit, so it throws: the nearest equivalent. */
export class NativeFatal extends Error {
  constructor(message: string) {
    super(`native fatal_error (00487700): ${message}`);
    this.name = "NativeFatal";
  }
}
export const fatal = (message: string): never => {
  throw new NativeFatal(message);
};
