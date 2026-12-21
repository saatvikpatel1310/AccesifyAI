/** Injected at build time by esbuild (see scripts/build.mjs). */
declare const __VERSION__: string;
declare const __DEV__: boolean;

/** esbuild loads .css imports as text so they can be injected into shadow roots. */
declare module '*.css' {
  const css: string;
  export default css;
}
