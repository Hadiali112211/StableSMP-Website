const test=require('node:test');const assert=require('node:assert/strict');
process.env.WEB_SESSION_SECRET='x'.repeat(64);
const {token,verify,cookie}=require('../api/_portal');
test('session tokens are purpose-bound and expire',()=>{const t=token({type:'session',id:'123456789012345678'});assert.equal(verify(t,'session').id,'123456789012345678');assert.equal(verify(t,'oauth'),null);assert.equal(verify(token({type:'session'},-1),'session'),null)});
test('tampered token is rejected and cookies are secure',()=>{const t=token({type:'session',id:'123456789012345678'});assert.equal(verify(t+'x','session'),null);assert.match(cookie('a','b',60),/HttpOnly; Secure; SameSite=Lax/)});
test('missing secret fails closed',()=>{const s=process.env.WEB_SESSION_SECRET;delete process.env.WEB_SESSION_SECRET;assert.throws(()=>token({type:'session'}));assert.equal(verify('a.b','session'),null);process.env.WEB_SESSION_SECRET=s});
const handler=require('../api/portal');
function response(){return {statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.statusCode=code;return this},json(body){this.body=body;return this},send(body){this.body=body;return this},end(){}}}
test('private endpoints fail without login or correct origin',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';
 const missing=response();await handler({method:'POST',query:{action:'tickets'},headers:{origin:'https://stable.example'},body:{}},missing);assert.equal(missing.statusCode,401);
 const invalid=response();await handler({method:'POST',query:{action:'tickets'},headers:{origin:'https://other.example'},body:{}},invalid);assert.equal(invalid.statusCode,403);
});
test('proxy replaces client-supplied identity and action with authenticated values',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch;let sent;
 global.fetch=async(url,options)=>{sent=JSON.parse(options.body);assert.equal(new URL(url).pathname,'/internal/portal');return {status:200,json:async()=>({ok:true})}};
 try{const res=response();await handler({method:'POST',query:{action:'tickets'},headers:{origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})},body:{userId:'999999999999999999',action:'logs'}},res);assert.equal(res.statusCode,200);assert.equal(sent.userId,'123456789012345678');assert.equal(sent.action,'tickets')}finally{global.fetch=original}
});
test('dashboard and permission directory use the same protected proxy and reject unknown mutations',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch;const calls=[];
 global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{
  const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
  for(const action of ['dashboard','permissionDirectory']){
   const missing=response();await handler({method:'POST',query:{action},headers:{origin:'https://stable.example'},body:{}},missing);assert.equal(missing.statusCode,401);
   const r=response();await handler({method:'POST',query:{action},headers,body:{action:'toggle',userId:'999999999999999999'}},r);assert.equal(r.statusCode,200);assert.equal(calls.at(-1).action,action);assert.equal(calls.at(-1).userId,'123456789012345678');
  }
  const unknown=response();await handler({method:'POST',query:{action:'notAllowedMutation'},headers,body:{}},unknown);assert.equal(unknown.statusCode,404);
 }finally{global.fetch=original}
});
test('dashboard references existing local assets and keeps public site entry',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'portal.html'),'utf8');
 for(const [,asset] of html.matchAll(/(?:src|href)="(\/(?:assets|scripts|styles)\/[^"]+)"/g))assert.ok(fs.existsSync(path.join(root,asset)),asset);
 assert.match(fs.readFileSync(path.join(root,'index.src.html'),'utf8'),/href="\/portal.html"/);
 assert.match(html,/id="login-shell"/);assert.match(html,/data-view="permissions" hidden/);
});
test('phase 6B.2 management actions require same-origin authenticated identity',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch;const calls=[];
 global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{
  const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
  for(const action of ['configDirectory','configWrite','commandDirectory','commandWrite','serverDirectory','serverWrite','whitelistDirectory','whitelistWrite','logDirectory','logWrite']){
   const missing=response();await handler({method:'POST',query:{action},headers:{origin:'https://stable.example'},body:{}},missing);assert.equal(missing.statusCode,401);
   const cross=response();await handler({method:'POST',query:{action},headers:{...headers,origin:'https://evil.example'},body:{}},cross);assert.equal(cross.statusCode,403);
   const r=response();await handler({method:'POST',query:{action},headers,body:{userId:'999999999999999999',action:'toggle',data:{confirm:true}}},r);assert.equal(r.statusCode,200);assert.equal(calls.at(-1).action,action);assert.equal(calls.at(-1).userId,'123456789012345678');
  }
 }finally{global.fetch=original}
});
test('phase 6B.3 operations use authenticated proxy and reject cross-origin writes',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch;const calls=[];
 global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{
  const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
  for(const action of ['playerDirectory','playerHistory','playerInspect','staffDirectory','staffDetail','staffStrikeWrite','staffMovementWrite','gameReportDirectory','gameReportResolve','discordCaseDirectory','discordModerationWrite']){
   const no=response();await handler({method:'POST',query:{action},headers:{origin:headers.origin},body:{}},no);assert.equal(no.statusCode,401);
   const cross=response();await handler({method:'POST',query:{action},headers:{...headers,origin:'https://evil.example'},body:{}},cross);assert.equal(cross.statusCode,403);
   const yes=response();await handler({method:'POST',query:{action},headers,body:{userId:'999999999999999999',action:'toggle',data:null}},yes);assert.equal(yes.statusCode,200);assert.equal(calls.at(-1).action,action);assert.equal(calls.at(-1).userId,'123456789012345678');
  }
 }finally{global.fetch=original}
});
test('phase 6B.4 ticket endpoints enforce authenticated origin and identity',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch;const calls=[];
 global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{
  const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
  for(const action of ['ticketSettings','ticketSettingsWrite','ticketMetrics','ticketFaq','ticketFaqWrite','ticketArchives','ticketArchivePage','ticketArchiveCreate','reply','action']){
   const no=response();await handler({method:'POST',query:{action},headers:{origin:headers.origin},body:{}},no);assert.equal(no.statusCode,401);
   const cross=response();await handler({method:'POST',query:{action},headers:{...headers,origin:'https://evil.example'},body:{}},cross);assert.equal(cross.statusCode,403);
   const yes=response();await handler({method:'POST',query:{action},headers,body:{userId:'999999999999999999',action:'toggle',data:{confirm:true}}},yes);assert.equal(yes.statusCode,200);assert.equal(calls.at(-1).action,action);assert.equal(calls.at(-1).userId,'123456789012345678');
  }
 }finally{global.fetch=original}
});
test('phase 6B.5 Studio actions use same-origin Discord identity',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch,calls=[];global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
 for(const action of ['studioDirectory','studioTemplate','studioSave','studioPreview','studioHistory','studioRestore','studioDelete','studioPublish','studioAssets','studioAssetWrite','studioLogBindings','studioLogBind']){
  const no=response();await handler({method:'POST',query:{action},headers:{origin:headers.origin},body:{}},no);assert.equal(no.statusCode,401);
  const cross=response();await handler({method:'POST',query:{action},headers:{...headers,origin:'https://evil.example'},body:{}},cross);assert.equal(cross.statusCode,403);
  const ok=response();await handler({method:'POST',query:{action},headers,body:{userId:'999999999999999999',data:{confirm:true}}},ok);assert.equal(ok.statusCode,200);assert.equal(calls.at(-1).userId,'123456789012345678');assert.equal(calls.at(-1).action,action);
 }}finally{global.fetch=original}
});
test('phase 6B.6 automation is scoped to same-origin authenticated identity',async()=>{
 process.env.WEB_ORIGIN='https://stable.example';process.env.STABLECORE_API_URL='https://bot.example';process.env.WEB_BRIDGE_SECRET='b'.repeat(64);
 const original=global.fetch,calls=[];global.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return {status:200,json:async()=>({ok:true})}};
 try{const headers={origin:'https://stable.example',cookie:'sc_session='+token({type:'session',id:'123456789012345678'})};
 for(const action of ['automationDirectory','automationSave','automationDelete','automationPreview','permissionWrite','workspaceSearch','systemHealth']){
  const no=response();await handler({method:'POST',query:{action},headers:{origin:headers.origin},body:{}},no);assert.equal(no.statusCode,401);
  const cross=response();await handler({method:'POST',query:{action},headers:{...headers,origin:'https://evil.example'},body:{}},cross);assert.equal(cross.statusCode,403);
  const ok=response();await handler({method:'POST',query:{action},headers,body:{userId:'999999999999999999',data:{confirm:true}}},ok);assert.equal(ok.statusCode,200);assert.equal(calls.at(-1).userId,'123456789012345678');assert.equal(calls.at(-1).action,action);
 }}finally{global.fetch=original}
});
