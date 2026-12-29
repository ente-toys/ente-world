import {useEffect, useRef, useState} from 'react';

export default function IslandPresence({online, latestJoin, children}) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  function dismiss(id) {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(previous => previous.filter(toast => toast.id !== id));
  }

  useEffect(() => {
    if (!latestJoin) return;
    setToasts(previous => [...previous.filter(toast => toast.id !== latestJoin.id),latestJoin].slice(-3));
    clearTimeout(timers.current.get(latestJoin.id));
    timers.current.set(latestJoin.id,setTimeout(() => dismiss(latestJoin.id),5000));
  }, [latestJoin]);

  useEffect(() => () => {
    for (const timer of timers.current.values()) clearTimeout(timer);
    timers.current.clear();
  }, []);

  const status = online === null ? 'Connecting…' : `${online} ${online === 1 ? 'user' : 'users'} online`;

  return <>
    <div className="pixi-presence-dock">
      <div className="pixi-online ui-chip" data-connecting={online === null ? '' : undefined}>
        <span className="pixi-online-dot" aria-hidden="true"/>
        <span className="pixi-online-label">{status}</span>
        <span className="pixi-online-count" aria-hidden="true">
          {online ?? '…'}<span className="pixi-online-caption">Online</span>
        </span>
      </div>
      {children}
    </div>
    <div className="pixi-join-toasts" role="status" aria-live="polite" aria-relevant="additions">
      {toasts.map(toast => <div className="pixi-join-toast ui-toast" key={toast.id}>
        <span>{toast.login ? `@${toast.login}` : 'A player'} joined the island</span>
        <button type="button" className="ui-close" aria-label="Dismiss join notification" onClick={() => dismiss(toast.id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>
      </div>)}
    </div>
  </>;
}
