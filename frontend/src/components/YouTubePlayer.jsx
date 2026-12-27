import { useEffect, useRef, useState } from "react";

let apiPromise;

function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => { cleanup(); script.remove(); reject(new Error("YouTube player unavailable")); };
    const ready = () => {
      cleanup();
      try { previous?.(); } finally {
        if (window.YT?.Player) resolve(window.YT);
        else reject(new Error("YouTube player unavailable"));
      }
    };
    window.onYouTubeIframeAPIReady = ready;
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    timer = setTimeout(fail, 15000);
    document.head.appendChild(script);
  }).catch((error) => { apiPromise = null; throw error; });
  return apiPromise;
}

export default function YouTubePlayer({ video, onEnded, onClose, t }) {
  const mountRef = useRef(null);
  const onEndedRef = useRef(onEnded);
  const [error, setError] = useState(false);
  onEndedRef.current = onEnded;

  useEffect(() => {
    let active = true;
    let player;
    loadYouTubeApi().then((YT) => {
      if (!active || !mountRef.current) return;
      player = new YT.Player(mountRef.current, {
        host: "https://www.youtube-nocookie.com",
        videoId: video.id,
        playerVars: { origin: window.location.origin, playsinline: 1, rel: 0 },
        events: {
          onStateChange: (event) => {
            if (active && event.data === YT.PlayerState.ENDED) onEndedRef.current();
          },
          onError: () => { if (active) setError(true); },
        },
      });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; player?.destroy(); };
  }, [video.id]);

  return <section className="video-player" aria-label={video.title}>
    <div className="video-player-heading"><strong>{video.title}</strong><button type="button" onClick={onClose}>{t.closePlayer}</button></div>
    <div className="video-player-frame"><div ref={mountRef} /></div>
    {error && <p role="alert" className="ask-error">{t.playerUnavailable} <a href={video.url}>{t.openVideo}</a></p>}
    <small>{t.playerCompletionNote}</small>
  </section>;
}
