/* The canvas's graphics context, or null where the island would not run: no WebGL2, or a computer that draws it without a
   graphics card (a remote desktop, a virtual machine), where the page would freeze for half a minute and then crawl.
   Keep the probe options and software-renderer check in sync with lib/boot.js. */
export function openGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? null : gl;
}
