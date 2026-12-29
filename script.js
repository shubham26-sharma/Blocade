const $=i=>document.getElementById(i);
const DIR=[[0,-1],[0,1],[-1,0],[1,0]];
const SEAT={
 blue:{name:'Blue',col:'#4db8ff',at:[4,8],goal:(x,y)=>y===0},
 green:{name:'Green',col:'#5fd07a',at:[0,4],goal:x=>x===8},
 red:{name:'Red',col:'#ff5d5d',at:[4,0],goal:(x,y)=>y===8},
 yellow:{name:'Yellow',col:'#ffd23f',at:[8,4],goal:x=>x===0}};
const ORDER={2:['blue','red'],4:['blue','green','red','yellow']};
let S,kinds,mode='move',preview=null,timer=null;
let peer=null,role=null,conns=[],mySeat=0,room='';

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
const rect=(x,y,w,h,f,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${f}" ${extra}/>`;
const wallSvg=(w,f,extra)=>w.o==='H'?rect(w.c*50,w.r*50+40,90,10,f,extra):rect(w.c*50+40,w.r*50,10,90,f,extra);
function draw(){
  let h='';
  for(let y=0;y<9;y++)for(let x=0;x<9;x++)h+=rect(x*50,y*50,40,40,'#dcc29c');
  if(myTurn()&&mode==='move')for(const [x,y] of moves(S.turn))h+=`<circle cx="${x*50+20}" cy="${y*50+20}" r="8" fill="${seat(S.turn).col}" stroke="#333"/>`;
  for(const w of S.walls)h+=wallSvg(w,'#2b1a0e',`stroke="${seat(w.by).col}" stroke-width="2"`);
  if(preview)h+=wallSvg(preview,legal(preview)?seat(S.turn).col:'#888','opacity=".75"');
  S.p.forEach(([x,y],i)=>h+=`<circle cx="${x*50+20}" cy="${y*50+20}" r="15" fill="${seat(i).col}" stroke="#222" stroke-width="3"/>`);
  $('b').innerHTML=h;
  const t=seat(S.turn),head=S.win!==null?`${seat(S.win).name} wins!`:`<span style="color:${t.col}">${t.name}'s turn${kinds[S.turn]==='bot'?' (computer)':''}</span>`;
  const you=role&&role!=='lobby'?`You are ${seat(mySeat).name}. `:'';
  const hint=mode==='move'?`${you}Goal: cross to the opposite side`:!S.left[S.turn]?'No walls left, choose Move':!preview?'Tap the board to preview a wall':legal(preview)?'Press Place wall':'Not allowed there';
  $('msg').innerHTML=`${head}<br><small>${S.p.map((_,i)=>`<span style="color:${seat(i).col}">${seat(i).name}: ${S.left[i]}</span>`).join(' · ')} walls</small><br><small>${hint}</small>`;
  $('ok').style.visibility=myTurn()&&preview&&S.left[S.turn]&&legal(preview)?'visible':'hidden';
  for(const [id,m] of [['mMove','move'],['mH','H'],['mV','V']])$(id).className=mode===m?'on':'';
}
$('b').onclick=e=>{
  if(!myTurn())return;
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform($('b').getScreenCTM().inverse());
  if(mode==='move'){submit({m:[Math.floor((pt.x+5)/50),Math.floor((pt.y+5)/50)]});return}
  const f=v=>Math.max(0,Math.min(7,Math.round((v-45)/50)));
  preview={o:mode,c:f(pt.x),r:f(pt.y)};draw();
};
const setMode=m=>{mode=m;preview=null;draw()};
$('mMove').onclick=()=>setMode('move');$('mH').onclick=()=>setMode('H');$('mV').onclick=()=>setMode('V');
$('ok').onclick=()=>{if(preview)submit({w:preview})};

function leave(){
  clearTimeout(timer);const old=peer;peer=null;role=null;conns=[];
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
function lobby(){say(`Room code: ${room}. Joined: ${1+conns.length} of ${S.n}. Empty places become computer players.`)}
function hostRoom(){
  leave();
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
      conns.push(c);c.seat=conns.length;c.send({t:'wait',room});lobby();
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
      else{conns.forEach((x,i)=>x.seat=i+1);lobby()}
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
