/* Copy with its hyphenated words kept on one line. */
export default function Text({ children }) {
  return children.split(/(\S*\w-\w\S*)/).map((part, i) =>
    i % 2 ? (
      <span className="nowrap" key={i}>
        {part}
      </span>
    ) : (
      part
    )
  );
}
