import { readFileSync } from 'node:fs';
import { model, chamferLoft, profileYZ, corners } from './geometry-kit.mjs';

function floor() {
  const m=model(), {add,B,A}=m;
  const text=readFileSync(new URL('./floor-slab.forma',import.meta.url),'utf8');
  add('Obsidian',text.match(/^slab = (.+)$/m)[1]);
  // Six by four finite walk tiles. No strips project above the walking datum.
  for(let j=0;j<4;j++) for(let i=0;i<6;i++) {
    let x=(i-2.5)*1.94, y=(j-1.5)*1.68;
    B(['StoneCool','Obsidian','StoneWarm','Obsidian'][(i+3*j)%4],1.927,1.667,.021,x,y,-.0105);
  }
  for(let s of [-1,1]) {
    B('Bronze',11.61,.016,.011,0,s*3.369,-.012);
    B('Bronze',.016,6.69,.011,s*5.83,0,-.012);
  }
  const outline=corners(11.982,6.982,.052);
  for(let i=0;i<outline.length;i++) {
    const a=outline[i], b=outline[(i+1)%outline.length], mid=a.map((x,k)=>(x+b[k])/2);
    // Slightly proud of the vertical fascia, but inside the nominal slab footprint.
    A(i%2?'FilmViolet':'FilmTeal',[...a,-.10],[...b,-.10],.012,.018);
    A('Gunmetal',[...a,-.217],[...b,-.217],.010,.018);
    for(let side of [-1,1]) {
      const p=mid.map((x,k)=>x+(b[k]-a[k])*.18*side);
      if(i%2===0) {
        const sideWall=i===2||i===6;
        B('Bronze',.045,.015,.029,p[0],p[1],-.1455,.002,0,0,sideWall?90:0);
      }
    }
  }
  return m;
}

function wall() {
  const m=model(), {B}=m;
  // Empty glazing aperture by design; use as back/side walls, never the cutaway face.
  B('Obsidian',2.99,.20,.59,0,0,.295,.024);
  B('Gunmetal',2.97,.235,.08,0,-.005,.58,.012);
  B('Obsidian',2.99,.24,.29,0,0,2.655,.023);
  B('Blackened',2.93,.235,.068,0,0,.034,.009);
  for(let s of [-1,1]) {
    B('Obsidian',.224,.23,2.73,s*1.37,0,1.383,.03);
    B('FilmViolet',.035,.045,1.93,s*1.247,-.102,1.585,.006);
    B('Gunmetal',.047,.08,1.97,s*.49,.048,1.566,.006);
  }
  for(let x of [-.99,-.66,-.33,0,.33,.66,.99]) {
    B('StoneCool',.30,.038,.41,x,-.112,.315,.009);
    B('Blackened',.22,.009,.023,x,-.133,.209);
  }
  B('FilmTeal',2.50,.02,.027,0,-.127,2.522,.004);
  B('SignalBlue',2.35,.012,.010,0,-.140,2.507);
  return m;
}

function core() {
  const m=model(), {B,A,add}=m;
  B('Obsidian',1.64,.82,2.79,-.71,.16,1.395,.035);
  B('Gunmetal',1.45,.08,2.34,-.71,-.291,1.175,.024);
  B('Blackened',1.36,.085,2.17,-.71,-.34,1.114,.014);
  for(let s of [-1,1]) {
    B('StoneCool',.627,.044,2.13,-.71+s*.318,-.39,1.105,.017);
    B('Gunmetal',.008,.008,2.03,-.71+s*.069,-.414,1.105);
    B('FilmViolet',.064,.055,2.28,-.71+s*.681,-.39,1.185,.009);
  }
  B('FilmTeal',1.35,.051,.052,-.71,-.39,2.301,.008);
  B('Bronze',1.34,.09,.02,-.71,-.397,.025,.003);
  B('Blackened',.43,.052,.141,-.71,-.283,2.53,.019);
  for(let i=0;i<5;i++) B(i===3?'SignalAmber':'SignalBlue',.032,.012,.035,-.815+i*.053,-.313,2.53,.003);
  B('Gunmetal',.1,.043,.25,-.032,-.284,1.03,.011);
  for(let z of [1,1.065]) B('SignalBlue',.031,.009,.028,-.032,-.31,z,.004);
  // Exposed stair: shallow approach at -Y, an upper landing to the rear.
  const y0=-1.38, rise=.171, run=.182, steps=15;
  for(let i=0;i<steps;i++) {
    const y=y0+i*run,z=(i+1)*rise;
    B('Blackened',1.06,run+.001,rise,.76,y,z-rise/2);
    B('Gunmetal',1.135,.188,.031,.76,y,z-.01);
    B(i%3?'FilmViolet':'FilmTeal',1.05,.015,.016,.76,y-.092,z-.008);
  }
  add('Gunmetal',profileYZ([[y0-.08,.018],[y0+(steps-1)*run-.10,2.52],[1.60,2.52],[1.60,2.38],[y0-.08,-.0]],1.27,1.36));
  B('Obsidian',1.135,.43,.196,.76,1.46,2.48,.016);
  for(let x of [.205,1.313]) {
    for(let i of [0,3,6,9,12,14]) B('Gunmetal',.038,.039,.56,x,y0+i*run,(i+1)*rise+.27);
    A('FilmViolet',[x,y0,.716],[x,y0+14*run,3.11],.044,.047,.008);
    A('Gunmetal',[x,y0,.473],[x,y0+14*run,2.867],.023,.025);
    A('FilmViolet',[x,y0+14*run,3.11],[x,1.61,3.11],.041,.042,.006);
    B('Gunmetal',.036,.037,.55,x,1.61,2.838);
  }
  return m;
}

function rack() {
  const m=model(), {B}=m;
  B('Blackened',.66,.78,.116,0,0,.058,.015);
  B('Obsidian',.68,.811,.11,0,0,2.003,.018);
  B('Blackened',.65,.055,1.91,0,.364,1.03,.009);
  for(let x of [-.306,.306]) {
    B('Obsidian',.069,.76,1.93,x,0,1.025,.012);
    B('Gunmetal',.061,.054,1.908,x,-.39,1.032,.007);
    B('FilmViolet',.011,.012,1.81,x,-.422,1.04);
  }
  for(let i=0;i<11;i++) {
    let z=.202+i*.161;
    B(i%3?'Gunmetal':'Blackened',.552,.59,.144,0,-.025,z,.003);
    B('Blackened',.46,.025,.096,-.013,-.335,z);
    for(let j of [-1,0,1]) B('Gunmetal',.299,.012,.008,-.043,-.352,z+j*.021);
    B(i===5?'SignalAmber':'SignalBlue',.028,.014,.009,.179,-.355,z+.013);
    B(i%4?'CityBlue':'SignalAmber',.015,.014,.009,.222,-.355,z+.013);
    if(i%3===0) B('Titanium',.034,.019,.073,-.247,-.348,z);
  }
  return m;
}

function ceiling() {
  const m=model(), {B,C}=m;
  for(let x of [-.57,.57]) {
    B('Gunmetal',.16,.15,.025,x,0,-.0125,.005);
    C('Titanium',.018,.222,x,0,-.131,12);
  }
  B('Obsidian',1.55,.245,.09,0,0,-.246,.024);
  for(let y of [-.066,.066]) {
    B('FilmViolet',1.47,.028,.043,0,y*1.65,-.265,.006);
    B('Diffuser',1.37,.092,.025,0,y,-.29,.005);
  }
  return m;
}

function skyline(variant) {
  const m=model(), {B,C,add}=m;
  const A=variant==='a';
  const w=A?3.10:4.6,d=A?2.55:3.15,h=A?10.8:6.6;
  add('GlassDark',chamferLoft([[0,w+.11,d+.10,.18],[.34,w,d,.24],[h-.26,w,d,.23],[h,w-.13,d-.13,.23]]));
  B('Obsidian',w*.76,d*.84,A?1.65:.90,0,.04,h+(A?.78:.39),.08);
  B('Gunmetal',w*.56,d*.63,A?.7:.43,0,-.02,h+(A?1.77:.94),.065);
  if(A) {
    C('Titanium',.051,1.37,-.12,.12,13.075,10);
    C('SignalAmber',.069,.13,-.12,.12,13.75,10);
    C('Gunmetal',.032,.88,.47,.16,12.84,8);
  } else {
    for(let x of [-.65,.65]) {
      B('Gunmetal',.67,.43,.23,x,-.03,7.85,.026);
      for(let j=-1;j<=1;j++) B('Blackened',.54,.04,.015,x,j*.095-.03,7.974);
    }
  }
  // Visible on both axes; hash variation is deterministic, not random per rebuild.
  const rows=A?15:9, cols=A?5:6, depthCols=A?3:4;
  for(let s of [-1,1]) {
    for(let i=0;i<=cols;i++) {
      const x=(i-cols/2)*(w-.53)/cols;
      if(A) B('Gunmetal',.062,.079,h-.52,x,s*d/2,h/2);
    }
    for(let j=0;j<rows;j++) {
      const z=.60+j*(h-1.15)/rows;
      if(!A) B('Gunmetal',w-.27,.07,.074,0,s*d/2,z+.24);
      for(let i=0;i<cols;i++) {
        const key=(i*13+j*19+s*5+82)%31;
        if(key>(A?12:15)) B(key%6<2?'CityAmber':'CityBlue',(w-.67)/cols*(A?.56:.78),.018,A?.19:.145,(i-(cols-1)/2)*(w-.53)/cols,s*(d/2+.015),z);
      }
      for(let i=0;i<depthCols;i++) {
        const key=(i*17+j*13+s*8+42)%29;
        if(key>13) B(key%5===0?'CityAmber':'CityBlue',.019,(d-.64)/depthCols*.62,A?.21:.15,s*(w/2+.014),(i-(depthCols-1)/2)*(d-.60)/depthCols,z);
      }
    }
  }
  return m;
}

export const architecture={
  'floor-slab':floor,'wall-panel':wall,'elevator-core':core,'server-rack':rack,
  'ceiling-light':ceiling,'skyline-block-a':()=>skyline('a'),'skyline-block-b':()=>skyline('b'),
};
