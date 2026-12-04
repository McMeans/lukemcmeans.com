/* Fixed backdrop layers; ids are bound by lib/backdrops.js engines. */
export default function Backdrop() {
  return (
    <>
    <div className="ambient-root" id="ambient-root" aria-hidden="true">
      <div className="chromatic-waves" id="chromatic-waves">
        <canvas id="chromatic-canvas" />
      </div>
      <div className="aero-backdrop" id="aero-backdrop">
        <canvas id="aero-canvas" />
      </div>
      <div className="texture-backdrop" id="texture-backdrop">
        <canvas id="texture-canvas" />
      </div>
    </div>
    <canvas className="crt-overlay" id="crt-overlay" aria-hidden="true" />
    </>
  );
}
