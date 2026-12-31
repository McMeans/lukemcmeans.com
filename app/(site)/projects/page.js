import ProjectIcon from '../../../components/ProjectIcon';
import Text from '../../../components/Text';
import { ArrowNE, GitHubIcon } from '../../../components/Icon';
import { PROJECTS } from '../../../content/projects';

export const metadata = { title: 'Projects | Luke McMeans' };

function Desc({ parts }) {
  return parts.map((part, i) =>
    typeof part === 'string' ? (
      <Text key={i}>{part}</Text>
    ) : (
      <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
        {part.text}
      </a>
    )
  );
}

export default function ProjectsPage() {
  return (
    <>
      <h1 className="page-h1" tabIndex={-1}>
        Projects
      </h1>
      {PROJECTS.map((p) => (
        <section className="clay-section" id={`proj-${p.slug}`} key={p.slug}>
          <div className="project-entry">
            <div>
              <ProjectIcon project={p} size="lg" />
            </div>
            <div>
              <div className="project-head">
                <h2 className="project-title">{p.title}</h2>
                <span className="section-meta" style={{ margin: 0 }}>
                  {p.kind} <span className="status">{p.status}</span>
                </span>
              </div>
              <p className="project-hook">{p.hook}</p>
              <p className="clay-prose" style={{ marginBottom: 0 }}>
                <Desc parts={p.desc} />
              </p>
              <p className="project-stack">Built with {p.stack}</p>
              {(p.action || p.secondaryAction || p.github) && (
                <div className="actions-row">
                  {p.action && (
                    <a className="btn-primary" href={p.action.href} target="_blank" rel="noopener">
                      <span>{p.action.label}</span>
                      <ArrowNE />
                    </a>
                  )}
                  {p.secondaryAction && (
                    <a className="btn-secondary" href={p.secondaryAction.href} target="_blank" rel="noopener">
                      <span>{p.secondaryAction.label}</span>
                      <ArrowNE />
                    </a>
                  )}
                  {p.github && (
                    <a className="text-link" href={p.github} target="_blank" rel="noopener" aria-label={`GitHub repository for ${p.title}`}>
                      <GitHubIcon />
                      <span>GitHub</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
