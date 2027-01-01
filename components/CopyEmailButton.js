'use client';

import { useEffect, useRef, useState } from 'react';

const LABEL = { idle: 'Copy email', copied: 'Copied', selected: 'Address selected' };

/* Selects the address on the page, and copies it the old way where that still works. */
function selectAddress(id) {
  const range = document.createRange();
  range.selectNodeContents(document.getElementById(id));
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return document.execCommand('copy');
}

export default function CopyEmailButton({ email, addressId }) {
  const [state, setState] = useState('idle');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    let next = 'copied';
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      if (!selectAddress(addressId)) next = 'selected';
    }
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2500);
  };

  return (
    <button type="button" className="btn-secondary" onClick={copy}>
      <span aria-live="polite">{LABEL[state]}</span>
    </button>
  );
}
