'use client';

import { useEffect, useState } from 'react';
import ProjectIcon from './ProjectIcon';
import RouteLink from './RouteLink';
import { ArrowNE, ArrowRight } from './Icon';

/* Live projects launch directly; Loggd picks the Firefox store on Firefox. */
export default function HomeCard({ project }) {
  const [href, setHref] = useState(project.action ? project.action.href : null);

  useEffect(() => {
    if (project.slug === 'loggd' && /Firefox/i.test(navigator.userAgent)) {
      setHref(project.secondaryAction.href);
    }
  }, [project]);

  const body = (
    <div>
      <h2 className="home-card-title">{project.title}</h2>
      <p className="home-card-hook">{project.hook}</p>
    </div>
  );

  if (href) {
    return (
      <a className="home-card" href={href} target="_blank" rel="noopener">
        <div className="home-card-top">
          <ProjectIcon project={project} size="lg" />
          <span className="home-card-cue" aria-hidden="true">
            <ArrowNE />
          </span>
        </div>
        {body}
      </a>
    );
  }

  return (
    <RouteLink className="home-card" href={`/projects#proj-${project.slug}`}>
      <div className="home-card-top">
        <ProjectIcon project={project} size="lg" />
        <span className="home-card-cue">
          <span>{project.status}</span>
          <ArrowRight />
        </span>
      </div>
      {body}
    </RouteLink>
  );
}
