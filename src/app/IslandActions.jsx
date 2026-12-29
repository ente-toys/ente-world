import {useEffect, useRef, useState} from 'react';
import {EMOTES, useEmotePortraits} from './IslandGuide.jsx';
import {isTouch} from './IslandStick.jsx';
import './island-actions.css';

// Phone buttons beside the thumb stick: Jump, and Emotes with its little grid.
// Browsers often send no click for a second finger while the stick is held, so touches act on their own events
// and the click is only for keyboards, mice and screen readers.
export default function IslandActions({island, show}) {
  const wrap = useRef(null), trigger = useRef(null), grid = useRef(null);
  const touchedAt = useRef(-Infinity);   // a click right after a touch is not a second press
  const byTouch = useRef(false);         // how the grid was opened: a touch leaves the focus where it is
  const [open, setOpen] = useState(false);
  const portraits = useEmotePortraits(island, open);

  useEffect(() => {if (!show) setOpen(false);}, [show]);
  useEffect(() => {
    if (!open) return;
    if (!byTouch.current) grid.current?.querySelector('button')?.focus({preventScroll:true});
    const outside = event => {if (!wrap.current?.contains(event.target)) setOpen(false);};
    const escape = event => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      if (wrap.current && getComputedStyle(wrap.current).display === 'none') return;   // the telescope or Bog covers it: that Escape is theirs
      event.preventDefault();
      event.stopPropagation();
      trigger.current?.focus({preventScroll:true});
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  const ready = () => island.current && !island.current.globeBusy?.();
  const jump = () => {if (ready()) island.current.jump();};
  const toggle = touch => {byTouch.current = touch; setOpen(value => !value);};
  const play = (action, touch) => {
    if (ready()) island.current.triggerEmote(action);
    setOpen(false);
    // a finger never took the focus, so an open chat keeps its keyboard; only a focus inside the grid needs a new home
    if (!touch) trigger.current?.focus({preventScroll:true});
    else if (grid.current?.contains(document.activeElement)) island.current?.canvas?.focus({preventScroll:true});
  };
  // acts as the finger lands; preventing the touchend drops the late click
  const press = act => ({
    onPointerDown: event => {
      if (event.pointerType !== 'touch') return;
      touchedAt.current = performance.now();
      act(true);
    },
    onTouchEnd: event => {
      event.preventDefault();
      touchedAt.current = performance.now();
    },
    onClick: event => {if (event.detail === 0 || performance.now() - touchedAt.current > 700) act(false);},
  });
  // An emote acts as the finger lifts: the grid goes away with it, and a late click would land on what is underneath.
  const pick = action => ({
    onTouchEnd: event => {
      event.preventDefault();
      // two fingers can lift in one event: read the one that was on this emote
      const touches = [...event.changedTouches], at = touches.find(touch => event.currentTarget.contains(touch.target)) ?? touches[0];
      const r = event.currentTarget.getBoundingClientRect();
      if (at.clientX >= r.left && at.clientX <= r.right && at.clientY >= r.top && at.clientY <= r.bottom) play(action, true);
    },
    onClick: () => play(action, false),
  });

  if (!isTouch() || !show) return null;
  return <div className="pixi-actions" ref={wrap}>
    <button type="button" ref={trigger} className="pixi-action-emotes" aria-label="Emotes" aria-expanded={open} aria-controls="pixi-emote-grid" {...press(toggle)}>
      <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.8 2.4 2.7 4 2.7s3-.9 4-2.7M9 9.5h.01M15 9.5h.01"/>
      </svg>
    </button>
    {open && <div className="pixi-emote-grid" id="pixi-emote-grid" ref={grid} role="group" aria-label="Pick an emote">
      {EMOTES.map(([name,, action]) => <button key={name} type="button" {...pick(action)}>
        <span className="pixi-emote-art">{portraits[action] && <img src={portraits[action]} alt="" width="72" height="72" draggable="false"/>}</span>
        <span>{name}</span>
      </button>)}
    </div>}
    <button type="button" className="pixi-action-jump" {...press(jump)}>Jump</button>
  </div>;
}
