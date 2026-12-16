// Marvel: Kallanum Policeum — authoritative game server. Run: npm i && npm start
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const MIN=5,MAX=20,ROUNDS=10;
// name, desc, power, text, kind: info|ctrl|self|passive, needs target
const R=[
['Iron Man','Genius inventor and armored hero.','Tactical Scan','Check if a player is a hero or villain.','info',1,1000],
['Scarlet Witch','Powerful magic user who can alter reality.','Reality Shift','Protect a player from one information power.','prot',1,800],
['Doctor Strange','Master of the mystic arts.','Time Vision','Learn one player who is NOT the hidden target.','info',0,600],
['Captain America','Super-soldier known for courage and leadership.','Strategic Judgment','Investigator: get one extra clue (a player who is NOT the hidden target).','info',0,500],
['Loki','Trickster known for deception.','Illusion','Hide one information result about yourself.','self',0,1000],
['Hulk','Powerful hero with extraordinary strength.','Power Smash','Cancel one power that targets you.','self',0,400],
['Thor','Thunder-wielding Asgardian hero.','Thunder Strike',"Disable a player's power for the round.",'ctrl',1,400],
['Spider-Man','Quick-witted hero with danger sense.','Spider-Sense','Passive: alerted whenever a power targets you.','passive',0,400],
['Thanos','Cosmic warlord seeking ultimate control.','Infinity Control',"Block a player's power for the round.",'ctrl',1,400],
['Black Panther','Wakandan protector.','Vibranium Shield','Block one power that targets you.','self',0,400],
['Deadpool','Unpredictable mercenary.','Regeneration','Restore a player whose power was blocked or cancelled.','heal',1,400],
['Ultron','AI with a machine-driven agenda.','System Hack','Check if a player has used their power.','info',1,400],
['Black Widow','Highly trained spy.','Secret Investigation','Check if a player has used their power.','info',1,400],
['Hawkeye','Expert archer.','Precision Target','Learn if a player is a hero or villain.','info',1,400],
['Ant-Man','Hero who can change size.','Shrink Mode','Become immune to one information scan.','self',0,400],
['Vision','Synthezoid hero.','Phase Shift','Avoid one power that targets you.','self',0,400],
['Wolverine','Mutant known for resilience.','Healing Factor','Remove a disable/restriction from yourself (works even when disabled).','self',0,400],
['Magneto','Mutant who controls magnetism.','Magnetic Control',"Prevent a player from using their power.",'ctrl',1,400],
['Star-Lord','Space adventurer.','Cosmic Trick','Learn a random limited clue about another player.','info',0,400],
['Green Goblin','Villain with gear and misdirection.','Goblin Trap',"Restrict a player's power for the round.",'ctrl',1,400]];
const C={};R.forEach(r=>C[r[0]]={name:r[0],desc:r[1],power:r[2],text:r[3],kind:r[4],needs:!!r[5],pts:r[6]});
const VILL=new Set(['Loki','Thanos','Ultron','Magneto','Green Goblin']);
const cat=c=>VILL.has(c)?'villain':'hero';
const rooms=new Map();
const pick=a=>a[crypto.randomInt(a.length)];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const log=(r,e)=>r.log.push({round:r.round,t:Date.now(),...e});
const pub=(r,m)=>{r.feed.push(m);if(r.feed.length>60)r.feed.shift()};
 
function lineup(n){const rest=shuffle(R.map(x=>x[0]).filter(x=>x!=='Captain America'&&x!=='Loki')).slice(0,n-2);return shuffle(['Captain America','Loki',...rest])}
function startRound(r){
  const ps=[...r.players.values()],cs=lineup(ps.length);
  ps.forEach((p,i)=>Object.assign(p,{char:cs[i],used:false,disabled:false,shield:0,infoShield:0,conceal:0,blocked:false,clues:[]}));
  r.round++;r.phase='round';r.feed=[];r.result=null;log(r,{e:'start',lineup:ps.map(p=>[p.id,p.char])});
  pub(r,`Round ${r.round} begins. Discuss, use powers, and find the hidden target!`);
}
// Returns true if a targeting power gets through; applies protections + Spider-Sense.
function hit(t,kind,by){
  if(t.char==='Spider-Man')t.clues.push('Spider-Sense: a power was just aimed at you!');
  if(t.shield>0){t.shield--;by.blocked=true;t.clues.push('Your protective power stopped an incoming power.');return false}
  if(kind==='info'&&t.infoShield>0){t.infoShield--;by.blocked=true;return false}
  return true}
function usePower(r,p,tid){
  if(r.phase!=='round')return'Round is not active.';
  const c=C[p.char];
  if(c.kind==='passive')return'This power is passive.';
  if(p.used)return'Power already used this round.';
  if(p.disabled&&p.char!=='Wolverine')return'Your power is disabled.';
  let t=null;
  if(c.needs){t=r.players.get(tid);
    if(!t||(t.id===p.id&&p.char!=='Scarlet Witch'))return'Invalid target.'}
  p.used=true;pub(r,`⚡ ${p.char} uses the power`);log(r,{e:'power',by:p.id,char:p.char,target:tid||null});
  const say=m=>p.clues.push(`${c.power}: ${m}`),fail=()=>say('Your power was blocked.');
  const info=f=>{if(!hit(t,'info',p))return fail();
    if(t.char==='Loki'&&t.conceal>0){t.conceal--;return say('No clear result.')}say(f())};
  switch(p.char){
   case'Iron Man':case'Hawkeye':info(()=>`${t.name} is a ${cat(t.char)}.`);break;
   case'Ultron':case'Black Widow':info(()=>`${t.name} has ${t.used?'':'not '}used their power.`);break;
   case'Doctor Strange':case'Captain America':{const o=shuffle([...r.players.values()].filter(x=>x.char!=='Loki'&&x.id!==p.id));
     say(o.length?`${o[0].name} is NOT the hidden target.`:'No clue available.');break}
   case'Star-Lord':{const x=pick([...r.players.values()].filter(x=>x.id!==p.id));say(`${x.name} is a ${cat(x.char)}.`);break}
   case'Scarlet Witch':t.infoShield++;if(t.id!==p.id)t.clues.push('Reality Shift protects you from one information power.');say('Shield placed.');break;
   case'Loki':p.conceal++;say('Illusion ready.');break;
   case'Hulk':case'Black Panther':case'Vision':p.shield++;say('Shield ready.');break;
   case'Ant-Man':p.infoShield++;say('Immune to one scan.');break;
   case'Wolverine':p.disabled=false;say('Restrictions removed.');break;
   case'Thor':case'Thanos':case'Magneto':case'Green Goblin':
     if(!hit(t,'ctrl',p))return fail(),null;
     t.disabled=true;t.clues.push('Your power was disabled for this round.');say(`${t.name}'s power is disabled.`);break;
   case'Deadpool':if(!hit(t,'ctrl',p))return fail(),null;
     if(t.blocked||t.disabled){t.used=false;t.blocked=false;t.disabled=false;t.clues.push('Regeneration restored your power!');say(`${t.name}'s power was restored.`)}
     else say('Nothing to restore.');break;
  }return null}
function guess(r,p,tid){
  if(r.phase!=='round')return'Round is not active.';
  if(p.char!=='Captain America')return'Only the investigator may guess.';
  const t=r.players.get(tid);if(!t||t.id===p.id)return'Invalid suspect.';
  const found=t.char==='Loki',pts={};
  r.players.forEach(x=>{pts[x.id]=x.char==='Captain America'?(found?500:0):x.char==='Loki'?(found?0:1000):C[x.char].pts});
  r.players.forEach(x=>x.score+=pts[x.id]);
  r.phase='reveal';
  r.result={found,suspect:t.id,round:r.round,cards:[...r.players.values()].map(x=>({id:x.id,name:x.name,char:x.char,used:x.used,pts:pts[x.id]}))};
  r.history.push({round:r.round,found,pts});log(r,{e:'guess',by:p.id,suspect:t.id,found,pts});
  pub(r,found?'Captain America found Loki!':'Wrong guess — Loki escapes!');return null}
function nextRound(r){
  if(r.round>=r.total){const s=[...r.players.values()].map(p=>p.score).sort((a,b)=>b-a);
    if(s[0]===s[1])r.total++;else{r.phase='end';return}}
  startRound(r)}
function view(r,p){
  const c=p.char&&r.phase!=='lobby'?C[p.char]:null;
  return{t:'state',me:p.id,code:r.code,host:r.host===p.id,phase:r.phase,round:r.round,total:r.total,min:MIN,
   players:[...r.players.values()].map(x=>({id:x.id,name:x.name,ready:x.ready,online:!!x.ws,score:x.score})),
   card:c&&{...c,objective:p.char==='Captain America'?'You are the INVESTIGATOR. Find the hidden target with one final guess.':p.char==='Loki'?'You are the HIDDEN TARGET. Avoid being identified.':'Help find the hidden target.',used:p.used,disabled:p.disabled},
   clues:p.clues||[],feed:r.feed,result:r.result,history:r.history}}
function push(r){r.players.forEach(p=>p.ws&&p.ws.readyState===1&&p.ws.send(JSON.stringify(view(r,p))))}
const EMO=['👍','😂','😮','🤔','🔥','😡','👀','🙏'];
function react(r,p,e){const n=Date.now();if(!EMO.includes(e)||r.phase==='lobby'||n-(p.lastR||0)<1000)return;p.lastR=n;pub(r,`${p.name} ${e}`)}
 
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,s)=>{const f=path.join(__dirname,'public',q.url==='/'?'index.html':path.normalize(q.url).replace(/^(\.\.[\/\\])+/,''));
  fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end('Not found')}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'text/plain'});s.end(d)})});
const wss=new WebSocketServer({server:srv});
wss.on('connection',ws=>{
  let r=null,p=null;const err=m=>ws.send(JSON.stringify({t:'error',m}));
  const attach=(rm,pl)=>{r=rm;p=pl;if(p.ws&&p.ws!==ws)p.ws.close();p.ws=ws;ws.send(JSON.stringify({t:'session',token:p.token}));push(r)};
  ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}
    const name=String(m.name||'').trim().slice(0,16);
    if(m.t==='create'||m.t==='join'){
      if(!name)return err('Enter a name.');
      if(m.t==='create'){let code;do code=crypto.randomInt(1e5,1e6).toString();while(rooms.has(code));
        r={code,host:null,players:new Map(),phase:'lobby',round:0,total:ROUNDS,feed:[],log:[],history:[],result:null};rooms.set(code,r)}
      else{r=rooms.get(String(m.code||'').trim());if(!r)return err('Room not found.');
        if(r.phase!=='lobby')return err('Game already started.');if(r.players.size>=MAX)return err('Room is full.');
        if([...r.players.values()].some(x=>x.name.toLowerCase()===name.toLowerCase()))return err('Name taken.')}
      p={id:crypto.randomUUID().slice(0,8),token:crypto.randomUUID(),name,ws:null,ready:false,score:0,char:null,clues:[]};
      r.players.set(p.id,p);if(!r.host)r.host=p.id;return attach(r,p)}
    if(m.t==='resume'){for(const rm of rooms.values())for(const pl of rm.players.values())if(pl.token===m.token)return attach(rm,pl);return err('Session expired.')}
    if(!r||!p)return;
    let e=null;
    switch(m.t){
     case'ready':if(r.phase==='lobby'){p.ready=!p.ready}break;
     case'start':if(r.host!==p.id)e='Host only.';
       else if(r.phase!=='lobby')e='Already started.';
       else{const on=[...r.players.values()].filter(x=>x.ws);
         if(on.length<MIN)e=`Need at least ${MIN} players.`;else if(on.some(x=>!x.ready))e='Everyone must be ready.';
         else{[...r.players.values()].filter(x=>!x.ws).forEach(x=>r.players.delete(x.id));startRound(r)}}break;
     case'power':e=usePower(r,p,m.target);break;
     case'guess':e=guess(r,p,m.target);break;
     case'react':react(r,p,m.e);break;
     case'next':if(r.host!==p.id)e='Host only.';else if(r.phase==='reveal')nextRound(r);break;
     case'cancel':if(r.host===p.id&&r.phase==='round'){r.phase='lobby';r.round--;r.players.forEach(x=>x.ready=false)}break; // round not scored
    }
    if(e)err(e);push(r)});
  ws.on('close',()=>{if(p&&p.ws===ws){p.ws=null;if(r.phase==='lobby'){p.ready=false}push(r)}});
});
module.exports={lineup,C,R};
if(require.main===module)srv.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
 
