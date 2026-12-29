const $=i=>document.getElementById(i);
const DIR=[[0,-1],[0,1],[-1,0],[1,0]];
const SEAT={
 blue:{name:'Blue',key:'blue',col:'#4da8ff',deep:'#1c68c9',hi:'#a9d6ff',at:[4,8],goal:(x,y)=>y===0,edge:'top'},
 green:{name:'Green',key:'green',col:'#48d18a',deep:'#1a8f54',hi:'#a8f2c9',at:[0,4],goal:x=>x===8,edge:'right'},
 red:{name:'Red',key:'red',col:'#ff6464',deep:'#c42834',hi:'#ffb3b3',at:[4,0],goal:(x,y)=>y===8,edge:'bottom'},
 yellow:{name:'Yellow',key:'yellow',col:'#ffca3a',deep:'#c28500',hi:'#ffe79e',at:[8,4],goal:x=>x===0,edge:'left'}};
const ORDER={2:['blue','red'],4:['blue','green','red','yellow']};
const ROT_BY_EDGE={top:0,right:270,bottom:180,left:90};
const EDGES=['top','right','bottom','left'];
let S,kinds,mode='move',preview=null,timer=null,manualFlip=false;
let peer=null,role=null,conns=[],mySeat=0,room='';

const viewRot=()=>{
  const base=(role&&role!=='lobby'&&S)?ROT_BY_EDGE[seat(mySeat).edge]:0;
  return (base+(manualFlip?180:0))%360;
};
const visualEdge=(edge,rot)=>EDGES[(EDGES.indexOf(edge)+rot/90)%4];

// Theme toggle (persisted safely in localStorage)
(function initTheme(){
  const btn=$('themeToggle');
  if(!btn)return;
  try{
    const saved=localStorage.getItem('blocade-theme');
    if(saved==='light'||saved==='dark')document.documentElement.dataset.theme=saved;
  }catch(e){}
  const syncMeta=()=>{
    const isLight=document.documentElement.dataset.theme==='light'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: light)').matches);
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=isLight?'#f4efe6':'#13100d';
    btn.setAttribute('aria-label',isLight?'Switch to dark theme':'Switch to light theme');
    btn.title=isLight?'Switch to dark theme':'Switch to light theme';
  };
  btn.onclick=()=>{
    const currentlyLight=document.documentElement.dataset.theme==='light'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: light)').matches);
    const next=currentlyLight?'dark':'light';
    document.documentElement.dataset.theme=next;
    try{localStorage.setItem('blocade-theme',next)}catch(e){}
    syncMeta();
  };
  syncMeta();
})();

const seat=i=>SEAT[ORDER[S.n][i]];
function fresh(n){return {n,p:ORDER[n].map(k=>[...SEAT[k].at]),left:Array(n).fill(n===2?10:5),walls:[],turn:0,win:null}}
function blocked(W,x,y,dx,dy){
  if(dy){const r=dy>0?y:y-1;return W.some(w=>w.o==='H'&&w.r===r&&(w.c===x||w.c===x-1))}
  const c=dx>0?x:x-1;return W.some(w=>w.o==='V'&&w.c===c&&(w.r===y||w.r===y-1));
}
const can=(W,x,y,dx,dy)=>x+dx>=0&&x+dx<9&&y+dy>=0&&y+dy<9&&!blocked(W,x,y,dx,dy);
function dist(W,i){
  const [x,y]=S.p[i],goal=seat(i).goal,seen=new Set([x+9*y]);let q=[[x,y]],d=0;
  while(q.length){
    const nx=[];
    for(const [a,b] of q){
      if(goal(a,b))return d;
      for(const [dx,dy] of DIR){const k=a+dx+9*(b+dy);
        if(can(W,a,b,dx,dy)&&!seen.has(k)){seen.add(k);nx.push([a+dx,b+dy])}}
    }
    q=nx;d++;
  }
  return Infinity;
}
function moves(i){
  const [x,y]=S.p[i],W=S.walls,out=[];
  const taken=(a,b)=>S.p.some(p=>p[0]===a&&p[1]===b);
  for(const [dx,dy] of DIR){
    if(!can(W,x,y,dx,dy))continue;
    const ox=x+dx,oy=y+dy;
    if(!taken(ox,oy)){out.push([ox,oy]);continue}
    if(can(W,ox,oy,dx,dy)&&!taken(ox+dx,oy+dy)){out.push([ox+dx,oy+dy]);continue}
    for(const [ex,ey] of DIR)
      if((ex&&dy||ey&&dx)&&can(W,ox,oy,ex,ey)&&!taken(ox+ex,oy+ey))out.push([ox+ex,oy+ey]);
  }
  return out;
}
function legal(w){
  if(!w||!['H','V'].includes(w.o)||![w.c,w.r].every(v=>Number.isInteger(v)&&v>=0&&v<8))return false;
  if(S.walls.some(v=>(v.c===w.c&&v.r===w.r)||(v.o===w.o&&(w.o==='H'?v.r===w.r&&Math.abs(v.c-w.c)===1:v.c===w.c&&Math.abs(v.r-w.r)===1))))return false;
  const W=[...S.walls,w];
  return S.p.every((_,i)=>dist(W,i)<Infinity);
}
// Applies an action for the player whose turn it is. Returns false if it is not allowed.
function apply(a){
  if(S.win!==null||!a)return false;
  const i=S.turn;
  if(a.w){
    if(!S.left[i]||!legal(a.w))return false;
    S.walls.push({o:a.w.o,c:a.w.c,r:a.w.r,by:i});S.left[i]--;
  }else if(a.m){
    const m=moves(i).find(m=>m[0]===a.m[0]&&m[1]===a.m[1]);
    if(!m)return false;
    S.p[i]=m;
  }else if(!(a.pass&&!moves(i).length&&!S.left[i]))return false;
  if(seat(i).goal(...S.p[i]))S.win=i;else S.turn=(i+1)%S.n;
  return true;
}
function botChoice(){
  const me=S.turn,opps=S.p.map((_,i)=>i).filter(i=>i!==me);
  const lead=opps.reduce((a,b)=>dist(S.walls,b)<dist(S.walls,a)?b:a);
  const score=W=>dist(W,lead)-1.2*dist(W,me)+Math.random()*.1;
  let best={pass:true},top=-1e9;
  const here=S.p[me];
  for(const m of moves(me)){
    if(seat(me).goal(...m))return {m};
    S.p[me]=m;const s=score(S.walls);S.p[me]=here;
    if(s>top){top=s;best={m}}
  }
  if(S.left[me])for(const o of ['H','V'])for(let c=0;c<8;c++)for(let r=0;r<8;r++){
    const w={o,c,r};if(!legal(w))continue;
    const s=score([...S.walls,w])-.9;
    if(s>top){top=s;best={w}}
  }
  return best;
}
// Who controls the current turn: the host or a local game runs the computer.
function after(){
  preview=null;mode='move';
  if(role==='host')conns.forEach(c=>c.open&&c.send({t:'state',S,kinds,seat:c.seat}));
  draw();schedule();
}
function schedule(){
  clearTimeout(timer);
  if(role==='guest'||role==='lobby'||S.win!==null)return;
  if(kinds[S.turn]==='bot')timer=setTimeout(()=>{apply(botChoice());after()},600);
  else if(!moves(S.turn).length&&!S.left[S.turn])timer=setTimeout(()=>{apply({pass:true});after()},600);
}
const myTurn=()=>S.win===null&&role!=='lobby'&&(role?S.turn===mySeat&&kinds[S.turn]!=='bot':kinds[S.turn]==='human');
function submit(a){
  if(!myTurn())return;
  if(role==='guest'){conns[0].send({t:'act',a});preview=null;mode='move';draw();return}
  if(apply(a))after();
}

const rect=(x,y,w,h,f,rx=3,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${extra}/>`;
const wallCoords=w=>w.o==='H'?[w.c*50,w.r*50+40,90,10]:[w.c*50+40,w.r*50,10,90];
const wallSvg=(w,f,extra='')=>{const [x,y,wd,ht]=wallCoords(w);return rect(x,y,wd,ht,f,3.5,extra)};

function buildDefs(){
  let d=`<defs>
    <linearGradient id="tileA" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" style="stop-color:var(--board-tile-a)"/>
      <stop offset="100%" style="stop-color:var(--board-tile-b)"/>
    </linearGradient>
    <linearGradient id="tileB" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" style="stop-color:var(--board-tile-b)"/>
      <stop offset="100%" style="stop-color:var(--board-tile-a)"/>
    </linearGradient>
    <linearGradient id="wallBodyH" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" style="stop-color:var(--board-wall-hi)"/>
      <stop offset="100%" style="stop-color:var(--board-wall)"/>
    </linearGradient>
    <linearGradient id="wallBodyV" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" style="stop-color:var(--board-wall-hi)"/>
      <stop offset="100%" style="stop-color:var(--board-wall)"/>
    </linearGradient>
    <pattern id="badHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="8" height="8" fill="#d94a4a" fill-opacity=".35"/>
      <line x1="0" y1="0" x2="0" y2="8" stroke="#fff" stroke-width="2" stroke-opacity=".75"/>
    </pattern>
    <filter id="pawnShadow" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#000" flood-opacity="0.45"/>
    </filter>
    <filter id="wallShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="1.8" stdDeviation="1.4" flood-color="#000" flood-opacity="0.5"/>
    </filter>`;
  for(const k of Object.keys(SEAT)){
    const s=SEAT[k];
    d+=`<radialGradient id="pawn-${k}" cx="35%" cy="30%" r="68%">
      <stop offset="0%" stop-color="${s.hi}"/>
      <stop offset="48%" stop-color="${s.col}"/>
      <stop offset="100%" stop-color="${s.deep}"/>
    </radialGradient>`;
  }
  return d+'</defs>';
}

function goalBar(s){
  const c=s.col,op=0.88;
  if(s.edge==='top')return rect(0,-9,440,5,c,2.5,`opacity="${op}"`);
  if(s.edge==='bottom')return rect(0,444,440,5,c,2.5,`opacity="${op}"`);
  if(s.edge==='right')return rect(444,0,5,440,c,2.5,`opacity="${op}"`);
  return rect(-9,0,5,440,c,2.5,`opacity="${op}"`);
}

function draw(){
  let h=buildDefs();
  // Inner subtle recess behind tiles
  h+=rect(-2,-2,444,444,'var(--board-groove)',7);
  // Subtle goal-edge strips matching each active seat
  for(let i=0;i<S.n;i++)h+=goalBar(seat(i));
  // 9x9 maple tiles with subtle checker modulation and top edge highlight
  for(let y=0;y<9;y++)for(let x=0;x<9;x++){
    const fill=(x+y)%2?'url(#tileB)':'url(#tileA)';
    h+=rect(x*50,y*50,40,40,fill,4.5,`stroke="var(--board-tile-edge)" stroke-width="0.6"`);
  }
  // Valid move target indicators
  if(myTurn()&&mode==='move'){
    const tc=seat(S.turn).col;
    for(const [x,y] of moves(S.turn)){
      const cx=x*50+20,cy=y*50+20;
      h+=`<g class="move-target"><circle cx="${cx}" cy="${cy}" r="14" fill="${tc}" fill-opacity=".22" stroke="${tc}" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${cx}" cy="${cy}" r="5" fill="${tc}"/></g>`;
    }
  }
  // Placed walls: dark beveled wood bar + colored inlay strip
  for(const w of S.walls){
    const s=seat(w.by),[x,y,wd,ht]=wallCoords(w);
    const body=w.o==='H'?'url(#wallBodyH)':'url(#wallBodyV)';
    const inlay=w.o==='H'?rect(x+8,y+3.5,wd-16,3,s.col,1.5):rect(x+3.5,y+8,3,ht-16,s.col,1.5);
    h+=`<g filter="url(#wallShadow)">${rect(x,y,wd,ht,body,3.5,`stroke="${s.col}" stroke-width="1" stroke-opacity=".55"`)}${inlay}</g>`;
  }
  // Wall preview ghost (hatch + dashed red border when illegal for non-color cue)
  if(preview){
    const ok=legal(preview);
    if(ok){
      const sc=seat(S.turn);
      h+=wallSvg(preview,sc.col,`opacity=".82" stroke="#fff" stroke-width="1.5" stroke-dasharray="6 3"`);
    }else{
      const [x,y,wd,ht]=wallCoords(preview);
      h+=`${rect(x,y,wd,ht,'url(#badHatch)',3.5,`stroke="#d94a4a" stroke-width="2" stroke-dasharray="5 3"`)}`;
    }
  }
  const rot=viewRot();
  // Pawns: active halo + lacquered 3D token (counter-rotate lighting so sheen stays top-left)
  S.p.forEach(([x,y],i)=>{
    const s=seat(i),cx=x*50+20,cy=y*50+20;
    const isTurn=S.win===null&&i===S.turn;
    const isWin=S.win===i;
    if(isTurn||isWin){
      h+=`<circle cx="${cx}" cy="${cy}" r="19" fill="none" stroke="${s.col}" stroke-width="${isWin?3:2.2}" class="active-halo"/>`;
    }
    h+=`<g transform="rotate(${-rot} ${cx} ${cy})" filter="url(#pawnShadow)">
      <circle cx="${cx}" cy="${cy}" r="14.5" fill="url(#pawn-${s.key})" stroke="#1d140e" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="11.2" fill="none" stroke="${s.hi}" stroke-opacity=".45" stroke-width="1"/>
      <ellipse cx="${cx-3.8}" cy="${cy-4.8}" rx="4.2" ry="2.4" fill="#fff" fill-opacity=".45" transform="rotate(-28 ${cx-3.8} ${cy-4.8})"/>
    </g>`;
  });
  const board=$('b'),bv=$('boardView');
  if(bv){
    bv.setAttribute('transform',`rotate(${rot} 220 220)`);
    bv.innerHTML=h;
  }else{
    board.innerHTML=h;
  }
  board.dataset.mode=mode;
  const flipBtn=$('flipBtn');
  if(flipBtn)flipBtn.setAttribute('aria-pressed',String(manualFlip));

  // Status HUD
  const t=seat(S.turn);
  const won=S.win!==null;
  const headSeat=won?seat(S.win):t;
  const headText=won?`🏆 ${headSeat.name} wins!`:`${t.name}'s turn`;
  const tag=won?'':(kinds[S.turn]==='bot'?'<span class="turn-tag">AI</span>':(role&&role!=='lobby'&&S.turn===mySeat?'<span class="turn-tag">You</span>':''));
  const you=role&&role!=='lobby'?`You are ${seat(mySeat).name}. `:'';
  const goalSide=visualEdge(t.edge,rot);
  const hint=won?'Press New game to play again.':mode==='move'?`${you}Reach the ${goalSide} ${t.name} edge`:!S.left[S.turn]?'No walls left — switch to Move':!preview?'Tap between tiles to preview a wall':legal(preview)?'Press Place wall to confirm':'Blocked or cuts off a path';

  const chips=S.p.map((_,i)=>{
    const ps=seat(i);
    const active=(won?S.win===i:S.turn===i);
    const badge=kinds[i]==='bot'?' AI':(role&&role!=='lobby'&&i===mySeat?' ★':'');
    const wallLabel=`${S.left[i]} wall${S.left[i]===1?'':'s'} left`;
    return `<span class="seat-chip${active?' is-active':''}" data-seat="${ps.key}">
      <span class="chip-dot" aria-hidden="true"></span>
      <span>${ps.name}${badge}</span>
      <span class="chip-walls" aria-label="${wallLabel}" title="${wallLabel}"><span class="chip-walls-ico" aria-hidden="true"></span>${S.left[i]}</span>
    </span>`;
  }).join('');

  $('msg').innerHTML=`
    <div class="turn-line${won?' turn-win':''}" data-seat="${headSeat.key}" aria-live="polite">
      ${won?'':`<span class="turn-dot" aria-hidden="true"></span>`}
      <span>${headText}</span>
      ${tag}
    </div>
    <div class="seats-strip" aria-label="Remaining walls">${chips}</div>
    <div class="hint-line">${hint}</div>`;

  const canPlace=!!(myTurn()&&preview&&S.left[S.turn]&&legal(preview));
  $('ok').disabled=!canPlace;

  for(const [id,m] of [['mMove','move'],['mH','H'],['mV','V']]){
    const el=$(id),on=mode===m;
    el.classList.toggle('on',on);
    el.setAttribute('aria-pressed',String(on));
  }
}

$('b').onclick=e=>{
  if(!myTurn())return;
  const target=$('boardView')||$('b');
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(target.getScreenCTM().inverse());
  if(mode==='move'){submit({m:[Math.floor((pt.x+5)/50),Math.floor((pt.y+5)/50)]});return}
  const f=v=>Math.max(0,Math.min(7,Math.round((v-45)/50)));
  const o=viewRot()%180?(mode==='H'?'V':'H'):mode;
  preview={o,c:f(pt.x),r:f(pt.y)};draw();
};
if($('flipBtn'))$('flipBtn').onclick=()=>{manualFlip=!manualFlip;draw()};
const setMode=m=>{mode=m;preview=null;draw()};
$('mMove').onclick=()=>setMode('move');$('mH').onclick=()=>setMode('H');$('mV').onclick=()=>setMode('V');
$('ok').onclick=()=>{if(preview)submit({w:preview})};

function leave(){
  clearTimeout(timer);const old=peer;peer=null;role=null;conns=[];manualFlip=false;
  if(old)old.destroy();
  $('start').hidden=true;$('net').textContent='';
}
function localGame(){
  leave();const n=+$('count').value;S=fresh(n);
  kinds=S.p.map((_,i)=>i&&$('who').value==='bot'?'bot':'human');
  after();
}
$('new').onclick=localGame;$('count').onchange=localGame;$('who').onchange=localGame;

const PREFIX='blocade-room-v1-';
const makePeer=id=>new Peer(id,window.PEER_OPTIONS||{});
const say=t=>$('net').textContent=t;
let audio=null;
function beep(){
  navigator.vibrate?.(200);
  if(!audio)return;
  const o=audio.createOscillator();o.frequency.value=880;o.connect(audio.destination);o.start();o.stop(audio.currentTime+.2);
}
function lobby(news=''){
  const names=[0,...conns.map(c=>c.seat)].map(i=>seat(i).name+(i?'':' (you)')).join(', ');
  say(`${news}Room code: ${room}. Joined ${1+conns.length} of ${S.n}: ${names}. Empty places become computer players.`);
}
function hostRoom(){
  leave();
  // Sound must be switched on by a tap, so do it when the room is created.
  try{audio=audio||new AudioContext();audio.resume()}catch(e){}
  if(!window.Peer)return say('Online play could not load. Check your internet.');
  S=fresh(+$('count').value);kinds=S.p.map(()=>'human');role='lobby';mySeat=0;draw();
  room=String(10000+Math.floor(Math.random()*90000));
  const me=peer=makePeer(PREFIX+room);say('Creating room…');
  let started=false;
  me.on('open',()=>{lobby();$('start').hidden=false});
  me.on('error',e=>{if(peer===me)say(e.type==='unavailable-id'?'Code already in use. Press Create room again.':'Connection problem: '+e.type)});
  me.on('connection',c=>{
    c.on('open',()=>{
      if(peer!==me)return;
      if(started||conns.length>=S.n-1){c.send({t:'full'});return}
      conns.push(c);c.seat=conns.length;c.send({t:'wait',room});lobby(`${seat(c.seat).name} joined! `);beep();
    });
    c.seen=Date.now();
    c.on('data',d=>{
      c.seen=Date.now();
      if(peer===me&&started&&d&&d.t==='act'&&conns.includes(c)&&c.seat===S.turn&&kinds[S.turn]==='human'&&apply(d.a))after();
    });
    c.on('close',()=>{
      if(peer!==me||!conns.includes(c))return;
      conns=conns.filter(x=>x!==c);
      if(started){kinds[c.seat]='bot';say(`${seat(c.seat).name} left. The computer plays for them.`);after()}
      else{const gone=seat(c.seat).name;conns.forEach((x,i)=>x.seat=i+1);lobby(`${gone} left. `)}
    });
  });
  $('start').onclick=()=>{
    kinds=S.p.map((_,i)=>i===0||conns.some(c=>c.seat===i)?'human':'bot');
    started=true;role='host';$('start').hidden=true;say(`Room ${room}: game started`);after();
  };
}
function joinRoom(){
  const code=$('code').value.trim();
  leave();
  if(!/^\d{5}$/.test(code))return say('Type the 5-digit room code.');
  if(!window.Peer)return say('Online play could not load. Check your internet.');
  role='lobby';draw();say('Connecting…');
  const me=peer=makePeer(undefined);
  me.on('error',e=>{if(peer===me)say(e.type==='peer-unavailable'?'Room not found. Check the code.':'Connection problem: '+e.type)});
  me.on('open',()=>{
    const c=me.connect(PREFIX+code,{reliable:true});conns=[c];c.seen=Date.now();
    c.on('data',d=>{
      c.seen=Date.now();
      if(peer!==me)return;
      if(d.t==='wait')say('Joined room '+d.room+'. Waiting for the host to start.');
      if(d.t==='full')say('That room is full or already started.');
      if(d.t==='state'){S=d.S;kinds=d.kinds;mySeat=d.seat;role='guest';preview=null;mode='move';say('Room '+code);draw()}
    });
    c.on('close',()=>{if(peer===me){role='lobby';say('The host left. Start a new game.');draw()}});
  });
}
// Heartbeat: a phone that closes the page does not always say goodbye.
setInterval(()=>conns.forEach(c=>{
  if(c.open)c.send({t:'ping'});
  if(c.seen&&Date.now()-c.seen>30000){c.seen=0;c.close()}
}),3000);
addEventListener('pagehide',()=>{if(peer)peer.destroy()});
$('host').onclick=hostRoom;$('join').onclick=joinRoom;
localGame();
// The preview inside Claude does not allow direct connections between devices.
if(window.claude){$('online').hidden=true;$('net').textContent='Online rooms work once this file is hosted on a website.'}
