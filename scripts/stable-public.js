'use strict';
(function(){
 const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 const lb=document.getElementById('page-leaderboard'),health=document.getElementById('page-health');
 if(!lb&&!health)return;
 const panel=(parent,title)=>{const box=make('section',null,'sc-enhance');box.append(make('h2',title));const state=make('p','Connecting to StableCore…');box.append(state);parent.prepend(box);return {box,state}};
 const a=lb&&panel(lb,'StableCore player statistics'),b=health&&panel(health,'StableCore status history');
 async function load(){
  try{const r=await fetch('/api/portal?action=publicStats',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();
   if(a){a.state.textContent=d.players.length?'Observed in-game statistics · sorted by kills':'No player statistics collected yet.';const table=make('table'),head=make('tr');for(const h of ['Player','Kills','Deaths','Playtime'])head.append(make('th',h));table.append(head);for(const p of d.players){const row=make('tr');for(const v of [p.name,p.kills,p.deaths,Math.round(Number(p.playtime_seconds)/3600*10)/10+'h'])row.append(make('td',String(v)));table.append(row)}a.box.querySelector('table')?.remove();a.box.append(table)}
   if(b){b.state.textContent=d.live?'Live Minecraft connection':'Live server telemetry unavailable';b.box.querySelector('.sc-grid')?.remove();const hist=d.history||[],up=hist.length?Math.round(hist.filter(x=>x.online).length/hist.length*100)+'%':'—';const grid=make('div',null,'sc-grid');for(const [k,v] of [['Players',d.live?.players??'—'],['TPS',d.live?.tps??'—'],['MSPT',d.live?.mspt??'—'],['24h sampled uptime',up],['24h peak players',hist.length?Math.max(...hist.map(x=>x.players)):'—']]){const stat=make('div',null,'sc-stat');stat.append(make('strong',String(v)),make('span',k));grid.append(stat)}b.box.append(grid)}
  }catch{for(const p of [a,b])if(p)p.state.textContent='StableCore live data unavailable. Configure the bot bridge to connect.'}
 }
 let started=false;const enter=()=>{if(['#leaderboard','#health'].includes(location.hash)){if(!started){started=true;load()}else load()}};addEventListener('hashchange',enter);enter();setInterval(()=>{if(!document.hidden&&['#leaderboard','#health'].includes(location.hash))load()},60000);
})();
