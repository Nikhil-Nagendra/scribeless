declare module '@diffusionstudio/piper-wasm/build/piper_phonemize.js' {
  export interface PiperPhonemizeModule {
    callMain(args: string[]): void;
  }
  const create: (opts: {
    print: (line: string) => void;
    printErr: (line: string) => void;
    noExitRuntime: boolean;
    locateFile: (name: string) => string;
  }) => Promise<PiperPhonemizeModule>;
  export default create;
}
