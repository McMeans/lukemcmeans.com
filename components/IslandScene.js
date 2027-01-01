import RouteLink from './RouteLink';
import { PROJECTS } from '../content/projects';

// Landmarks that open a section, in the order the island lists them
const SPOTS = [
  ['education', 'Education'],
  ['experience', 'Experience'],
  ['contact', 'Contact'],
  ['projects', 'Projects'],
  ['resume', 'Resume'],
  ['about', 'About'],
];

/* The island's canvas, and the links and buttons it keeps on top of what they stand for. lib/island/island.js moves them. */
export default function IslandScene() {
  return (
    <div id="scene">
      <canvas id="gl" role="img" aria-label="Interactive 3D mountain island with a mountain railway and central lm sculpture" />
      <button type="button" id="orb" aria-label="Switch to nighttime" />
      <button type="button" id="mark3d" aria-label="Animate the 3D lm monument" title="Animate lm monument" />
      <div id="spots" role="group" aria-label="Landmarks that open each section">
        {SPOTS.map(([key, label]) => (
          <RouteLink className="spot" href={`/${key}`} aria-label={label} key={key}>
            <span className="pip" />
            <span className="tag">
              <b>{label}</b>
            </span>
          </RouteLink>
        ))}
      </div>
      <div id="secrets" />
      <div id="train" role="group" aria-label="Projects, carried by train">
        {PROJECTS.map((p) => (
          <RouteLink className="cargo" href={`/projects#proj-${p.slug}`} aria-label={`${p.title}: ${p.hook}`} key={p.slug}>
            <span className="tag">
              <b>{p.title}</b> <span>{p.hook}</span>
            </span>
          </RouteLink>
        ))}
        <button type="button" className="engine" id="coal" aria-label="Stop the train" title="Stop the train" />
        <button type="button" className="engine" id="whistle" aria-label="Blow the whistle" title="Blow the whistle" />
      </div>
    </div>
  );
}
