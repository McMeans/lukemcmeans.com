'use client';

import { useRef, useState } from 'react';
import { MAXWELL_INVERT_QUIP, MAXWELL_RANDOM_QUIPS, MAXWELL_RESTORE_QUIP } from '../content/notFound';

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* 11-step gag: 9 shuffled quips, step 10 inverts him, step 11 restores. */
export default function MaxwellCat() {
  const clicks = useRef(0);
  const deck = useRef([]);
  const [quip, setQuip] = useState(null);
  const [inverted, setInverted] = useState(false);

  const onClick = () => {
    clicks.current += 1;
    const step = ((clicks.current - 1) % 11) + 1;
    if (step === 1) deck.current = shuffle(MAXWELL_RANDOM_QUIPS);
    setInverted(step === 10);
    setQuip(step === 10 ? MAXWELL_INVERT_QUIP : step === 11 ? MAXWELL_RESTORE_QUIP : deck.current[step - 1]);
  };

  return (
    <button type="button" className="cat-btn" id="maxwell-btn" aria-label="Spinning cat" onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        id="maxwell-img"
        className={inverted ? 'inverted' : undefined}
        src="/images/maxwell-cat.webp"
        width="360"
        height="241"
        alt="A spinning cat"
      />
      <span className="cat-caption" id="maxwell-quip" aria-live="polite" hidden={quip === null}>
        {quip}
      </span>
    </button>
  );
}
