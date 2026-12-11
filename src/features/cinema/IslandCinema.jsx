import {useEffect, useRef, useState} from 'react';
import {CINEMA} from './config.js';
import './cinema.css';

// Below this on-screen width the picture is too small to watch, so the player is put away.
const MIN_WIDTH = 96;

const YOUTUBE = 'https://www.youtube-nocookie.com';
// YouTube turns subtitles on by itself for a muted video and has no embed option to stop it, so the
// player is told to put its subtitle modules away. It only listens once it has started, hence the repeats;
// a viewer can still turn subtitles on from the player's own controls afterwards.
function subtitlesOff(event) {
  const player = event.currentTarget;
  const tell = () => {
    for (const module of ['captions', 'cc']) player.contentWindow?.postMessage(JSON.stringify({event:'command', func:'unloadModule', args:[module]}), YOUTUBE);
  };
  for (const delay of [0, 1000, 2500, 5000]) setTimeout(tell, delay);
}

// A YouTube player laid over the cinema screen. It follows the camera every frame, and only
// exists while Rosyblossom is the island on show, so nothing loads from YouTube anywhere else.
export default function IslandCinema({island, indoors = false}) {
  const frame = useRef(null);
  const [here, setHere] = useState(false);

  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return undefined;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const game = island.current, el = frame.current;
      const showing = !!game && game.artShown === CINEMA.art && !game.globeOpen && !((game.globeT ?? 0) > .001) && !indoors;
      setHere(previous => previous === showing ? previous : showing);
      if (!showing || !el) return;
      const {zoom, x, y} = game.camera, s = CINEMA.surface;
      const left = game.width / 2 + (s.x - x) * zoom, top = game.height / 2 + (s.y - y) * zoom, width = s.width * zoom, height = s.height * zoom;
      const visible = width >= MIN_WIDTH && left < game.width && top < game.height && left + width > 0 && top + height > 0;
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) el.style.transform = `translate(${left}px,${top}px) scale(${zoom})`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [island, indoors]);

  if (!here) return null;
  const {width, height} = CINEMA.surface;
  // Muted so the browser lets it start by itself; the player's own controls turn the sound on.
  const src = `${YOUTUBE}/embed/${CINEMA.videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&cc_load_policy=0`;
  return <div className="pixi-cinema" ref={frame} style={{width, height}}>
    <iframe src={src} title="Open-air cinema screen" width={width} height={height} onLoad={subtitlesOff}
      allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>
  </div>;
}
