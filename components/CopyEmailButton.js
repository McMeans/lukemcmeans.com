'use client';

import { useAppearance } from './AppearanceProvider';

export default function CopyEmailButton({ email }) {
  const { say } = useAppearance();

  const copy = () => {
    const fallback = () => {
      const el = document.getElementById('contact-email-text');
      if (el && window.getSelection) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        try {
          if (document.execCommand('copy')) {
            say('Email copied');
            return;
          }
        } catch (err) {}
      }
      say(`Select and copy ${email}`, 4000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(email).then(() => say('Email copied'), fallback);
    } else {
      fallback();
    }
  };

  return (
    <button type="button" className="btn-secondary" onClick={copy}>
      Copy email
    </button>
  );
}
