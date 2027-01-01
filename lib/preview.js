/* The season button and ?holiday= are for trying things out, so the production site leaves them out: a visitor gets the season
   and the holiday of their own date. next.config.js decides at build time. lib/boot.js can't import this and reads the variable itself. */
export const PREVIEW = process.env.NEXT_PUBLIC_PREVIEW === '1';
