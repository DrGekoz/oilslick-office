import { model, loft, mv, rot, scale, revolve, torus } from './geometry-kit.mjs';

function planter() {
  const m=model(), {C,add}=m;
  const body=revolve([[0,.017],[.171,.017],[.185,.063],[.216,.314],[.229,.345],[.225,.375],[0,.375]],20);
  const bore=revolve([[0,.031],[.144,.031],[.169,.070],[.202,.345],[.203,.393],[0,.393]],21);
  add('Obsidian',`${body} | cut(${bore})`,true);
  C('Gunmetal',.173,.040,0,0,.020,16);
  C('Soil',.203,.028,0,0,.336,19);
  add('FilmViolet',mv(torus(.218,.010,16),0,0,.359),true);
  add('FilmTeal',mv(torus(.222,.004,16),0,0,.366),true);
  for(let i=0;i<16;i++) {
    const az=i*22.5, a=az*Math.PI/180;
    const out1=.180,out2=.214;
    m.A('StoneCool',[out1*Math.cos(a),out1*Math.sin(a),.064],[out2*Math.cos(a),out2*Math.sin(a),.32],.012,.018);
  }
  return m;
}

function plant() {
  const m=model(), {A,add}=m;
  const stalk = z => [0.051*z*z,-.084*z*z,z];
  for(let j=0;j<5;j++) A('LeafVein',stalk(j*.177),stalk((j+1)*.177+.007),.024-j*.002,.020-j*.002);
  for(let k=0;k<10;k++) {
    const z=.19+k*.071, a=(18+k*137.5)*Math.PI/180, [x,y]=stalk(z);
    const reach=.126+(k%3)*.025, len=.275-(k*.008)+(k%2)*.025;
    const vx=Math.cos(a),vy=Math.sin(a), px=x+reach*vx,py=y+reach*vy, pz=z+.071;
    A('LeafVein',[x,y,z],[px+.015*vx,py+.015*vy,pz+.008],.011,.011);
    // Waterfall-like rubber leaves: one closed folded loft per leaf, flattened around the central vein.
    const rings=[[0,.009,.002,.0],[.15,.054,.010,.035],[.42,.091,.014,.067],
      [.68,.078,.013,.063],[.87,.045,.008,.033],[1,.003,.001,.0]].map(([t,w,tg,c])=>
      [t*len, [[-w/2,c],[0,c+tg],[w/2,c],[0,c-tg*.58]]]);
    // Rotate longitudinal Z into +X and give all leaves a slightly upright posture.
    const shaped=rot(loft(rings,10),90,0,0);
    add(k%3?'LeafDark':'LeafTip',mv(rot(shaped,0,9-(k%3)*8,90+a*180/Math.PI),px,py,pz),true);
  }
  return m;
}

function coffeeMug() {
  const m=model(), {C,add}=m;
  const body=revolve([[0,0],[.033,0],[.044,.006],[.046,.016],[.053,.094],[.052,.103],[0,.103]],19);
  const cavity=revolve([[0,.014],[.033,.014],[.041,.025],[.047,.093],[.047,.120],[0,.120]],21);
  add('Ceramic',`${body} | cut(${cavity})`,true);
  C('Coffee',.0465,.003,0,0,.081,18);
  add('Ceramic',mv(rot(scale(torus(.025,.0065,12),.99,1.21,1),90,0,0),.065,0,.058),true);
  add('FilmViolet',mv(torus(.0453,.0028,14),0,0,.014),true);
  return m;
}

function papers() {
  const m=model(), {B,T}=m;
  B('PaperEdge',.220,.299,.007,0,0,.0035,0,0,0,2.5);
  B('Paper',.221,.297,.002,-.004,-.005,.008,0,0,0,-3);
  B('PaperEdge',.218,.3,.002,.004,.001,.01,0,0,0,5);
  B('Paper',.213,.289,.002,.005,.006,.012,0,0,0,0);
  B('Ink',.124,.007,.0006,-.017,.096,.0132);
  B('FilmViolet',.019,.010,.0007,.074,.096,.0132);
  for(let i=0;i<7;i++) B('Ink',i%3===0?.096:.151,.0022,.0007,i%3===0?-.031:-.007,.066-i*.016,.0132);
  B('Ink',.137,.002,.0007,-.018,-.073,.0132);
  B('Ink',.002,.049,.0007,-.086,-.05,.0132);
  for(let i=0;i<5;i++) B(i===3?'FilmViolet':'Ink',.013,.018+(i%3)*.008,.0007,-.063+i*.024,-.06,.0132);
  // Paperclip is geometrically distinct; the lower slot grips the stack edge.
  const z=.0142;
  T('FilmViolet',[[-.067,.128,z],[-.067,.114,z],[-.066,.11,z],[-.06,.108,z],[-.055,.111,z],
    [-.055,.150,z],[-.056,.154,z],[-.061,.156,z],[-.070,.154,z],[-.073,.150,z],[-.073,.137,z]],.0012);
  return m;
}

export const dressing={'planter':planter,'office-plant':plant,'mug':coffeeMug,'papers':papers};
