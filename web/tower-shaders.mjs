// Shared 352-byte frame block: 4 mat4s (0..255), then 6 vec4s (256..351).
const frame = /* wgsl */ `
struct Frame {
  vp: mat4x4f, inverseVP: mat4x4f, previousVP: mat4x4f, lightVP: mat4x4f,
  eyeTime: vec4f, sunLevels: vec4f, lens: vec4f, raster: vec4f, effects: vec4f, presentation: vec4f,
};
@group(0) @binding(0) var<uniform> f: Frame;
fn sat(x: f32) -> f32 { return clamp(x,0.,1.); }
fn luminance(c: vec3f) -> f32 { return dot(c,vec3f(.2126,.7152,.0722)); }
fn rnd(p: vec2f) -> f32 {
  let v=fract(vec3f(p.xyx)*.1031);
  let u=v+dot(v,v.yzx+33.33);
  return fract((u.x+u.y)*u.z);
}
fn noise(p: vec2f) -> f32 {
  let i=floor(p); let t=fract(p); let u=t*t*(3.-2.*t);
  return mix(mix(rnd(i),rnd(i+vec2f(1,0)),u.x),mix(rnd(i+vec2f(0,1)),rnd(i+1.),u.x),u.y);
}
fn screenUV(clip: vec4f) -> vec2f { return clip.xy/clip.w*vec2f(.5,-.5)+.5; }
fn world(uv: vec2f,z: f32) -> vec3f {
  let p=f.inverseVP*vec4f(uv*vec2f(2,-2)+vec2f(-1,1),z,1);
  return p.xyz/p.w;
}
fn inside(uv: vec2f) -> bool { return all(uv>vec2f(.001)) && all(uv<vec2f(.999)); }
fn eyeDepth(z: f32) -> f32 { return .45*260./(260.-z*(260.-.45)); }
fn mist(d: f32,y: f32) -> f32 { return 1.-exp(-max(0.,d-13.)*(.018+.018*exp(-max(0.,y+3.)*.17))); }
fn haze(y: f32) -> vec3f { return mix(vec3f(.039,.056,.105),vec3f(.023,.029,.065),sat((y+3.)*.06)); }
fn fresnel(f0: vec3f, v: f32) -> vec3f { let s=1.-sat(v);return f0+(1.-f0)*(s*s*s*s*s); }
`;
const fullscreen = /* wgsl */ `
struct Screen { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn triangle(@builtin(vertex_index) i: u32) -> Screen {
  let a=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return Screen(vec4f(a*vec2f(2,-2)+vec2f(-1,1),0,1),a);
}
`;
const sunVisibility = /* wgsl */ `
fn shadowCoord(p: vec3f) -> vec3f {
  let v=f.lightVP*vec4f(p,1);
  return vec3f(screenUV(v),v.z/v.w);
}
fn litSample(s: vec3f, bias: f32) -> f32 {
  if (!inside(s.xy) || s.z<=0. || s.z>=1.) { return 1.; }
  return textureSampleCompareLevel(sunMap,sunSampler,s.xy,s.z-bias);
}
`;
const geometry = /* wgsl */ `
struct Vertex {
  @location(0) corner: vec3f, @location(1) inset: vec3f, @location(2) n: vec3f,
  @location(3) centre: vec4f, @location(4) extents: vec4f,
  @location(5) color: vec4f, @location(6) detail: vec4f,
};
fn vertexWorld(i: Vertex) -> vec3f {
  let bevel=min(i.detail.x,min(i.extents.x,min(i.extents.y,i.extents.z))*.75);
  return i.centre.xyz+i.corner*i.extents.xyz+i.inset*bevel;
}
@vertex fn shadowVS(i: Vertex) -> @builtin(position) vec4f {
  return f.lightVP*vec4f(vertexWorld(i),1);
}
struct SceneVertex {
  @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) n: vec3f,
  @location(2) @interpolate(flat) color: vec4f, @location(3) @interpolate(flat) props: vec4f,
  @location(4) local: vec3f,
  @location(5) @interpolate(flat) pbr: vec4f,
  @location(6) @interpolate(flat) emission: vec3f,
  @location(7) @interpolate(flat) filmRange: vec3f,
};
@vertex fn sceneVS(i: Vertex) -> SceneVertex {
  let w=vertexWorld(i);
  return SceneVertex(f.vp*vec4f(w,1),w,i.n,i.color,vec4f(i.centre.w,i.extents.w,i.detail.yz),
    (w-i.centre.xyz)/i.extents.xyz,vec4f(-1),vec3f(0),vec3f(0));
}
// 76-byte static mesh vertex; 64-byte instance, matching assets-loader/tower-scene.
struct MeshVertex {
  @location(0) p: vec3f, @location(1) n: vec3f,
  @location(2) baseRough: vec4f, @location(3) emissionMetal: vec4f,
  @location(4) film: vec4f, @location(5) coat: f32,
  @location(6) centre: vec4f, @location(7) scale: vec4f,
  @location(8) rotation: vec4f, @location(9) tint: vec4f,
};
fn yaw(v: vec3f,r: vec2f) -> vec3f {
  return vec3f(r.x*v.x+r.y*v.z,v.y,r.x*v.z-r.y*v.x);
}
fn meshWorld(i: MeshVertex) -> vec3f {
  return i.centre.xyz+yaw(i.p*i.scale.xyz,i.rotation.xy);
}
@vertex fn meshShadowVS(i: MeshVertex) -> @builtin(position) vec4f {
  return f.lightVP*vec4f(meshWorld(i),1);
}
@vertex fn meshSceneVS(i: MeshVertex) -> SceneVertex {
  let w=meshWorld(i);
  // Inverse transpose for scaled slabs, walls and skyline masses. Normalize in the
  // fragment after interpolation so the original smooth/hard GLB normals survive.
  let n=yaw(i.n/i.scale.xyz,i.rotation.xy);
  return SceneVertex(f.vp*vec4f(w,1),w,n,vec4f(i.baseRough.rgb*i.tint.rgb,0),
    vec4f(i.centre.w,i.scale.w,i.rotation.zw),i.p,
    vec4f(i.baseRough.w,i.emissionMetal.w,i.coat,i.film.x),
    i.emissionMetal.rgb*i.tint.w*mix(vec3f(1),i.tint.rgb,.4),i.film.yzw);
}
// One palette per occupied seat. Outfits and bodies index the same matrices;
// the instance transform only adds a uniform scale and a 0/180-degree yaw.
@group(0) @binding(4) var<storage,read> rigBones: array<mat4x4f>;
struct CastVertex {
  @location(0) p: vec3f, @location(1) n: vec3f,
  @location(2) joints: vec4u, @location(3) weights: vec4f,
  @location(4) originFloor: vec4f, @location(5) placement: vec4f,
  @location(6) baseRough: vec4f, @location(7) rimKind: vec4f,
};
fn castSkin(i: CastVertex) -> mat4x4f {
  let j=i.joints+vec4u(u32(i.placement.z));
  return rigBones[j.x]*i.weights.x+rigBones[j.y]*i.weights.y+
         rigBones[j.z]*i.weights.z+rigBones[j.w]*i.weights.w;
}
fn castWorld(i: CastVertex,skin: mat4x4f) -> vec3f {
  let pos=(skin*vec4f(i.p,1)).xyz;
  return i.originFloor.xyz+pos*vec3f(i.placement.y,1,i.placement.y)*i.placement.x;
}
@vertex fn castShadowVS(i: CastVertex) -> @builtin(position) vec4f {
  return f.lightVP*vec4f(castWorld(i,castSkin(i)),1);
}
@vertex fn castSceneVS(i: CastVertex) -> SceneVertex {
  let skin=castSkin(i);
  let w=castWorld(i,skin);
  let n=(skin*vec4f(i.n,0)).xyz*vec3f(i.placement.y,1,i.placement.y);
  return SceneVertex(f.vp*vec4f(w,1),w,n,vec4f(i.baseRough.rgb,1.+i.placement.w),
    vec4f(i.originFloor.w,i.rimKind.w,0,0),i.p,vec4f(i.baseRough.w,0,0,0),i.rimKind.rgb,vec3f(0));
}
`;
export const sceneWGSL = frame + fullscreen + geometry + /* wgsl */ `
@group(0) @binding(1) var sunMap: texture_depth_2d;
@group(0) @binding(2) var sunSampler: sampler_comparison;
@group(0) @binding(3) var<storage,read> irradiance: array<vec4f>;
${sunVisibility}
struct GBuffer { @location(0) hdr: vec4f, @location(1) normalRough: vec4f };
const tau=6.2831853;
fn skylineFog(p: vec3f,c: vec3f) -> vec3f { return mix(c,haze(p.y),mist(distance(p,f.eyeTime.xyz),p.y)); }
fn sky(d: vec3f) -> vec3f {
  let h=sat(d.y+.09);
  let ca=vec2f(atan2(d.z,d.x)*4.,d.y*17.);
  let clouds=smoothstep(.53,.79,noise(ca+vec2f(f.eyeTime.w*.006,1.))*.70+noise(ca*2.11)*.30);
  let horizontal=pow(1.-sat(abs(d.y+.025)*2.5),5.);
  let up=mix(vec3f(.018,.028,.060),vec3f(.004,.007,.022),smoothstep(.02,.65,h));
  let moon=vec3f(-.26,.215,-.941);
  let m=dot(d,moon);
  let halo=exp(-max(1.-m,0.)*46.);
  let stars=floor(ca*vec2f(125,63));
  let star=(1.-smoothstep(.08,.31,length(fract(ca*vec2f(125,63))-.5)))*step(.995,rnd(stars));
  return up+horizontal*vec3f(.008,.011,.028)+vec3f(.012,.021,.043)*clouds*horizontal
    +vec3f(.051,.075,.15)*halo+vec3f(.72,.84,1.20)*smoothstep(.99946,.99964,m)
    +star*smoothstep(.01,.35,h)*(1.-clouds)*vec3f(.13,.19,.28);
}
@fragment fn skyFS(i: Screen) -> GBuffer {
  let d=normalize(world(i.uv,1.)-f.eyeTime.xyz);
  return GBuffer(vec4f(sky(d),1),vec4f(0));
}
fn probe(p: vec3f,n: vec3f,level: f32) -> vec3f {
  if(level<0.) { return vec3f(.06,.075,.112); }
  let q=clamp(vec3f(p.x/4.8+1.,(p.y-level*3.55-.48)*.5,p.z/2.55+1.),vec3f(0),vec3f(1.9999,.9999,1.9999));
  let cell=vec3i(q); let t=fract(q);
  var c=vec3f(0);
  for(var z=0;z<2;z++) { for(var y=0;y<2;y++){ for(var x=0;x<2;x++) {
    let offset=vec3i(x,y,z); let j=cell+offset;
    let idx=(i32(level)*18+j.x+j.y*3+j.z*6)*2;
    let w=mix(1.-t,t,vec3f(offset));
    let dir=irradiance[idx+1].xyz;
    c+=irradiance[idx].rgb*(.74+.59*dot(n,dir))*w.x*w.y*w.z;
  } } }
  return c;
}
fn softShadow(p: vec3f,n: vec3f,nl: f32) -> f32 {
  let s=shadowCoord(p+n*(.019+.025*(1.-nl)));
  let texel=1./vec2f(textureDimensions(sunMap));
  var light=0.; var count=0.;
  for(var y=-1;y<=1;y++) { for(var x=-1;x<=1;x++) {
    if(f.raster.z<1. && abs(x)+abs(y)>1) {continue;}
    let w=select(1.,2.,x==0 && y==0);
    light+=litSample(s+vec3f(vec2f(f32(x),f32(y))*texel*1.55,0),.00065)*w; count+=w;
  } }
  return light/count;
}
fn environment(r: vec3f,rough: f32) -> vec3f {
  // Analytically prefiltered sky, horizon and rectangular-light lobes.
  let horizon=exp(-abs(r.y)*(5.-rough*3.));
  let spread=mix(88.,4.5,rough);
  let panel=pow(sat(dot(r,normalize(vec3f(-.48,.79,.4)))),spread);
  let city=pow(sat(dot(r,normalize(vec3f(.63,.22,-.74)))),spread*.34);
  return vec3f(.034,.049,.092)*(.63+.37*r.y)+vec3f(.083,.115,.21)*horizon
    +vec3f(.51,.67,.94)*panel+vec3f(.32,.11,.24)*city;
}
fn film(cosine: f32,thickness: f32,ior: f32) -> vec3f {
  // Round-trip optical path across a dielectric film, sampled in R/G/B bands.
  let cosRefracted=sqrt(max(0.,1.-(1.-cosine*cosine)/(ior*ior)));
  let path=2.*ior*thickness*cosRefracted;
  return .21+.79*(.5+.5*cos(tau*path/vec3f(650,530,460)+vec3f(.06,.1,.14)));
}
fn windowGrid(p: vec2f,seed: f32,footprint: vec2f) -> vec3f {
  let q=p/vec2f(.67,.84)+vec2f(seed*.37,0); let id=floor(q);
  let w=abs(fract(q)-.5);
  let masks=1.-smoothstep(vec2f(.27,.22)-footprint,vec2f(.27,.22)+footprint,w);
  let k=rnd(id+seed*17.);
  let warm=vec3f(.95,.53,.27); let cold=vec3f(.27,.53,.88);
  let c=mix(warm,cold,smoothstep(.51,.94,k));
  return c*masks.x*masks.y*step(.54,k)*(.18+.92*rnd(id*1.19+seed));
}
@fragment fn sceneFS(i: SceneVertex) -> GBuffer {
  let kind=i32(i.props.y+.5); let authored=i.pbr.x>=0.;
  let gn=normalize(i.n); let v=normalize(f.eyeTime.xyz-i.w);
  let nL=sat(dot(gn,f.sunLevels.xyz));
  let side=select(i.w.xy,i.w.zy,abs(gn.x)>.5);
  let footprint=clamp(fwidth(side)*1.28,vec2f(.014),vec2f(.23));
  let fade=1.-smoothstep(.015,.081,max(length(dpdx(i.w)),length(dpdy(i.w))));
  if(kind==8) {
    let windows=windowGrid(side,i.props.w,footprint)*sat(1.-abs(gn.y)*3.);
    let sill=.73+.27*smoothstep(.04,.13,abs(fract(side.y/.84)-.5));
    let color=i.color.rgb*(.47+.70*nL)*sill+windows*(.51-i.props.z*.095);
    return GBuffer(vec4f(skylineFog(i.w,color),1),vec4f(gn,.94));
  }
  if(kind==12) {
    // Near-city windows are real emissive GLB slots. Use the same aerial perspective
    // as the cheaper far ring, without spending the office shadow/probe work here.
    let color=i.color.rgb*(.52+.84*nL)+i.emission;
    return GBuffer(vec4f(skylineFog(i.w,color),1),vec4f(gn,.94));
  }
  if(kind==11) {
    let p=i.w.xz; let streets=1.-smoothstep(.21,.55,min(abs(fract(p.x/9.)-.5),abs(fract(p.y/8.)-.5))*8.);
    let power=pow(noise(p*.18),2.);
    let c=i.color.rgb*(.47+.75*power)+streets*power*vec3f(.12,.057,.03);
    return GBuffer(vec4f(skylineFog(i.w,c),1),vec4f(gn,.95));
  }
  let tri=select(side,i.w.xz,abs(gn.y)>.5);
  let grain=noise(tri*21.+i.props.zz)-.5;
  let veins=sin(tri.x*2.6+tri.y*3.25+noise(tri*1.72)*3.9+noise(tri*.59)*5.);
  let marbling=smoothstep(.925,.998,abs(veins))*noise(tri*.88);
  var base=i.color.rgb*(1.+grain*.15);
  var rough=.63+grain*.14; var metal=.12;
  var detail=.032;
  switch kind {
    case 1: {
      rough=.113+grain*.040+marbling*.048;metal=.60;detail=.009;
      let seam=min(abs(fract(i.w.x*.455)-.5),abs(fract(i.w.z*.49)-.5));
      base=base*(1.-.63*(1.-smoothstep(.002,.009,seam)))+marbling*vec3f(.025,.029,.048);
    }
    case 2: {rough=.245+grain*.08;metal=.88;detail=.027;}
    case 3: {rough=.34+grain*.13;metal=.79;detail=.036;}
    case 4: {rough=.82+grain*.08;metal=.0;detail=.078;}
    case 5: {
      rough=.41+grain*.11;metal=.04;detail=.048;
      base*=.74+.35*noise(tri*vec2f(1.1,32.))+.15*sin(tri.y*87.+noise(tri*2.)*3.);
    }
    case 6: { rough=.29;metal=.0;detail=.005; }
    case 7: { rough=.25;metal=.1;detail=.004; }
    case 9: { rough=.255+i.props.z*.075;metal=.55;detail=.010; }
    case 10: {rough=.57;metal=.0;detail=.018;}
    default: {}
  }
  if(authored) {
    rough=clamp(i.pbr.x,.085,1.);metal=clamp(i.pbr.y,0.,1.);
    detail=select(.013,.006,kind==1||kind==7);
    if(kind==1) {
      // Tiles and seams are geometry on the slab. Keep the old subtle stone veins,
      // not the greybox's procedural tile grid which would double the authored seams.
      base=i.color.rgb*(1.+grain*.08)+marbling*vec3f(.016,.021,.031);
      rough=mix(rough,.115,i.pbr.z*.85);
    }
  }
  let micro=noise(tri*17.+i.props.zz+vec2f(.273,.563))-.5;
  let tangent=normalize(cross(select(vec3f(0,1,0),vec3f(0,0,1),abs(gn.y)>.88),gn));
  let n=normalize(gn+(tangent*grain+cross(gn,tangent)*micro)*detail*fade*5.);
  let nl=sat(dot(n,f.sunLevels.xyz)); let nv=max(.001,sat(dot(n,v)));
  let halfVec=normalize(v+f.sunLevels.xyz);
  let nh=sat(dot(n,halfVec)); let vh=sat(dot(v,halfVec));
  var f0=mix(vec3f(.04),base,metal);
  if(kind==1) { f0=max(f0,vec3f(.055,.069,.087)); }
  let filmWeight=select(select(0.,1.,kind==2),i.pbr.w,authored);
  var interference=vec3f(0.);
  if(filmWeight>.0) {
    let shimmer=noise(tri*.57+i.props.zz);
    let thickness=select(302.+130.*shimmer,mix(i.filmRange.x,i.filmRange.y,shimmer),authored);
    interference=film(nv,thickness,select(1.43,i.filmRange.z,authored));
    f0=mix(f0,mix(vec3f(luminance(interference)),interference,.72),.51*filmWeight);
  }
  let F=fresnel(f0,vh);
  let a2=pow(rough,4.);let denom=nh*nh*(a2-1.)+1.;
  let D=a2/max(.001,3.14159265*denom*denom);
  let k=(rough+1.)*(rough+1.)*.125;
  let G=(nl/(nl*(1.-k)+k))*(nv/(nv*(1.-k)+k));
  let diffuse=(1.-F)*(1.-metal)*base*.31831;
  let spec=F*D*G/max(.002,4.*nv*nl);
  let shadow=softShadow(i.w,gn,nL);
  let direct=(diffuse+spec)*nl*shadow*vec3f(.86,1.13,1.73);
  let ambient=probe(i.w,n,i.props.x)+vec3f(.061,.081,.132)*(.57+.43*n.y);
  let rim=fresnel(f0,nv);
  var c=direct+base*ambient*(1.-metal*.66)+rim*environment(reflect(-v,n),rough);
  // Wrapped transmission for very thin lit fabric/skin silhouettes, not a full SSS volume.
  if(kind==4||kind==10) {c+=base*vec3f(.09,.029,.016)*pow(sat(dot(-gn,f.sunLevels.xyz)),2.)*(1.-nv);}
  c+=interference*filmWeight*(.012+.032*pow(1.-nv,3.));
  if(authored && i.pbr.z>.0) {c+=i.pbr.z*fresnel(vec3f(.04),nv)*environment(reflect(-v,n),.16)*.36;}
  var em=select(i.color.rgb*i.color.a,i.emission,authored);
  // Cast instances mark authored color.a as 1 + hover/selection. Preserve the
  // same probes, sun, occlusion, transmission and g-buffer as the furniture.
  if(authored && i.color.a>=1.) {
    let highlight=i.color.a-1.;
    em*=.12*highlight+(.24+highlight*.78)*pow(1.-nv,2.);
  }
  if(authored && kind==7) { em*=1.+.055*cos(i.props.w*.91+f.eyeTime.w*.55); }
  if(!authored && kind==7) {
    let uv=i.local.xy*.5+.5;
    let header=smoothstep(.78,.88,uv.y)*.59;
    let row=floor(uv.y*19.); let end=.31+rnd(vec2f(row,i.props.w))*.60;
    let ink=(1.-smoothstep(end-.025,end+.025,uv.x))*smoothstep(.24,.4,fract(uv.y*19.))*.38;
    let col=select(.10+header+ink,.75,uv.x<.056);
    let face=sat(gn.z*i.props.z);
    em*=col*face*(.95+.05*cos(row*.12+f.eyeTime.w*.55));
  }
  if(i.props.x<0.) {c=skylineFog(i.w,c+em);em=vec3f(0);}
  return GBuffer(vec4f(c+em,1),vec4f(n,select(rough,-rough,kind==1 && gn.y>.6 && (!authored||i.pbr.z>.0))));
}
`;

const samples = /* wgsl */ `
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var depth: texture_depth_2d;
fn depthAt(uv: vec2f) -> f32 {
  let dims=vec2i(textureDimensions(depth));
  return textureLoad(depth,clamp(vec2i(uv*vec2f(dims)),vec2i(0),dims-1),0);
}
`;
export const screenWGSL = frame + fullscreen + samples + /* wgsl */ `
@group(0) @binding(3) var geom: texture_2d<f32>;
@group(0) @binding(4) var scene: texture_2d<f32>;
fn normalAt(uv: vec2f) -> vec4f {
  let dims=vec2i(textureDimensions(geom));
  return textureLoad(geom,clamp(vec2i(uv*vec2f(dims)),vec2i(0),dims-1),0);
}
struct Indirect { @location(0) giAO: vec4f, @location(1) reflection: vec4f };
fn contact(uv: vec2f,p: vec3f,n: vec3f,d: f32) -> vec4f {
  let steps=i32(f.effects.x);
  let radius=clamp(1.15/d,.004,.092);
  let angle=rnd(floor(uv*vec2f(1321,893)))*6.2831853;
  var obstruction=0.; var energy=vec3f(0);
  for(var s=0;s<steps;s++) {
    let wave=angle+f32(s)*2.3999632;
    let r=(f32(s)+.7)/f32(steps);
    let q=uv+vec2f(cos(wave)/f.raster.w,sin(wave))*radius*r;
    if(!inside(q)) {continue;}
    let sampleDepth=depthAt(q);
    if(sampleDepth>=1.) {continue;}
    let delta=world(q,sampleDepth)-p;
    let len=length(delta); let dir=delta/max(.001,len);
    let facing=sat((dot(n,dir)-.08)*1.28);
    let near=1.-smoothstep(.04,1.65,len);
    obstruction+=facing*near;
    let sampleNormal=normalAt(q).xyz;
    let outgoing=.32+.68*sat(dot(sampleNormal,-dir));
    energy+=min(textureSampleLevel(scene,linearSampler,q,0).rgb,vec3f(2.5))*facing*outgoing*near;
  }
  return vec4f(energy*(1.21/f32(steps)),clamp(1.-obstruction*2.45/f32(steps),.42,1.));
}
fn trace(uv: vec2f,p: vec3f,n: vec3f,rough: f32) -> vec4f {
  let steps=i32(f.effects.y);
  if(steps==0) {return vec4f(0);}
  let r=reflect(normalize(p-f.eyeTime.xyz),n);
  if(r.y<.018) {return vec4f(0);}
  let origin=p+n*.052+r*.045;
  let start=.095; var prev=start;
  var previousDifference=-1.;
  for(var j=0;j<steps;j++) {
    let t=pow((f32(j)+1.)/f32(steps),1.62)*12.+start;
    let clip=f.vp*vec4f(origin+r*t,1);
    if(clip.w<=.45){break;}
    let q=screenUV(clip);
    if(!inside(q)){break;}
    let dz=depthAt(q);let diff=clip.w-eyeDepth(dz);
    if(diff>0. && previousDifference<=0. && dz<1.) {
      var lo=prev; var hi=t;
      for(var k=0;k<5;k++) {
        let m=(lo+hi)*.5;
        let c=f.vp*vec4f(origin+r*m,1);let u=screenUV(c);
        if(c.w>eyeDepth(depthAt(u))) {hi=m;}else{lo=m;}
      }
      let c=f.vp*vec4f(origin+r*hi,1);let u=screenUV(c);let hit=depthAt(u);
      let hn=normalAt(u);
      if(hit<1. && c.w-eyeDepth(hit)<.24+hi*.016 && hn.w>=0. && dot(hn.xyz,-r)>.025 && distance(u,uv)>.003) {
        let border=min(min(u.x,1.-u.x),min(u.y,1.-u.y));
        let coverage=smoothstep(.006,.067,border)*(1.-smoothstep(6.,12.,hi));
        let spread=(rough*.024*sqrt(hi)+.0006)*vec2f(1./f.raster.w,1.);
        let col=textureSampleLevel(scene,linearSampler,u,0).rgb*.52
          +(textureSampleLevel(scene,linearSampler,u+spread,0).rgb+textureSampleLevel(scene,linearSampler,u-spread,0).rgb)*.24;
        return vec4f(col*coverage,coverage);
      }
    }
    previousDifference=diff;prev=t;
  }
  return vec4f(0);
}
@fragment fn indirectFS(i: Screen) -> Indirect {
  let z=depthAt(i.uv); let g=normalAt(i.uv);
  if(z>=1.||dot(g.xyz,g.xyz)<.4) {return Indirect(vec4f(0,0,0,1),vec4f(0));}
  let p=world(i.uv,z); let n=normalize(g.xyz);
  if(abs(p.x)>6.62 || abs(p.z)>3.91 || p.y<-.23 || p.y>f.sunLevels.w*3.55+2.1) {
    return Indirect(vec4f(0,0,0,1),vec4f(0));
  }
  var reflection=vec4f(0);
  if(g.w<0.) {reflection=trace(i.uv,p,n,-g.w);}
  return Indirect(contact(i.uv,p,n,eyeDepth(z)),reflection);
}
`;

const medium = /* wgsl */ `
fn shaftDensity(p: vec3f) -> f32 {
  let localY=fract(p.y/3.55)*3.55;
  let perFloor=smoothstep(.21,.60,localY)*(1.-smoothstep(2.87,3.36,localY));
  let bounds=(1.-smoothstep(4.8,6.64,abs(p.x)))*(1.-smoothstep(2.93,4.13,abs(p.z)));
  return perFloor*bounds*smoothstep(-.06,.3,p.y)*(1.-smoothstep(f.sunLevels.w*3.55+.12,f.sunLevels.w*3.55+1.4,p.y));
}
`;
export const volumeWGSL = frame + fullscreen + samples + medium + /* wgsl */ `
@group(0) @binding(3) var sunMap: texture_depth_2d;
@group(0) @binding(4) var sunSampler: sampler_comparison;
${sunVisibility}
@fragment fn volumeFS(i: Screen) -> @location(0) vec4f {
  let eye=f.eyeTime.xyz;let end=world(i.uv,depthAt(i.uv));
  let view=end-eye;let ray=view/max(.001,length(view));
  let inv=select(vec3f(-1),vec3f(1),ray>=vec3f(0))/max(abs(ray),vec3f(.0001));
  let a=(vec3f(-6.64,0,-4.15)-eye)*inv;
  let b=(vec3f(6.64,f.sunLevels.w*3.55+.95,4.15)-eye)*inv;
  let front=min(a,b);let back=max(a,b);
  let lo=max(0.,max(max(front.x,front.y),front.z));let hi=min(length(view),min(min(back.x,back.y),back.z));
  if(hi<=lo){return vec4f(0);}
  let N=i32(f.effects.z);let ds=(hi-lo)/f32(N);
  let beam=dot(ray,f.sunLevels.xyz);
  // HG phase, integrated in a bounded room medium; shadow map defines shafts.
  let g=.36;let phase=(1.-g*g)/pow(1.+g*g-2.*g*beam,1.5);
  let jitter=.20+.60*rnd(floor(i.p.xy));
  var sum=vec3f(0);var transmission=1.;
  for(var j=0;j<N;j++) {
    let p=eye+ray*(lo+(f32(j)+jitter)*ds);
    let density=shaftDensity(p)*(.72+.28*noise(p.xz*.39+p.y*.59+f.eyeTime.w*.019));
    let shadow=litSample(shadowCoord(p),.00031);
    let extinction=exp(-density*ds*.072);
    sum+=transmission*(1.-extinction)*vec3f(.19,.27,.44)*shadow*phase*1.10;
    transmission*=extinction;
  }
  return vec4f(sum,1.-transmission);
}
`;

export const finishWGSL = frame + fullscreen + samples + /* wgsl */ `
@group(0) @binding(3) var source: texture_2d<f32>;
@group(0) @binding(4) var aux1: texture_2d<f32>;
@group(0) @binding(5) var aux2: texture_2d<f32>;
@group(0) @binding(6) var aux3: texture_2d<f32>;
@group(0) @binding(7) var aux4: texture_2d<f32>;
fn tex(t: texture_2d<f32>,u: vec2f) -> vec4f {return textureSampleLevel(t,linearSampler,u,0.);}
@fragment fn composeFS(i: Screen) -> @location(0) vec4f {
  let uv=i.uv;let z=depthAt(uv);let p=world(uv,z);
  let size=vec2f(textureDimensions(aux1));let sub=fract(uv*size-.5);
  var gi=vec4f(0);var vol=vec4f(0);var weight=0.;
  let d=eyeDepth(z);
  // Bilaterally upsample the half-res effects across silhouette/contact edges.
  for(var y=0;y<2;y++) {for(var x=0;x<2;x++) {
    let k=vec2f(f32(x),f32(y));let q=uv+(k-sub)/size;
    let w=mix(1.-sub,sub,k);
    let dz=abs(eyeDepth(depthAt(q))-d);
    let e=w.x*w.y/(1.+dz*dz*4.);
    weight+=e;gi+=tex(aux1,q)*e;vol+=tex(aux3,q)*e;
  }}
  if(weight<.0001) {gi=vec4f(0,0,0,1);vol=vec4f(0);} else {gi/=weight;vol/=weight;}
  let c=tex(source,uv).rgb;
  let layer=textureLoad(aux4,vec2i(i.p.xy),0);
  var out=c*mix(gi.a,1.,smoothstep(.28,1.7,luminance(c)))+gi.rgb;
  if(z<1. && layer.w<0.) {
    let refl=tex(aux2,uv);
    let nv=sat(dot(normalize(f.eyeTime.xyz-p),normalize(layer.xyz)));
    let f0=.11+.89*pow(1.-nv,5.);
    out=out*(1.-refl.a*.28)+refl.rgb*(.48+f0*1.27);
  }
  return vec4f(out*(1.-vol.a*.34)+vol.rgb,1);
}
fn glow(c: vec3f) -> vec3f {
  let n=max(c.r,max(c.g,c.b));let soft=clamp(n-.45,0.,.64);
  return c*max(soft*soft*.77,n-.76)/max(.001,n);
}
@fragment fn bloomExtractFS(i: Screen) -> @location(0) vec4f {
  let d=1./vec2f(textureDimensions(source));
  let a=glow(tex(source,i.uv+d*vec2f(.92,.92)).rgb);
  let b=glow(tex(source,i.uv+d*vec2f(-.92,.92)).rgb);
  let c=glow(tex(source,i.uv+d*vec2f(.92,-.92)).rgb);
  let e=glow(tex(source,i.uv-d*.92).rgb);
  return vec4f((a+b+c+e)*.25,1);
}
fn blur(uv:vec2f, axis:vec2f)->vec4f {
  let d=axis/vec2f(textureDimensions(source));
  return tex(source,uv)*.227027+(tex(source,uv+d*1.384615)+tex(source,uv-d*1.384615))*.316216
    +(tex(source,uv+d*3.230769)+tex(source,uv-d*3.230769))*.070270;
}
@fragment fn bloomX(i: Screen) -> @location(0) vec4f {return blur(i.uv,vec2f(1,0));}
@fragment fn bloomY(i: Screen) -> @location(0) vec4f {return blur(i.uv,vec2f(0,1));}
fn coc(d: f32) -> f32 {return clamp((d-f.lens.x)/max(d,.45)*1.14,-1.,1.)*f.lens.y;}
fn lensColor(u: vec2f) -> vec3f {return tex(source,u).rgb+tex(aux1,u).rgb*.36;}
@fragment fn bokehFS(i: Screen) -> @location(0) vec4f {
  let uv=i.uv;let distance=eyeDepth(depthAt(uv));let c=coc(distance);
  let center=lensColor(uv);
  if(f.lens.y<.001 || abs(c)<.45){ return vec4f(center,1); }
  let N=i32(f.effects.w);
  let inv=1./vec2f(textureDimensions(source));
  var sum=center;var total=1.;
  for(var j=0;j<N;j++) {
    let a=f32(j)*2.3999632;
    // Aperture polygon mapped to a Vogel disk; highlights produce literal bokeh.
    let blade=.8660254/cos(a-1.047198*floor(a/1.047198)-.523599);
    let radius=sqrt((f32(j)+.5)/f32(N))*abs(c)*blade;
    let q=uv+vec2f(cos(a),sin(a))*radius*inv;
    let d=eyeDepth(depthAt(q));let sampleC=coc(d);
    let cover=smoothstep(radius-.9,radius+.9,abs(sampleC));
    let nearReject=select(1.,smoothstep(.30,1.,abs(sampleC)),d<distance*.96);
    let farReject=select(1.,.08,d>distance*1.06 && c<0.);
    let rgb=lensColor(q);
    let w=cover*nearReject*farReject*(1.+.17*min(4.,luminance(rgb)));
    sum+=rgb*w;total+=w;
  }
  return vec4f(sum/total,1);
}
fn aces(x:vec3f)->vec3f {
  // Fitted ACES SDR transform (Narkowicz curve), followed by the SDR transfer.
  return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),vec3f(0),vec3f(1));
}
fn srgb(x: vec3f) -> vec3f {return select(12.92*x,1.055*pow(x,vec3f(1./2.4))-.055,x>vec3f(.0031308));}
fn resolveColor(uv:vec2f)->vec3f {
  if(f.presentation.z==0.) {return tex(source,uv).rgb;}
  // Four taps in the display-pixel footprint, in linear HDR before tone mapping.
  let q=f.presentation.xy*.25;
  return (tex(source,uv+q).rgb+tex(source,uv-q).rgb+
    tex(source,uv+vec2f(q.x,-q.y)).rgb+tex(source,uv+vec2f(-q.x,q.y)).rgb)*.25;
}
@fragment fn filmFS(i: Screen) -> @location(0) vec4f {
  let uv=i.uv;let t=f.presentation.xy;
  var color=resolveColor(uv);
  if(f.lens.z>0.) {
    let z=depthAt(uv);let d=eyeDepth(z);
    let previous=f.previousVP*vec4f(world(uv,z),1);
    if(previous.w>.45){
      let vel=clamp((screenUV(previous)-uv)*f.lens.z,vec2f(-.028),vec2f(.028));
      if(length(vel/t)>.47){
        var total=1.;
        for(var j=1;j<=6;j++){
          let a=(f32(j)-3.5)/3.5;let q=uv+vel*a;
          let difference=abs(eyeDepth(depthAt(q))-d);
          let w=(1.-abs(a)*.57)/(1.+difference*difference*.8);
          total+=w;color+=resolveColor(q)*w;
        }
        color/=total;
      }
    }
  }
  let offset=(uv-.5)*vec2f(.88,1);let vignette=1.-.28*smoothstep(.14,.61,dot(offset,offset));
  let dither=(rnd(i.p.xy)-.5)/255.;
  return vec4f(clamp(srgb(aces(max(vec3f(0),color*vignette*f.lens.w)))+dither,vec3f(0),vec3f(1)),1);
}
`;

export const dustWGSL = frame + medium + /* wgsl */ `
@group(0) @binding(1) var<storage,read_write> particles: array<vec4f>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var sunMap: texture_depth_2d;
@group(0) @binding(4) var sunSampler: sampler_comparison;
${sunVisibility}
@compute @workgroup_size(64) fn advect(@builtin(global_invocation_id) gid: vec3u) {
  if(gid.x>=arrayLength(&particles)) {return;}
  let id=f32(gid.x%512u);let level=f32(gid.x/512u);
  let t=f.eyeTime.w;
  let px=rnd(vec2f(id,3));let py=rnd(vec2f(id,5));let pz=rnd(vec2f(id,7));
  let x=(fract(px+t*(.006+py*.005))-.5)*12.30;
  let y=fract(py+t*.019+sin(t*.73+pz*8.)*.029)*2.81+.40+level*3.55;
  let z=(pz-.5)*6.97+.24*sin(t*.63+px*13.);
  particles[gid.x]=vec4f(x,y,z,rnd(vec2f(id,9)));
}
struct ParticleVertex { @builtin(position) p: vec4f, @location(0) corner: vec2f, @location(1) @interpolate(flat) particle: vec4f };
// Kept read-only for the vertex stage, separate from the compute write binding.
@group(0) @binding(5) var<storage,read> dust: array<vec4f>;
@vertex fn dustVS(@builtin(vertex_index) vid: u32,@builtin(instance_index) iid: u32) -> ParticleVertex {
  let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
  let c=corners[vid];let p=dust[iid];var clip=f.vp*vec4f(p.xyz,1);
  let size=max(1.05,(1.+p.w)*32./max(.4,clip.w));
  let offset=c*size*clip.w*2./f.raster.xy;
  return ParticleVertex(vec4f(clip.xy+offset,clip.zw),c,p);
}
@fragment fn dustFS(i: ParticleVertex) -> @location(0) vec4f {
  let sceneZ=textureLoad(depth,vec2i(i.p.xy),0);
  if(i.p.z>=sceneZ){discard;}
  let r=dot(i.corner,i.corner);let p=i.particle;
  let intensity=litSample(shadowCoord(p.xyz),.00032)*shaftDensity(p.xyz);
  let weight=pow(sat(1.-r),2.)*(.11+.19*p.w)*intensity;
  return vec4f(vec3f(.61,.79,1.18)*weight,0);
}
`;
