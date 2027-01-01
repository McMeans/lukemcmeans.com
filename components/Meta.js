import { Fragment } from 'react';

/* Short facts in a row, with a thin rule between them. Where the row wraps, no rule is left hanging at the end of the line. */
export default function Meta({ items }) {
  return (
    <span className="facts">
      {items.map((item) => (
        <Fragment key={item}>
          <span>{item}</span>{' '}
        </Fragment>
      ))}
    </span>
  );
}
