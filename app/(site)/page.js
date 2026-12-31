import RouteLink from '../../components/RouteLink';
import { IDENTITY } from '../../content/home';
import { PROJECTS } from '../../content/projects';

export default function HomePage() {
  return (
    <>
      <h1 className="sr-only" tabIndex={-1}>
        {IDENTITY.name}
      </h1>
      <p className="tagline">{IDENTITY.tagline}</p>
      {/* The train carries these. Without 3D or scripts there is no train, so they are listed here instead */}
      <ul className="home-list">
        {PROJECTS.map((p) => (
          <li key={p.slug}>
            <RouteLink href={`/projects#proj-${p.slug}`}>
              <b>{p.title}</b> <span>{p.hook}</span>
            </RouteLink>
          </li>
        ))}
      </ul>
    </>
  );
}
