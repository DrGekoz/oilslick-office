// Generates Forma-Pipe solids in metres, Z-up. Each part is checked independently.
const n = v => Number(v.toFixed(7)).toString();
const t = v => `(${v.map(n).join(',')})`;
const list = v => `[${v.map(t).join(',')}]`;
const mv = (g, x, y, z) => `${g} | move(${n(x)},${n(y)},${n(z)})`;
const rot = (g, x, y, z) => `${g} | rot(${n(x)},${n(y)},${n(z)})`;
const scale = (g, x, y, z) => `${g} | scale(${n(x)},${n(y)},${n(z)})`;
const rawBox = (w,d,h) => `box(${n(w)},${n(d)},${n(h)})`;
const corners = (w,d,c,x=0,y=0) => {
  const a=w/2, b=d/2;
  return [[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]].map(([u,v])=>[u+x,v+y]);
};
export const loft = (rings,segs=12) => `loft([${rings.map(([z,p])=>`(${n(z)},${list(p)})`).join(',')}],segs=${segs})`;
export const localBox = (w,d,h,b=0) => `${rawBox(w,d,h)}${b ? ` | bevel(all,${n(b)},segs=1)` : ''}`;
export const box = (w,d,h,x,y,z,b=0,rx=0,ry=0,rz=0) => mv(rx||ry||rz ? rot(localBox(w,d,h,b),rx,ry,rz) : localBox(w,d,h,b), x,y,z);
export const chamferLoft = sections => loft(sections.map(([z,w,d,c,x=0,y=0])=>[z,corners(w,d,c,x,y)]));
export const extrude = (xy,z0,z1) => `extrude2d(${list(xy)},${n(z0)},${n(z1)})`;
export const profileYZ = (yz,x0,x1) => rot(extrude(yz,x0,x1),90,0,90); // (u,v,h) becomes (h,u,v).
export const cyl = (r,h,x,y,z,s=16, axis='z') => mv(`cyl(${n(r)},${n(h)},segs=${s},axis=${axis})`,x,y,z);
export const revolve = (p,s=24) => `revolve(${list(p)},segs=${s})`;
export const torus = (R,r,s=16) => `torus(${n(R)},${n(r)},segs=${s})`;
export const tube = (p,r) => `tube(${list(p)},r=${n(r)})`;
export const beam = (a,b,w,h,ch=0) => {
  const [x,y,z] = b.map((v,i)=>v-a[i]);
  const L=Math.hypot(x,y,z), deg=180/Math.PI;
  return mv(rot(localBox(w,h,L,ch),0,Math.acos(z/L)*deg,Math.atan2(y,x)*deg),...a.map((v,i)=>(v+b[i])/2));
};
export { corners, mv, rot, scale };

export function model() {
  const parts=[];
  const add=(slot,shape,smooth=false)=>parts.push({slot,shape,smooth});
  const B=(slot,...params)=>add(slot,box(...params));
  const C=(slot,...params)=>add(slot,cyl(...params),true);
  const A=(slot,...params)=>add(slot,beam(...params));
  const T=(slot,...params)=>add(slot,tube(...params),true);
  return {parts,add,B,C,A,T};
}
