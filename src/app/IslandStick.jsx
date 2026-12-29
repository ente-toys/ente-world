import {useEffect, useRef, useState} from 'react';

// Phone control for walking: a thumb stick (push a little to walk, to the rim to run).
// Movement is 8-way like the keyboard, so the stick snaps to the nearest of 8 directions.
const RADIUS = 40;      // how far the knob travels from the centre, px
const DEAD = 10;        // a touch this close to the centre does not move the Ducky
const RUN = .85;        // past this share of the radius the Ducky runs
// A thumb never rests still. Once it has picked a direction, walking or running, it must move this much further to
// change its mind, or the Ducky twitches between two at every edge.
const HOLD = {dead: 3, run: .1, turn: Math.PI / 24};

export const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function direction(dx, dy, was) {
  const angle = Math.atan2(dy, dx);
  if (was) {
    const off = angle - Math.atan2(was.y, was.x);
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < Math.PI / 8 + HOLD.turn) return was;
  }
  const a = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  return {x: Math.round(Math.cos(a)), y: Math.round(Math.sin(a))};
}

export default function IslandStick({island, show}) {
  const base = useRef(null);
  const active = useRef(null);
  const going = useRef(null);   // the direction and pace the thumb last asked for
  const [knob, setKnob] = useState({x: 0, y: 0, run: false});
  const touch = isTouch();

  function release() {
    active.current = going.current = null;
    setKnob({x: 0, y: 0, run: false});
    island.current?.stick(0, 0, false);
  }
  useEffect(() => {if (!show && active.current !== null) release();}, [show]);   // eslint-disable-line react-hooks/exhaustive-deps

  // only the finger that holds the stick lets go of it
  const drop = event => {if (active.current === event.pointerId) release();};

  function move(event) {
    if (active.current !== event.pointerId) return;
    const r = base.current.getBoundingClientRect();
    let dx = event.clientX - (r.left + r.width / 2), dy = event.clientY - (r.top + r.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > RADIUS) {dx *= RADIUS / length; dy *= RADIUS / length;}
    const was = going.current;
    const run = length >= RADIUS * (was?.run ? RUN - HOLD.run : RUN);
    setKnob({x: dx, y: dy, run});
    const d = length < (was ? DEAD - HOLD.dead : DEAD) ? {x: 0, y: 0} : direction(dx, dy, was);
    going.current = d.x || d.y ? {...d, run} : null;
    island.current?.stick(d.x, d.y, run);
  }

  if (!touch || !show) return null;
  return <div className="pixi-stick" ref={base} role="group" aria-label="Walk: drag to move, drag to the edge to run" data-run={knob.run || undefined}
      onPointerDown={event => {
        event.preventDefault();
        // a second thumb that misses Jump and lands here must not take the stick from the first
        if (active.current !== null && event.currentTarget.hasPointerCapture?.(active.current)) return;
        active.current = event.pointerId;
        try {event.currentTarget.setPointerCapture(event.pointerId);} catch { /* the finger is already gone */ }
        move(event);
      }}
      onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}>
      <span className="pixi-stick-knob" style={{translate: `${knob.x}px ${knob.y}px`}} data-moving={knob.x || knob.y ? '' : undefined} aria-hidden="true"/>
    </div>;
}
