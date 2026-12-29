import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {nearbyFriend} from '../multiplayer/friends.js';
import './island-friends.css';

const SHOW_ON_MAP = 'ew-friends-on-map';
const showOnMapSaved = () => {try {return localStorage.getItem(SHOW_ON_MAP) !== 'off';} catch {return true;}};
const FRIEND_SPOTS_EVERY_MS = 4000;
const STAND_MS = 800;       // stand by someone this long before the chip shows, so walking past stays quiet
const REST_MS = 15000;      // after a "not now", leave the player alone for a while
const TAPPED_MS = 8000;     // a chip opened by tapping a Ducky goes away by itself
const NEWS_MS = 5000;

// Close enough to add and not a friend yet. Someone picked by hand still counts after an earlier "not now".
function canAdd(client, id) {
  const at = wanted => client.friendPlayers.find(player => player.id === wanted), other = at(id);
  return other ? nearbyFriend(at(client.id), [other], client.friends, new Set()) : null;
}

// The friends list inside the profile panel, plus the incoming request card and the quiet
// "Add" chip for someone nearby. visible says whether the panel is
// open (the list refreshes when it opens); onRequests reports the incoming request count for the badge.
export default function IslandFriends({room, status, indoors, notificationHost, visible = false, onRequests}) {
  const [friends, setFriends] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pending, setPending] = useState(null);
  const [candidate, setCandidate] = useState(null);   // the nearest player you could add
  const [chip, setChip] = useState(null);             // the same player, once you have stood by them
  const [tapped, setTapped] = useState(null);         // a player whose Ducky was tapped
  const restUntil = useRef(0);
  const [feedback, setFeedback] = useState(null);
  const [showOnMap, setShowOnMap] = useState(showOnMapSaved);
  const requests = useRef(null);
  const refresh = useRef(() => {});

  function applyState(result) {
    const friends = result.friends ?? [], incoming = result.incoming ?? [], outgoing = result.outgoing ?? [];
    setFriends(friends); setIncoming(incoming); setOutgoing(outgoing);
    room.current?.setFriends([...friends, ...incoming, ...outgoing]);
    room.current?.setFriendSpots(friends);
  }

  // Friends on the mini-map and globe: on by default, remembered on this device.
  useEffect(() => {
    if (room.current) room.current.showFriendsOnMap = showOnMap;
    try {localStorage.setItem(SHOW_ON_MAP, showOnMap ? 'on' : 'off');} catch {/* private browsing */}
  }, [room, showOnMap]);

  // Refresh where friends are every few seconds, quietly (no loading state, errors ignored).
  useEffect(() => {
    if (!showOnMap || status !== 'playing') return;
    const quiet = new AbortController();
    const timer = setInterval(async () => {
      try {
        const response = await fetch('/api/friends',{signal:quiet.signal});
        if (!response.ok || quiet.signal.aborted) return;
        room.current?.setFriendSpots((await response.json()).friends);
      } catch {/* next tick tries again */}
    }, FRIEND_SPOTS_EVERY_MS);
    return () => {clearInterval(timer); quiet.abort();};
  }, [room, showOnMap, status]);

  useEffect(() => {
    const client = room.current;
    if (!client) return;
    const lifetime = new AbortController();
    requests.current = lifetime;
    let read;
    async function load() {
      read?.abort();
      const current = read = new AbortController();
      setLoading(true);
      setLoadError('');
      client.setFriends(null);
      try {
        const response = await fetch('/api/friends',{signal:current.signal});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load friends. Try again.');
        if (current.signal.aborted || lifetime.signal.aborted) return;
        applyState(result);
      } catch (error) {
        if (!current.signal.aborted && !lifetime.signal.aborted) setLoadError(error.message || 'Could not load friends. Try again.');
      } finally {
        if (!current.signal.aborted && !lifetime.signal.aborted) setLoading(false);
      }
    }
    refresh.current = load;
    client.onNearby = setCandidate;
    client.onFriendsChanged = load;
    client.onTapPlayer = player => {
      const near = canAdd(client, player.id);
      if (!near) return;
      setFeedback(null);
      setTapped({id:near.id,accountId:near.accountId,login:near.login});
    };
    load();
    return () => {
      lifetime.abort();
      read?.abort();
      refresh.current = () => {};
      client.onNearby = () => {};
      client.onFriendsChanged = () => {};
      client.onTapPlayer = undefined;
      client.clearFriends();
    };
  }, [room]);

  useEffect(() => {
    setChip(null);
    if (!candidate) return;
    let timer;
    const settle = () => {
      if ((room.current?.player?.travel ?? 0) > 3) timer = setTimeout(settle, 300);
      else setChip(candidate);
    };
    timer = setTimeout(settle, Math.max(STAND_MS, restUntil.current - Date.now()));
    return () => clearTimeout(timer);
  }, [candidate, room]);
  useEffect(() => {
    if (!tapped || pending) return;
    const until = Date.now() + TAPPED_MS;
    const timer = setInterval(() => {
      const client = room.current;
      // friends is null while the list reloads; that says nothing about this player
      if (Date.now() >= until || client?.friends && !canAdd(client, tapped.id)) setTapped(null);
    }, 400);
    return () => clearInterval(timer);
  }, [tapped, pending, room]);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {onRequests?.(incoming.length);}, [incoming.length, onRequests]);
  useEffect(() => {if (visible) refresh.current();}, [visible]);

  async function change(method, target, action) {
    if (pending || !requests.current || requests.current.signal.aborted) return;
    const lifetime = requests.current;
    setPending(target.accountId);
    setActionError('');
    setFeedback(null);
    try {
      const response = await fetch('/api/friends',{
        method, headers:{'Content-Type':'application/json'}, signal:lifetime.signal,
        body:JSON.stringify(method === 'POST' ? {playerId:target.id} : {accountId:target.accountId,...(action ? {action} : {})}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update friends. Try again.');
      if (lifetime.signal.aborted) return;
      if (method === 'POST') {setTapped(null); setChip(null);}
      room.current?.dismissFriend(target.accountId);
      applyState(result);
      refresh.current();
      if (method === 'POST' || action === 'accept') {
        const accepted = result.friends?.some(friend => friend.accountId === target.accountId);
        setFeedback({text:accepted ? `You and @${target.login} are now friends.` : `Friend request sent to @${target.login}.`,error:false});
      }
    } catch (error) {
      if (lifetime.signal.aborted) return;
      const message = error.message || 'Could not update friends. Try again.';
      if (method === 'POST') setFeedback({text:message,error:true});
      else setActionError(message);
    } finally {
      if (!lifetime.signal.aborted) setPending(null);
    }
  }

  function notNow(person) {
    restUntil.current = Date.now() + REST_MS;
    setTapped(null); setChip(null); setFeedback(null);
    room.current?.dismissFriend(person.accountId);
  }

  const request = !loading && !loadError ? incoming[0] : null;
  const person = !loading && !loadError && !request && status === 'playing' && !indoors ? tapped ?? chip : null;
  const news = !request && !visible ? feedback : null;
  const body = <>
    <p>Stand near someone, or tap their Ducky, to add them.</p>
    <label className="pixi-friends-map-toggle">
      <input type="checkbox" role="switch" checked={showOnMap} onChange={event => setShowOnMap(event.target.checked)}/>
      <span>Show friends on map</span>
    </label>
    {loading && <p role="status">Loading friends…</p>}
    {loadError && <div role="alert"><p>{loadError}</p><button type="button" className="ui-btn ui-btn--small" onClick={() => refresh.current()}>Try again</button></div>}
    {actionError && <p role="alert">{actionError}</p>}
    {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {!loading && !loadError && incoming.length > 0 && <section aria-label="Friend requests">
      <h3 className="ui-label">Friend requests</h3>
      <ul className="pixi-friends-list">{incoming.map(request => <li key={request.accountId} className="ui-row">
        <span>@{request.login}</span>
        <div className="pixi-friend-actions">
          <button type="button" className="ui-btn ui-btn--main ui-btn--small" disabled={pending !== null} onClick={() => change('PATCH',request,'accept')}>Accept</button>
          <button type="button" className="ui-btn ui-btn--small" disabled={pending !== null} onClick={() => change('PATCH',request,'decline')}>Decline</button>
        </div>
      </li>)}</ul>
    </section>}
    {!loading && !loadError && outgoing.length > 0 && <section aria-label="Sent requests">
      <h3 className="ui-label">Sent requests</h3>
      <ul className="pixi-friends-list">{outgoing.map(request => <li key={request.accountId} className="ui-row">
        <span>@{request.login}</span>
        <button type="button" className="ui-btn ui-btn--small" disabled={pending !== null} onClick={() => change('PATCH',request,'cancel')}>Cancel</button>
      </li>)}</ul>
    </section>}
    {!loading && !loadError && (friends.length ? <ul className="pixi-friends-list">
      {friends.map(friend => <li key={friend.accountId} className="ui-row">
        <span>@{friend.login}</span>
        <button type="button" className="ui-btn ui-btn--small" disabled={pending !== null} aria-label={`Remove @${friend.login}`}
          onClick={() => change('DELETE',friend)}>{pending === friend.accountId ? 'Removing…' : 'Remove'}</button>
      </li>)}
    </ul> : <p className="pixi-friends-empty">No friends yet. Your next friend could be a few waddles away.</p>)}
  </>;
  return <>
    {visible && <div className="pixi-friends-inline">{body}</div>}
    {notificationHost && request && createPortal(
      <aside className="pixi-friend-prompt ui-toast" aria-label="Friend request">
        {actionError && <p role="alert">{actionError}</p>}
        {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
        <p role="status"><strong>@{request.login}</strong> sent you a friend request.</p>
        <div className="pixi-friend-actions">
          <button type="button" className="ui-btn ui-btn--main ui-btn--small" disabled={pending !== null} onClick={() => change('PATCH',request,'accept')}>Accept</button>
          <button type="button" className="ui-btn ui-btn--small" disabled={pending !== null} onClick={() => change('PATCH',request,'decline')}>Decline</button>
        </div>
      </aside>,notificationHost)}
    {notificationHost && (news || person) && createPortal(
      <aside className="pixi-friend-chip ui-toast" aria-label="Nearby friend">
        {news && <p role={news.error ? 'alert' : 'status'}>{news.text}</p>}
        {person && (!news || news.error) && <div className="pixi-friend-chip-row">
          <button type="button" className="pixi-friend-add" disabled={pending !== null} onClick={() => change('POST',person)}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>
            <span>{pending === person.accountId ? 'Sending…' : `Add @${person.login}`}</span>
          </button>
          <button type="button" className="pixi-friend-skip ui-close" aria-label="Not now" disabled={pending !== null} onClick={() => notNow(person)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>
          </button>
        </div>}
      </aside>,notificationHost)}
  </>;
}
