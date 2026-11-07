/**
 * esbuild '.css': 'text' loader (esbuild.config.mjs) — CSS imports resolve to
 * their source as a string, for inlining into the shadow root. No runtime CSS
 * file ships to the page (PRD G1, UX §4.1).
 */
declare module '*.css' {
  const css: string;
  export default css;
}
