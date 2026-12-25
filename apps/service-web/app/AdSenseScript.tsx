'use client';

import { useEffect, useState } from 'react';

// Ads insert elements into the page body. Inserted before React finishes hydrating, they make it discard the
// server-rendered content, together with the ads, and render the page again.
const DELAY_AFTER_LOAD_MS = 3_000;

export function AdSenseScript() {
  const [isDue, setIsDue] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startTimer = () => {
      timer = setTimeout(() => setIsDue(true), DELAY_AFTER_LOAD_MS);
    };
    if (document.readyState === 'complete') startTimer();
    else window.addEventListener('load', startTimer, { once: true });
    return () => {
      window.removeEventListener('load', startTimer);
      clearTimeout(timer);
    };
  }, []);

  return isDue ? (
    <script
      src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8177584316528588"
      crossOrigin="anonymous"
      async
    />
  ) : null;
}
