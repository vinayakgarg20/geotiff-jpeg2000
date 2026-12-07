// Types for the parts of @cornerstonejs/codec-openjpeg's embind API used here. The package
// ships no declarations.
declare module '@cornerstonejs/codec-openjpeg/decodewasmjs' {
  export interface FrameInfo {
    width: number;
    height: number;
    bitsPerSample: number;
    componentCount: number;
    isSigned: boolean;
  }

  export interface J2KDecoder {
    getEncodedBuffer(length: number): Uint8Array;
    getDecodedBuffer(): Uint8Array;
    decode(): void;
    getFrameInfo(): FrameInfo;
    delete(): void;
  }

  export interface OpenJpegModule {
    J2KDecoder: new () => J2KDecoder;
  }

  interface ModuleOptions {
    locateFile?: (path: string, scriptDirectory: string) => string;
    print?: (line: string) => void;
    printErr?: (line: string) => void;
  }

  const createModule: (options?: ModuleOptions) => Promise<OpenJpegModule>;
  export default createModule;
}
