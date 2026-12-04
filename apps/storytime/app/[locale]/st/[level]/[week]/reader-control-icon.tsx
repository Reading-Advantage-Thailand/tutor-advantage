const paths = {
  previous: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  next: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  listen: <><path d="m12 4-6 5H3v6h3l6 5Z" /><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
  myTurn: <><path d="M8 13V6a1.7 1.7 0 0 1 3.4 0v5.4l5.1.7a3 3 0 0 1 2.5 3l-.6 4a3 3 0 0 1-3 2.4h-3a4 4 0 0 1-3.1-1.5L4.5 14a1.5 1.5 0 0 1 2.1-2.1Z" /><path d="M5.4 6a4.4 4.4 0 0 1 8.5-1.5" /></>,
  slow: <><path d="M3 15a6.5 6.5 0 0 1 13 0v.5H3Zm13 0 2-3h2a2 2 0 1 1 0 4h-2.5M6 16l-.8 2M13 16l.8 2M3 14l-1 1" /><path d="M6 11.7a4 4 0 0 1 5-1.3" /></>,
};

/** Decorative control glyphs. Every icon is accompanied by a visible or accessible label. */
export function ReaderControlIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
