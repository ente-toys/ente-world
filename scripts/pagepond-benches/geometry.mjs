export const ids = {
 court: ['close-arc-2--120','close-arc-2--60','lib-41','lib-40','close-arc-2-148'],
 bookstore: ['arc-bookstore-48','arc-bookstore-76','arc-bookstore-105','arc-bookstore-134'],
};
export const changedIds = new Set(Object.values(ids).flat());
export function contour(court,world,source) {
 if(court==='court') {
  const d=source.match(/<clipPath id="reading-court"><path d="([^"]+)"/)[1];
  const nums=d.match(/-?\d+(?:\.\d+)?/g).map(Number),points=[];
  for(let i=0;i<nums.length;i+=2)points.push([nums[i],nums[i+1]]);
  return points;
 }
 const z=world.zones[court==='globe'?'plaza':'bookstore'];
 return Array.from({length:720},(_,i)=>{const a=i*Math.PI/360;return [z.x+Math.cos(a)*z.rx,z.y+Math.sin(a)*z.ry];});
}
