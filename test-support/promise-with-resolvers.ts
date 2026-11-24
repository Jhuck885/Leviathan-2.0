/**
 * pdfjs-dist 4.x calls Promise.withResolvers, which every browser the app runs in has (and Node 22+),
 * but the CI runner's Node 20 does not: there pdfjs fails and the thumbnail renders as null. Tests that
 * run pdfjs under Node import this first; it only adds the method where it is missing.
 */
type WithResolvers = <T>() => { promise: Promise<T>; resolve: (v: T | PromiseLike<T>) => void; reject: (e?: unknown) => void };
const P = Promise as unknown as { withResolvers?: WithResolvers };
if (typeof P.withResolvers !== 'function') {
  P.withResolvers = <T,>() => {
    let resolve!: (v: T | PromiseLike<T>) => void;
    let reject!: (e?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
export {};
