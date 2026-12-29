// Which name tags to show in a crowd. Sizes are worked out from the text, never read from the page.
export const TAG_PICK_MS = 150;     // how often the choice is made; tags still follow their Duckies every frame
export const TAG_FADE_MS = 160;     // matches the fade in island-friends.css
const GAP = 8;                      // free space a new tag needs around it
const KEEP_GAP = -4;                // a tag already on screen may overlap this little before it goes
const KEEP_NEARER = .75;            // and counts as this much nearer, so two Duckies side by side do not swap

export const tagLimit = width => width < 600 ? 5 : 8;

export function tagBox(login, x, y, self = false) {
  const width = login.length * (self ? 9 : 6.6) + (self ? 26 : 20), height = self ? 26 : 19;
  return {x0:x - width / 2, x1:x + width / 2, y0:y - height, y1:y};
}

// y is the top of the bubble
export function bubbleBox(text, x, y, screenWidth) {
  const room = Math.min(240, screenWidth * .7) - 22, words = text.length * 7.6;
  const width = Math.min(room, words) + 22, height = Math.ceil(words / room) * 19 + 12;
  return {x0:x - width / 2, x1:x + width / 2, y0:y, y1:y + height};
}

const hits = (a, b, gap) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap;

// tags: {id, box, distance, pinned}. Pinned ones (you and your friends) always show and take their space first.
// taken: boxes that beat every tag, such as chat bubbles. shown: the ids picked last time.
export function pickNameTags(tags, {shown = new Set(), taken = [], limit = 8} = {}) {
  const placed = [], picked = new Set();
  for (const {id, box, pinned} of tags) if (pinned) {picked.add(id); placed.push(box);}
  const others = tags.filter(tag => !tag.pinned)
    .map(tag => ({...tag, kept:shown.has(tag.id), rank:tag.distance * (shown.has(tag.id) ? KEEP_NEARER : 1)}))
    .sort((a, b) => a.rank - b.rank);
  let left = limit;
  for (const {id, box, kept} of others) {
    if (left <= 0) break;
    // no extra gap to bubbles: a Ducky's own bubble hangs right under its tag
    if (taken.some(bubble => hits(box, bubble, 0))) continue;
    if (placed.some(other => hits(box, other, kept ? KEEP_GAP : GAP))) continue;
    picked.add(id); placed.push(box); left--;
  }
  return picked;
}
