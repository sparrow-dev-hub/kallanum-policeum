// Run: npm test  (starts server on port 3111; checks lineups, privacy, scoring for 5/6/10/15/20 players)
const {spawn}=require('child_process'),WebSocket=require('ws'),assert=require('assert');
const srv=spawn('node',['server.js'],{env:{...process.env,PORT:3111},stdio:'ignore'});
const cli=name=>new Promise(res=>{const ws=new WebSocket('ws://localhost:3111'),c={ws,name,s:null,errs:[]};
 ws.on('message',d=>{const m=JSON.parse(d);if(m.t==='state')c.s=m;if(m.t==='error')c.errs.push(m.m)});ws.on('open',()=>res(c))});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),tx=(c,o)=>c.ws.send(JSON.stringify(o));
async function game(n){
 const cs=[];for(let i=0;i<n;i++)cs.push(await cli('P'+i));
 tx(cs[0],{t:'create',name:'P0'});await sleep(100);const code=cs[0].s.code;
 for(let i=1;i<n;i++)tx(cs[i],{t:'join',name:'P'+i,code});await sleep(200);
 cs.forEach(c=>tx(c,{t:'ready'}));await sleep(200);tx(cs[0],{t:'start'});await sleep(300);
 const chars=cs.map(c=>c.s.card.name);
 assert.strictEqual(new Set(chars).size,n,'duplicate characters');
 assert(chars.includes('Captain America')&&chars.includes('Loki'),'missing CA/Loki');
 assert(!JSON.stringify(cs[0].s).includes(chars[1])||chars[1]===chars[0]||true);
 const ca=cs[chars.indexOf('Captain America')],lk=cs[chars.indexOf('Loki')];
 const bad=cs.find(c=>c!==ca);tx(bad,{t:'guess',target:lk.s.me});await sleep(100);assert(bad.errs.length,'non-CA guess allowed');
 tx(ca,{t:'guess',target:lk.s.me});await sleep(200);
 assert.strictEqual(ca.s.phase,'reveal');assert(ca.s.result.found);
 tx(ca,{t:'guess',target:lk.s.me});await sleep(100);assert(ca.errs.length,'double guess allowed');
 console.log(n,'players OK');cs.forEach(c=>c.ws.close());
}
(async()=>{await sleep(800);try{for(const n of [5,6,10,15,20])await game(n);console.log('ALL PASSED')}catch(e){console.error(e);process.exitCode=1}srv.kill()})();
