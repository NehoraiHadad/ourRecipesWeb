/** Decorative pen strokes for the two empty collections. */
export function NotebookSketch({ kind }: { kind: 'menu' | 'place' }) {
  return (
    <svg aria-hidden="true" width="105" height="74" viewBox="0 0 120 84"
      className="notebook-sketch mx-auto mb-5 text-[#468978]" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'menu' ? (
        <>
          <path fill="#fffefa" d="M59 70Q39 60 10 68L6 17Q31 9 57 18Q84 5 111 11L114 62Q82 59 59 70Z" />
          <path d="M57 18L59 70M7 24L4 25L7 73Q32 65 59 74Q88 62 117 67L116 18L112 17" />
          <path stroke="#a6bfb3" d="M72 27Q83 23 101 23M72 35Q80 32 96 32M72 43Q88 39 102 40M73 51L90 48M21 51Q31 49 46 52"/>
          <path fill="#f8d7aa" stroke="#c28c58" d="M82 12V4L92 3L93 22L87 18L82 23Z" />
          <path className="ink-stroke" pathLength="1" stroke="#cb736c" d="M33 43C30 39 18 33 24 27Q29 22 33 30C35 23 46 23 43 32Q42 36 33 43"/>
        </>
      ) : (
        <>
          <path d="M12 38L44 28L76 37L107 27L115 67L81 77L46 68L8 78Z" fill="#fffefa"/>
          <path d="M44 28L46 68M77 48L81 77" stroke="#a6bfb3" />
          <path d="M21 65C57 61 4 34 51 46S43 74 86 55" strokeDasharray="3 5" stroke="#ca8553"/>
          <path className="ink-stroke" pathLength="1" d="M86 55C82 47 62 30 70 16C81 -3 113 6 102 31Q98 41 86 55Z" fill="#e0f2eb"/>
          <circle cx="86" cy="23" r="6.5" fill="#fffefa" />
        </>
      )}
    </svg>
  )
}
