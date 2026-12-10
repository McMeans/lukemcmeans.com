import { ArrowNE } from '../../../components/Icon';
import { PROJECTS } from '../../../content/projects';
import { RESUME, RESUME_PDF } from '../../../content/resume';

export const metadata = { title: 'Resume | Luke McMeans' };

export default function ResumePage() {
  const r = RESUME;
  return (
    <>
      <div className="page-head-row">
        <h1 className="page-h1" tabIndex={-1}>
          Resume
        </h1>
        <div className="actions-row" style={{ marginTop: 0 }}>
          <a className="btn-primary" href={RESUME_PDF} target="_blank" rel="noopener">
            <span>Open PDF</span>
            <ArrowNE />
          </a>
          <a className="btn-secondary" href={RESUME_PDF} download="LukeMcMeans_Resume.pdf">
            Download PDF
          </a>
        </div>
      </div>
      <article className="paper-plate">
        <header className="res-doc-head">
          <div>
            <h2 className="res-doc-name">{r.name}</h2>
            <span className="res-meta">{r.role}</span>
          </div>
          <span className="res-meta">{r.contact}</span>
        </header>

        <section className="res-section">
          <h3 className="res-section-h">Experience</h3>
          {r.experience.map((item) => (
            <div className="res-item" key={item.heading}>
              <div className="res-row">
                <h4 className="res-sub">{item.heading}</h4>
                <span className="res-meta">{item.date}</span>
              </div>
              {item.bullets ? (
                <ul className="res-bullets">
                  {item.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              ) : (
                <p className="res-copy">{item.copy}</p>
              )}
            </div>
          ))}
        </section>

        <section className="res-section">
          <h3 className="res-section-h">Education</h3>
          <div className="res-row">
            <h4 className="res-sub">{r.education.heading}</h4>
            <span className="res-meta">{r.education.date}</span>
          </div>
          <p className="res-copy nums">{r.education.copy}</p>
        </section>

        <section className="res-section">
          <h3 className="res-section-h">Projects</h3>
          <div className="res-proj-grid">
            {PROJECTS.map((p) => (
              <div className="res-proj-row" key={p.slug}>
                <span className="res-sub">{p.title}</span>
                <span className="res-meta">
                  {p.stack} &middot; {p.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </article>
    </>
  );
}
