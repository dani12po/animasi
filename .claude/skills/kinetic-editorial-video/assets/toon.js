import * as T from './vendor/three.module.min.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const rnd=i=>{const x=Math.sin(i*127.1+3.7)*43758.5453;return x-Math.floor(x)};

const R=new T.WebGLRenderer({antialias:true});R.setSize(720,1280);R.shadowMap.enabled=true;document.body.prepend(R.domElement);
const scene=new T.Scene(),cam=new T.PerspectiveCamera(46,720/1280,.1,300);
const hemi=new T.HemisphereLight(0xffffff,0x8a7a60,1.7),sun=new T.DirectionalLight(0xfff2dd,2);
sun.position.set(8,16,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18});sun.shadow.bias=-.0004;sun.shadow.normalBias=.05;scene.add(hemi,sun);

// ---------- materials and primitives ----------
const grad=new T.DataTexture(new Uint8Array([110,190,255]),3,1,T.RedFormat);grad.needsUpdate=true;
const mats={};const mat=c=>mats[c]||(mats[c]=new T.MeshToonMaterial({color:c,gradientMap:grad}));
const INK=new T.MeshBasicMaterial({color:0x1d1410,side:T.BackSide});
function mesh(geo,color,parent,pos=[0,0,0],ink=.025){
  const m=new T.Mesh(geo,typeof color==='object'?color:mat(color));m.position.set(...pos);m.castShadow=m.receiveShadow=true;parent.add(m);
  if(ink){geo.computeBoundingBox();const s=geo.boundingBox.getSize(V()),o=new T.Mesh(geo,INK);
    o.scale.set(1+ink*2/Math.max(s.x,.05),1+ink*2/Math.max(s.y,.05),1+ink*2/Math.max(s.z,.05));m.add(o)}
  return m}
const box=(w,h,d,c,p,pos,ink)=>mesh(new T.BoxGeometry(w,h,d),c,p,pos,ink);
const cyl=(a,b,h,c,p,pos,ink,n=20)=>mesh(new T.CylinderGeometry(a,b,h,n),c,p,pos,ink);
const ball=(r,c,p,pos,ink)=>mesh(new T.SphereGeometry(r,24,18),c,p,pos,ink);
function tex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}
const flat=(t,w,h)=>new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t,transparent:true}));

// ---------- props ----------
const water=[];
const PROPS={
  house(g,o){box(4.6,.4,3.6,0x8a4b2a,g,[0,.2,0]);box(4,2.4,2.4,o.color||0xf1ddb4,g,[0,1.6,-.4]);
    for(const s of[-1,1]){const r=box(2.7,.18,3.6,o.roof||0xc4492f,g,[s*1.2,3.25,0]);r.rotation.z=-s*.42;cyl(.08,.08,2.5,0xc9a24f,g,[s*2,1.65,1.55])}
    box(.8,1.5,.1,0x8a4b2a,g,[-.8,1.15,.82]);box(1,.9,.1,0x7fb8e0,g,[.9,1.8,.82]);box(.06,.9,.05,0x6b3a20,g,[.9,1.8,.9],0);box(1.2,.12,.4,0x7a4224,g,[.9,.8,1.2])},
  pond(g,o){const w=o.w||4,d=o.d||3;
    box(w+.5,.22,.25,0x9a9488,g,[0,.11,d/2+.12]);box(w+.5,.22,.25,0x9a9488,g,[0,.11,-d/2-.12]);
    for(const s of[-1,1])box(.25,.22,d,0x9a9488,g,[s*(w/2+.12),.11,0]);
    const m=new T.ShaderMaterial({uniforms:{t:{value:0},tint:{value:new T.Color(o.color||0x5cc4d8)}},
      vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform float t;uniform vec3 tint;varying vec2 u;
      void main(){vec2 p=u*14.;float a=sin(p.x+sin(p.y*.8+t))+sin(p.y*1.1-t*1.3+sin(p.x*.7))+sin((p.x+p.y)*.6+t*.7);
      float c=smoothstep(.82,1.,1.-abs(a)*.6);gl_FragColor=vec4(mix(tint*(.72+.28*u.y),vec3(.95),c*.55),1.);
      #include <colorspace_fragment>
      }`});water.push(m);
    const s=new T.Mesh(new T.PlaneGeometry(w,d),m);s.rotation.x=-Math.PI/2;s.position.y=.08;g.add(s)},
  deck(g,o){for(let i=0;i<5;i++)box(o.w||2,.12,.24,0xa0592e,g,[0,.1,(i-2)*.27])},
  fence(g,o){const n=o.n||6;for(let i=0;i<n;i++)cyl(.06,.06,.9,0xd9ae55,g,[(i-(n-1)/2)*.6,.45,0],.015,8);
    for(const y of[.4,.7])box(n*.6,.07,.07,0xd9ae55,g,[0,y,0],.015)},
  palm(g){cyl(.14,.2,3.4,0x6f9a3a,g,[0,1.7,0]);for(let i=0;i<8;i++){const a=i/8*Math.PI*2,l=mesh(new T.ConeGeometry(.28,2,4),0x2f8f3a,g,[Math.cos(a)*.85,3.3,Math.sin(a)*.85],.02);
    l.rotation.set(Math.sin(a)*1.85,0,-Math.cos(a)*1.85);l.scale.z=.3}},
  tree(g){cyl(.18,.25,1.8,0x7a4a26,g,[0,.9,0]);ball(1.1,0x3fa93c,g,[0,2.5,0],.04);ball(.75,0x56bd45,g,[.6,3,.2],.04)},
  grass(g,o){for(let i=0;i<(o.n||30);i++){const r=o.r||1.2;mesh(new T.ConeGeometry(.06,.25+rnd(i)*.2,5),0x45a83a,g,[(rnd(i+9)-.5)*r*2,.14,(rnd(i+31)-.5)*r*2],0)}},
  rocks(g,o){for(let i=0;i<(o.n||30);i++){const r=o.r||1.2;mesh(new T.DodecahedronGeometry(.05+rnd(i)*.07),0xcfc8b8,g,[(rnd(i+5)-.5)*r*2,.05,(rnd(i+77)-.5)*r*2],.01)}},
  dirt(g,o){const m=box(o.w||3,.04,o.d||6,0x8a5630,g,[0,.01,0],0);m.castShadow=false},
  bucket(g){cyl(.36,.28,.55,0x2f6fd6,g,[0,.28,0]);cyl(.31,.31,.03,0x7fd8ee,g,[0,.56,0],0);
    const h=mesh(new T.TorusGeometry(.36,.025,8,24,Math.PI),0xd8d8d8,g,[0,.55,0],0)},
  sacks(g,o){for(let i=0;i<(o.n||3);i++){const x=(i%3-1)*.6,y=Math.floor(i/3)*.75;box(.52,.7,.38,0xe7c98a,g,[x,.36+y,0]);
    const l=flat(label(o.text||'PAKAN','#c4332a'),.46,.24);l.position.set(x,.36+y,.2);g.add(l)}},
  sign(g,o){for(const s of[-1,1])cyl(.06,.06,1.4,0x7a4a26,g,[s*.9,.7,0]);box(2.3,.95,.12,0x9a5a2c,g,[0,1.7,0]);
    const f=flat(label(o.text||'PAPAN',o.color||'#14604a'),2.1,.78);f.position.set(0,1.7,.075);g.add(f)},
  truck(g,o){const c=o.color||0x2f74c8;box(2.6,.6,1.4,c,g,[0,.75,0]);box(1,.8,1.35,c,g,[-.7,1.4,0]);box(.7,.45,1.38,0xbfe3f5,g,[-.78,1.48,0],0);
    for(const x of[-.85,.85])for(const z of[-.75,.75]){const w=cyl(.38,.38,.28,0x222222,g,[x,.4,z]);w.rotation.x=Math.PI/2;const h=cyl(.17,.17,.3,0xc9bfa8,g,[x,.4,z],0);h.rotation.x=Math.PI/2}},
  fish(g,o){ // school of fish; kind: predator | pink | silver
    const c={predator:0x2e4a2c,pink:0xf08fa4,silver:0xa9c4cc}[o.kind||'silver'],n=o.n||6,list=[];
    for(let i=0;i<n;i++){const f=new T.Group(),long=o.kind==='predator';const b=ball(.2,c,f,[0,0,0],.018);b.scale.set(long?2.2:1.5,long?.6:1,.55);
      const tl=mesh(new T.ConeGeometry(.16,.26,4),c,f,[long?-.52:-.38,0,0],.015);tl.rotation.z=-Math.PI/2;tl.scale.z=.3;
      for(const s of[-1,1]){ball(.045,0xffffff,f,[long?.3:.19,.05,s*.1],0);ball(.022,0x111111,f,[long?.32:.21,.05,s*.14],0)}
      g.add(f);list.push(f)}
    g.userData.tick=(t,a)=>list.forEach((f,i)=>{const sp=.5+rnd(i)*.6,ph=t*sp+i*2.4,r=(o.r||1)*(.35+rnd(i+3)*.65);
      let y=.22+Math.sin(ph*3)*.03;if(o.jump)y+=Math.max(0,Math.sin(t*2.6+i*1.7))*1.3;
      f.position.set(Math.cos(ph)*r,y,Math.sin(ph)*r*.65);f.rotation.y=-ph-Math.PI/2})},
};
function label(text,bg){return tex(512,196,(x,w,h)=>{x.fillStyle=bg;x.fillRect(0,0,w,h);x.strokeStyle='#f3c64b';x.lineWidth=10;x.strokeRect(12,12,w-24,h-24);
  x.fillStyle='#fff6d8';x.textAlign='center';x.textBaseline='middle';const L=text.split('\n');
  L.forEach((s,i)=>{let f=i?38:66;do{x.font=`bold ${f}px serif`;f-=2}while(x.measureText(s).width>w-60);x.fillText(s,w/2,h/2+(i-(L.length-1)/2)*62)})})}

// ---------- characters ----------
const FACES=['neutral','happy','laugh','shock','angry','sad','smug'];
function drawFace(x,face,blink,open,o){
  x.clearRect(0,0,256,256);x.strokeStyle=x.fillStyle='#1d1410';x.lineWidth=7;x.lineCap='round';
  const line=(a,b,c,d)=>{x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke()};
  const arc=(cx,cy,r,a,b)=>{x.beginPath();x.arc(cx,cy,r,a*Math.PI,b*Math.PI);x.stroke()};
  for(const s of[-1,1]){const ex=128+s*48,ey=110;
    if(face==='laugh')arc(ex,ey+8,17,1.15,1.85);
    else if(blink)line(ex-16,ey,ex+16,ey);
    else if(face==='shock'){x.fillStyle='#fff';x.beginPath();x.arc(ex,ey,24,0,7);x.fill();x.stroke();x.fillStyle='#1d1410';x.beginPath();x.arc(ex,ey,7,0,7);x.fill()}
    else{x.beginPath();x.ellipse(ex,ey,12,face==='smug'||face==='angry'?9:16,0,0,7);x.fill();if(face==='smug')line(ex-20,ey-9,ex+20,ey-9)}
    if(face==='angry')line(ex-s*24,ey-22,ex+s*20,ey-42);else if(face==='sad')line(ex-s*24,ey-40,ex+s*20,ey-27);
    else if(face==='shock')arc(ex,ey-30,22,1.2,1.8);else line(ex-18,ey-32,ex+18,ey-34)}
  x.fillStyle='#f29a8c';for(const s of[-1,1]){x.beginPath();x.ellipse(128+s*78,148,17,9,0,0,7);x.fill()}
  x.fillStyle='#1d1410';const my=176;
  if(open||face==='laugh'||face==='shock'){x.beginPath();x.ellipse(128,my,face==='shock'?19:28,face==='shock'?27:face==='laugh'?24:open*20+3,0,0,7);x.fill();
    x.fillStyle='#e8606a';x.beginPath();x.ellipse(128,my+9,13,7,0,0,7);x.fill()}
  else if(face==='happy')arc(128,my-22,36,.2,.8);else if(face==='sad'||face==='angry')arc(128,my+30,32,1.25,1.75);
  else if(face==='smug'){x.beginPath();x.moveTo(104,my);x.quadraticCurveTo(140,my+12,162,my-12);x.stroke()}else line(110,my,146,my);
  if(o.mustache){x.fillStyle='#1d1410';for(const s of[-1,1]){x.beginPath();x.ellipse(128+s*22,157,25,8,s*.25,0,7);x.fill()}}
  if(o.glasses){x.lineWidth=5;for(const s of[-1,1]){x.beginPath();x.arc(128+s*48,110,31,0,7);x.stroke()}line(111,110,145,110)}}

function character(o){
  const g=new T.Group(),body=new T.Group();g.add(body);const skin=o.skin||0xfff0da,shirt=o.shirt||0x3f8f6b;
  const limb=(len,c,r)=>{const p=new T.Group();cyl(r,r,len,c,p,[0,-len/2,0],.025,10);return p};
  const legs=[-1,1].map(s=>{const l=limb(.8,o.pants||0x27324a,.055);l.position.set(s*.17,.86,0);box(.2,.1,.32,o.shoes||0x6b3a20,l,[0,-.81,.07]);body.add(l);return l});
  const torso=cyl(.27,.38,.78,shirt,body,[0,1.22,0],.04);
  if(o.stripe)cyl(.325,.34,.12,o.stripe,body,[0,1.18,0],0);
  const arms=[-1,1].map(s=>{const a=limb(.62,shirt,.065);a.position.set(s*.33,1.5,0);ball(.095,skin,a,[0,-.65,0],.02);body.add(a);return a});
  const head=new T.Group();head.position.y=2.12;body.add(head);
  const skull=ball(.55,skin,head,[0,0,0],.045);skull.scale.set(1.05,.98,.92);
  const fc=document.createElement('canvas');fc.width=fc.height=256;const ft=new T.CanvasTexture(fc);ft.colorSpace=T.SRGBColorSpace;
  const face=new T.Mesh(new T.SphereGeometry(.556,48,32,Math.PI/2-.95,1.9,Math.PI/2-.85,1.75),new T.MeshBasicMaterial({map:ft,transparent:true,depthWrite:false}));
  face.scale.copy(skull.scale);head.add(face);
  const hc=o.hairColor||0x2a1c14,hat=o.hat,hcol=o.hatColor;
  const dome=(r,c,y,cut=.5)=>mesh(new T.SphereGeometry(r,24,14,0,Math.PI*2,0,Math.PI*cut),c,head,[0,y,-.03],.025);
  if(o.hair==='short'){const d=dome(.59,hc,.02,.36);d.rotation.x=-.3}
  if(o.hair==='spiky')for(let i=0;i<9;i++){const a=(i/8-.5)*2.2,s=mesh(new T.ConeGeometry(.13,.42,6),hc,head,[Math.sin(a)*.45,Math.cos(a)*.52,-.05],.02);s.rotation.z=-a}
  if(o.hair==='bun'){const d=dome(.59,hc,.02,.36);d.rotation.x=-.3;ball(.22,hc,head,[0,.48,-.38])}
  if(hat==='straw'){mesh(new T.ConeGeometry(.92,.4,28),hcol||0xe2b860,head,[0,.6,0],.035)}
  if(hat==='cap'){dome(.575,hcol||0xc8432f,.08,.38);box(.55,.07,.4,hcol||0xc8432f,head,[0,.4,.52])}
  if(hat==='fez'){cyl(.36,.43,.34,hcol||0x5b2a86,head,[0,.62,0],.03)}
  if(hat==='veil'){const v=mesh(new T.SphereGeometry(.63,32,20,Math.PI/2+1,Math.PI*2-2),hcol||0xd9798f,head,[0,0,0],.03);v.material=v.material.clone();v.material.side=T.DoubleSide;
    mesh(new T.ConeGeometry(.52,.5,24),hcol||0xd9798f,body,[0,1.52,0],.03)}
  const sm=new T.SpriteMaterial({transparent:true,depthTest:false}),em=new T.Sprite(sm);em.position.set(.72,2.85,0);em.scale.set(.62,.62,1);g.add(em);
  g.scale.setScalar(o.size||1);scene.add(g);
  let key='';
  return {g,o,set(face_,blink,open){const k=face_+blink+Math.round(open*3);if(k!==key){key=k;drawFace(fc.getContext('2d'),face_,blink,Math.round(open*3)/3,o);ft.needsUpdate=true}},body,head,legs,arms,em,sm}}

const EMOTES={'!':['!','#e8392c'],'?':['?','#2f74c8'],angry:['💢','#e8392c'],sweat:['💧','#3aa0e8'],love:['♥','#e8392c'],broke:['💔','#e8392c'],star:['✦','#f3b51e'],idea:['💡','#f3b51e']};
const emo={};const emoTex=k=>emo[k]||(emo[k]=tex(128,128,x=>{const[s,c]=EMOTES[k]||[k,'#e8392c'];x.font='100px Cap,sans-serif';x.textAlign='center';x.textBaseline='middle';
  x.lineWidth=14;x.strokeStyle='#fff';x.strokeText(s,64,68);x.fillStyle=c;x.fillText(s,64,68)}));
// arm rotation [z (out), x (forward)] for left and right
const POSES={idle:[[-.18,0],[.18,0]],point:[[-.18,0],[.3,-1.5]],hips:[[-.75,.25],[.75,.25]],cheer:[[-2.6,0],[2.6,0]],hold:[[-.1,-1.25],[.1,-1.25]],think:[[-.25,0],[-.45,-2.2]],wave:[[-.18,0],[2.3,0]]};

// ---------- environment ----------
const skyC=document.createElement('canvas');skyC.width=4;skyC.height=256;const skyT=new T.CanvasTexture(skyC);skyT.colorSpace=T.SRGBColorSpace;scene.background=skyT;
const TIMES={day:['#86bdf0','#f4efe2',1.7,2,0xfff2dd],sunset:['#6b5a9e','#ffb36b',1.3,1.8,0xffb070],night:['#0c1430','#2a3f66',.55,.6,0x9fb8ff],murky:['#3d4a38','#7b8a5a',.9,.8,0xc8e0a0]};
const clouds=new T.Group(),stars=new T.Group(),stink=new T.Group(),rain=new T.Group();scene.add(clouds,stars,stink,rain);
for(let i=0;i<9;i++)for(let j=0;j<3;j++){const m=new T.Mesh(new T.SphereGeometry(1.2-j*.2,16,10),new T.MeshBasicMaterial({color:0xffffff,fog:false}));m.position.set((i-4)*9+j*1.2,13+rnd(i)*7,-38-rnd(i+4)*10);m.scale.y=.55;clouds.add(m)}
for(let i=0;i<220;i++){const s=new T.Mesh(new T.SphereGeometry(.07,6,4),new T.MeshBasicMaterial({color:0xffffff,fog:false}));s.position.set((rnd(i)-.5)*90,4+rnd(i+1)*35,-45);stars.add(s)}
for(let i=0;i<14;i++){const s=new T.Mesh(new T.SphereGeometry(.35,12,8),new T.MeshBasicMaterial({color:0x8fc63f,transparent:true,opacity:.45,depthWrite:false}));stink.add(s)}
for(let i=0;i<350;i++){const d=new T.Mesh(new T.BoxGeometry(.02,.45,.02),new T.MeshBasicMaterial({color:0xcfe4ff,transparent:true,opacity:.6}));rain.add(d)}

// ---------- story ----------
let P,chars={},objs=[];
window.init=async p=>{P=p;await document.fonts.load('64px Cap');
  const ground=box(240,1,240,p.ground||0x7ccf55,scene,[0,-.52,0],0);ground.castShadow=false;
  for(let i=0;i<9;i++){const h=ball(7+rnd(i)*4,i%2?0x9fcf9a:0x8cc39a,scene,[(i-4)*11,-3.5,-34-rnd(i+2)*6],.08);h.scale.y=.8;h.castShadow=false}
  for(const o of p.props||[]){const g=new T.Group();if(!PROPS[o.type])throw new Error('unknown prop '+o.type);PROPS[o.type](g,o);
    g.position.set(o.at[0],o.y||0,o.at[1]);g.rotation.y=(o.rot||0)*Math.PI/180;g.scale.setScalar(o.scale||1);scene.add(g);objs.push({g,o})}
  for(const c of p.characters||[])chars[c.id]=character(c)};

function stateAt(t,idx){const st={};for(const c of P.characters)st[c.id]={pos:[...c.at],face:c.face||'neutral',pose:'idle',emote:null,emoteAt:0,walk:0,yaw:null};
  P.shots.slice(0,idx+1).forEach(s=>{for(const s2 of Object.values(st)){s2.emote=null;s2.walk=0}
    for(const a of s.actions||[]){const c=st[a.who];if(!c)throw new Error('unknown character '+a.who);
      if(a.face)c.face=a.face;if(a.pose)c.pose=a.pose;if(a.emote){c.emote=a.emote;c.emoteAt=s.start}
      if(a.look!==undefined)c.look=a.look;
      if(a.to){const from=c.pos,dur=a.dur||Math.min(s.end-s.start,Math.hypot(a.to[0]-from[0],a.to[1]-from[1])/1.8),u=clamp((t-s.start)/dur);
        c.pos=[from[0]+(a.to[0]-from[0])*u,from[1]+(a.to[1]-from[1])*u];if(u<1){c.walk=1;c.yaw=Math.atan2(a.to[0]-from[0],a.to[1]-from[1])}else c.yaw=null}}});
  return st}

const SHOTS={wide:[15,7,1],medium:[7,2.4,1.5],close:[4.2,.5,1.9],high:[11,9,.3],low:[6,.2,1.8]};  // distance, height above target, target height
window.renderAt=t=>{
  let i=P.shots.findIndex(s=>t<s.end);if(i<0)i=P.shots.length-1;const s=P.shots[i],age=t-s.start,u=clamp(age/(s.end-s.start));
  const st=stateAt(t,i),c=s.camera||{};
  const camAz=((c.angle||0)+(c.orbit||0)*smooth(u))*Math.PI/180;
  // characters
  Object.entries(chars).forEach(([id,ch],k)=>{const q=st[id],talk=s.talk===id&&s.words.some(w=>t>=w.start&&t<w.end);
    ch.g.position.set(q.pos[0],0,q.pos[1]);
    const ph=t*9;ch.legs[0].rotation.x=q.walk?Math.sin(ph)*.6:0;ch.legs[1].rotation.x=q.walk?-Math.sin(ph)*.6:0;
    const pose=POSES[q.pose]||POSES.idle;ch.arms.forEach((a,j)=>{a.rotation.set(pose[j][1]+(q.walk?Math.sin(ph+j*Math.PI)*.5:0),0,pose[j][0]+(q.pose==='wave'&&j?Math.sin(t*9)*.35:0))});
    ch.body.position.y=q.walk?Math.abs(Math.sin(ph))*.08:Math.sin(t*2.4+k)*.015+(q.face==='laugh'?Math.abs(Math.sin(t*11))*.07:0);
    // face the camera, turned at most ~35 degrees towards whoever is being looked at
    let yaw=q.walk?q.yaw:camAz;if(!q.walk&&q.look){const o=st[q.look],d=Math.atan2(o.pos[0]-q.pos[0],o.pos[1]-q.pos[1])-camAz;
      yaw+=Math.max(-.6,Math.min(.6,Math.atan2(Math.sin(d),Math.cos(d))))}
    ch.g.rotation.y=yaw;ch.head.rotation.z=Math.sin(t*1.7+k*2)*.05+(talk?Math.sin(t*13)*.04:0);
    ch.set(FACES.includes(q.face)?q.face:'neutral',(t+k*1.3)%3.7<.12,talk?.35+.65*Math.abs(Math.sin(t*14)):0);
    ch.em.visible=!!q.emote;if(q.emote){ch.sm.map=emoTex(q.emote);ch.sm.needsUpdate=true;const a=clamp((t-q.emoteAt)/.25),sc=.62*(a+Math.sin(a*Math.PI)*.35);ch.em.scale.set(sc,sc,1)}});
  for(const m of water)m.uniforms.t.value=t*1.6;
  for(const{g,o}of objs){g.visible=(!o.shots||o.shots.includes(i))&&!(s.hide||[]).includes(o.id);g.userData.tick?.(t)}
  // environment
  const e=TIMES[s.time||'day'],x=skyC.getContext('2d'),gr=x.createLinearGradient(0,0,0,256);gr.addColorStop(0,e[0]);gr.addColorStop(.6,e[1]);x.fillStyle=gr;x.fillRect(0,0,4,256);skyT.needsUpdate=true;
  hemi.intensity=e[2];sun.intensity=e[3];sun.color.set(e[4]);scene.fog=new T.Fog(e[1],30,75);
  stars.visible=s.time==='night';clouds.visible=!['night','murky'].includes(s.time);
  clouds.position.x=Math.sin(t*.05)*3;
  const fx=s.effects||[];stink.visible=fx.includes('stink');rain.visible=fx.includes('rain');
  const at=s.effectAt||[0,0];
  stink.children.forEach((m,k)=>{const h=(t*.6+rnd(k))%1;m.position.set(at[0]+(rnd(k+2)-.5)*3+Math.sin(t*2+k)*.15,.3+h*2.4,at[1]+(rnd(k+8)-.5)*2);m.scale.setScalar(.4+h)});
  // camera
  const[d0,h0,th]=SHOTS[c.shot||'medium']||SHOTS.medium;
  const tg=c.on&&st[c.on]?V(st[c.on].pos[0],th*(chars[c.on].o.size||1),st[c.on].pos[1]):V(...(c.target||[0,1,0]));
  const push=c.push??.12,d=(c.dist||d0)*(1-push*smooth(u)),az=camAz;
  const whip=c.whip===false?0:Math.pow(1-clamp(age/.22),3)*.5;
  cam.position.set(tg.x+Math.sin(az+whip)*d,tg.y+(c.height??h0),tg.z+Math.cos(az+whip)*d);cam.lookAt(tg);
  rain.children.forEach((m,k)=>m.position.set(tg.x+(rnd(k)-.5)*14,7-((t*11+rnd(k+1)*7)%7),tg.z+(rnd(k+2)-.5)*14));
  if(s.shake)cam.position.x+=Math.sin(t*70)*.07*(1-u);
  // caption: one word at a time
  const w=[...s.words].reverse().find(w=>t>=w.start),cap=document.getElementById('cap');
  if(w&&t<w.end+.6){const a=clamp((t-w.start)/.12);cap.textContent=w.text;cap.style.color=w.hl?'#ff6340':'#fff';
    cap.style.fontSize=Math.min(68,Math.floor(1250/Math.max(w.text.length,1)))+'px';cap.style.transform=`scale(${.7+.3*a+Math.sin(a*Math.PI)*.12})`}else cap.textContent='';
  R.render(scene,cam);
};
