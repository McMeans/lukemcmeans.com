import Meta from '../../../components/Meta';
import Text from '../../../components/Text';
import { ArrowNE } from '../../../components/Icon';
import { RESUME, RESUME_PDF } from '../../../content/resume';

export const metadata = { title: 'Resume | Luke McMeans' };

function Item({ item }) {
  return (
    <div className="res-item">
      <div className="res-row">
        <h4 className="res-sub">
          {item.href ? (
            <a className="res-link" href={item.href} target="_blank" rel="noopener">
              {item.title}
            </a>
          ) : (
            item.title
          )}
        </h4>
        <span className="res-meta">{item.date}</span>
      </div>
      <p className="res-meta">
        <Meta items={item.meta} />
      </p>
      <ul className="res-bullets">
        {item.bullets.map((b) =>
          b.label ? (
            <li key={b.label}>
              <b>{b.label}</b> {b.text}
            </li>
          ) : (
            <li key={b}>
              <Text>{b}</Text>
            </li>
          )
        )}
      </ul>
    </div>
  );
}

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
            <span className="res-meta">{r.place}</span>
          </div>
          <span className="res-meta">
            <Meta items={r.contact} />
          </span>
        </header>
        {r.sections.map((s) => (
          <section className="res-section" key={s.heading}>
            <h3 className="res-section-h">{s.heading}</h3>
            {s.items.map((item) => (
              <Item item={item} key={item.title} />
            ))}
          </section>
        ))}
        <section className="res-section">
          <h3 className="res-section-h">Skills</h3>
          <dl className="res-skills">
            {r.skills.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>{s.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </article>
    </>
  );
}
