import { readFileSync } from 'node:fs';
import { model, chamferLoft, loft, mv, rot, scale, revolve, torus } from './geometry-kit.mjs';

function desk() {
  const m=model(), {B,A,add}=m;
  const text=readFileSync(new URL('./desk.forma',import.meta.url),'utf8');
  add('Obsidian',text.match(/^top = (.+)$/m)[1]);
  add('FilmViolet',chamferLoft([[.678,1.331,.683,.047],[.690,1.342,.695,.047]]));
  B('SignalBlue',1.232,.015,.008,0,-.338,.679);
  B('FilmTeal',1.238,.021,.015,0,.337,.683);
  B('Blackened',1.04,.053,.336,0,.239,.504,.013);
  B('StoneCool',.964,.012,.242,0,.209,.534,.004);
  for(let s of [-1,1]) {
    B('Titanium',.182,.578,.031,s*.528,.01,.0155,.008);
    add('StoneCool',chamferLoft([[.022,.163,.549,.033,s*.531,.01],[.074,.155,.523,.035,s*.527,.015],
      [.54,.12,.45,.038,s*.464,.025],[.695,.167,.51,.038,s*.48,.015]]));
    A('Titanium',[s*.549,-.261,.074],[s*.487,-.212,.589],.038,.017,.005);
    A('FilmTeal',[s*.511,-.267,.071],[s*.449,-.207,.589],.014,.016,.003);
  }
  return m;
}

function chair() {
  const m=model(), {B,C,A,add}=m;
  C('Gunmetal',.061,.115,0,0,.102,16);
  C('Titanium',.039,.282,0,0,.255,14);
  C('Blackened',.077,.067,0,0,.392,14);
  for(let k=0;k<5;k++) {
    let a=(k*.4+.1)*Math.PI,x=Math.cos(a),y=Math.sin(a),deg=a*180/Math.PI;
    A('Gunmetal',[x*.032,y*.032,.127],[x*.294,y*.294,.092],.048,.041,.006);
    C('Blackened',.021,.052,x*.285,y*.285,.073,12);
    for(let s of [-1,1]) {
      let wh=rot('cyl(0.032,0.015,segs=8,axis=y)',0,0,deg);
      add('Rubber',mv(wh,x*.295-y*s*.015,y*.295+x*s*.015,.032),true);
    }
  }
  B('Blackened',.31,.31,.073,0,-.025,.402,.01);
  add('Leather',chamferLoft([[.411,.456,.429,.062,0,.014],[.432,.504,.473,.072,0,.012],
    [.470,.503,.473,.068,0,.019],[.509,.451,.415,.072,0,.026]]),true);
  // Separate narrowed lumbar/shoulder shell and recessed facing, with negative rake.
  add('Gunmetal',chamferLoft([[.46,.269,.09,.029,0,-.20],[.608,.304,.076,.023,0,-.225],
    [.792,.383,.069,.023,0,-.252],[1.01,.47,.072,.025,0,-.305],[1.117,.40,.071,.03,0,-.322]]));
  add('Weave',chamferLoft([[.52,.219,.05,.016,0,-.165],[.67,.281,.059,.019,0,-.191],
    [.83,.34,.059,.019,0,-.224],[1.025,.419,.057,.018,0,-.271],[1.092,.363,.043,.015,0,-.284]]),true);
  for(let k=0;k<6;k++) {
    const z=.63+k*.062, y=-.152-k*.014;
    B('Blackened',.225+k*.021,.008,.014,0,y,z,.001,12);
  }
  B('Leather',.318,.105,.118,0,-.313,1.203,.027,12);
  B('Gunmetal',.12,.069,.12,0,-.324,1.124,.01);
  for(let s of [-1,1]) {
    A('Gunmetal',[s*.177,-.073,.417],[s*.277,-.076,.657],.041,.057,.007);
    B('FilmViolet',.046,.16,.025,s*.271,-.025,.653,.004,0,0,-s*7);
    B('Leather',.069,.222,.044,s*.274,.005,.675,.01,0,0,-s*7);
  }
  B('Titanium',.10,.028,.028,.183,.097,.403,.004);
  return m;
}

function monitor() {
  const m=model(), {B,A,add}=m;
  B('Gunmetal',.305,.231,.029,0,0,.0145,.008);
  A('Gunmetal',[0,.039,.026],[0,.083,.206],.066,.07,.012);
  B('FilmViolet',.119,.054,.087,0,.065,.215,.008);
  B('Obsidian',.62,.062,.354,0,.03,.309,.013);
  B('Screen',.578,.014,.312,0,-.007,.313,.003);
  B('FilmTeal',.527,.009,.007,0,-.017,.158);
  B('SignalBlue',.012,.007,.005,.261,-.017,.148);
  // Resolution-independent UI geometry. Use restrained contrast to keep the silhouette readable.
  B('CityBlue',.515,.002,.009,0,-.015,.447);
  B('CityBlue',.117,.002,.015,-.199,-.015,.414);
  for(let i=0;i<6;i++) B(i===2?'SignalBlue':'CityBlue',.077-(i%3)*.011,.002,.005,-.21,-.016,.377-i*.027);
  for(let i=0;i<8;i++) {
    const h=[.045,.075,.056,.095,.080,.127,.107,.151][i];
    B(i===5||i===7?'SignalBlue':'CityBlue',.023,.002,h,-.086+i*.045,-.015,.219+h/2);
  }
  B('CityBlue',.364,.002,.004,.076,-.015,.209);
  return m;
}

function keyboard() {
  const m=model(), {B}=m;
  B('Obsidian',.453,.177,.022,0,0,.011,.005);
  B('FilmViolet',.427,.153,.008,0,0,.023,.002);
  const p=.031, key=(x,y,width,slot)=>B(slot,width,.024,.011,x,y,.030+.019*y,0,-1.1);
  for(let j=0;j<4;j++) for(let i=0;i<14;i++) {
    const x=(i-6.5)*p, y=.062-j*.028;
    key(x,y,.026,j===0&&i===0?'SignalAmber':j===2&&i===13?'FilmTeal':j===0||i<1?'Gunmetal':'Blackened');
  }
  for(let i of [-6.5,-5.5,-4.5,2.5,3.5,4.5,5.5,6.5]) key(i*p,-.061,.026,i>4?'Gunmetal':'Blackened');
  key(-1.1*p,-.061,.17,'Blackened');
  for(let i=0;i<3;i++) B('SignalBlue',.005,.007,.002,.169+i*.011,.079,.022);
  return m;
}

function lamp() {
  const m=model(), {B,C,A,add}=m;
  add('Obsidian',revolve([[0,0],[.072,0],[.087,.01],[.087,.019],[.074,.03],[0,.03]],22),true);
  C('FilmViolet',.069,.008,0,0,.025,22);
  C('Gunmetal',.028,.043,0,.012,.044,14);
  A('Gunmetal',[0,.012,.059],[0,.059,.264],.032,.027,.006);
  A('FilmTeal',[.011,.013,.070],[.011,.056,.247],.018,.015,.003);
  C('Titanium',.022,.045,0,.061,.26,12,'x');
  A('Blackened',[0,.058,.263],[0,-.126,.383],.029,.026,.005);
  C('Titanium',.018,.038,0,-.127,.379,12,'x');
  add('Obsidian',chamferLoft([[.33,.184,.157,.045,0,-.158],[.344,.225,.18,.066,0,-.158],
    [.366,.20,.148,.048,0,-.158],[.382,.123,.091,.032,0,-.158]]));
  B('Diffuser',.162,.125,.014,0,-.158,.334,.003);
  return m;
}

function sofa() {
  const m=model(), {B,A,add}=m;
  B('Gunmetal',2.42,.845,.093,0,.011,.081,.017);
  for(let x of [-.935,.935]) B('Titanium',.14,.735,.07,x,0,.035,.010);
  B('FilmViolet',2.28,.018,.011,0,-.412,.113);
  B('Obsidian',2.49,.905,.192,0,0,.181,.038);
  B('Leather',2.46,.224,.566,0,.339,.532,.049,-9);
  for(let s of [-1,1]) {
    B('Leather',.236,.878,.43,s*1.105,.004,.436,.057,0,s*3);
    B('Gunmetal',.026,.67,.16,s*1.211,.005,.258,.011,0,s*2);
  }
  for(let i=-1;i<=1;i++) {
    let x=i*.666;
    add('Leather',chamferLoft([[.274,.632,.632,.051,x,-.086],[.295,.652,.680,.072,x,-.090],
      [.367,.646,.671,.068,x,-.09],[.412,.573,.608,.082,x,-.09]]),true);
    B('Leather',.644,.161,.427,x,.253,.605,.04,-14);
    B('Gunmetal',.575,.013,.013,x,-.413,.316,.001);
  }
  for(let s of [-1,1]) B('IndigoLeather',.336,.133,.315,s*.818,.136,.573,.049,-16,s*17,s*-14);
  return m;
}

function execDesk() {
  const m=model(), {B,A,add}=m;
  add('Obsidian',chamferLoft([[.705,2.18,.94,.124],[.724,2.28,1.00,.165],[.777,2.28,1.00,.16],[.80,2.23,.96,.145]]));
  add('FilmViolet',chamferLoft([[.692,2.126,.919,.125],[.709,2.20,.947,.133]]));
  B('Bronze',1.865,.023,.018,0,-.463,.711,.003);
  B('Blackened',1.3,.052,.47,-.025,.304,.455,.011);
  B('StoneWarm',1.16,.022,.323,-.004,.270,.466,.007);
  B('Gunmetal',.63,.856,.047,.719,0,.0235,.01);
  B('StoneWarm',.578,.81,.686,.719,0,.374,.038);
  for(let i=0;i<3;i++) {
    const z=.186+i*.196;
    B('Obsidian',.523,.059,.175,.719,.391,z,.015);
    B('Bronze',.233,.039,.016,.719,.425,z+.031,.004);
    B('Blackened',.48,.010,.017,.719,.422,z-.081);
  }
  add('StoneCool',chamferLoft([[.02,.26,.746,.061,-.914],[.075,.24,.71,.06,-.904],
      [.249,.23,.568,.07,-.813],[.66,.169,.49,.066,-.752],[.71,.32,.61,.086,-.78]]));
  A('Bronze',[-.964,-.329,.06],[-.826,-.252,.646],.041,.024,.005);
  B('Titanium',.30,.758,.041,-.914,0,.0205,.011);
  B('Blackened',.265,.097,.014,-.45,.267,.792,.003);
  B('Gunmetal',.197,.022,.007,-.45,.307,.796);
  return m;
}

export const furniture={'desk':desk,'chair':chair,'monitor':monitor,'keyboard':keyboard,
  'desk-lamp':lamp,'sofa':sofa,'exec-desk':execDesk};
