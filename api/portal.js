const crypto=require('node:crypto');
const {token,verify,cookies,cookie,origin,bridge}=require('./_portal');
const discord='https://discord.com/api/v10';
const actions=new Set(['me','tickets','thread','create','reply','action','transcript','logs','overview','externalModeration','feedback','feedbackReview','modules','toggle','dashboard','permissionDirectory','permissionWrite','systemHealth','workspaceSearch','configDirectory','configWrite','commandDirectory','commandWrite','serverDirectory','serverWrite','whitelistDirectory','whitelistWrite','logDirectory','logWrite','playerDirectory','playerHistory','playerInspect','staffDirectory','staffDetail','staffStrikeWrite','staffMovementWrite','gameReportDirectory','gameReportResolve','discordCaseDirectory','discordModerationWrite','ticketSettings','ticketSettingsWrite','ticketMetrics','ticketFaq','ticketFaqWrite','ticketArchives','ticketArchivePage','ticketArchiveCreate','studioDirectory','studioTemplate','studioSave','studioPreview','studioHistory','studioRestore','studioDelete','studioPublish','studioAssets','studioAssetWrite','studioLogBindings','studioLogBind','automationDirectory','automationSave','automationDelete','automationPreview']);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const action=typeof req.query?.action==='string'?req.query.action:'';
 const c=cookies(req);
 const redirect=path=>{res.statusCode=303;res.setHeader('Location',path);res.end()};
 try{
  if(action==='publicStats'&&req.method==='GET'){
   const r=await bridge({action});if(r.ok)res.setHeader('Cache-Control','public, s-maxage=30, stale-while-revalidate=30');return res.status(r.status).json(await r.json());
  }
  if(action==='login'&&req.method==='GET'){
   const state=crypto.randomBytes(32).toString('base64url');
   const verifier=crypto.randomBytes(48).toString('base64url');
   const client=process.env.DISCORD_OAUTH_CLIENT_ID;
   if(!client||!process.env.DISCORD_OAUTH_CLIENT_SECRET)throw Error('Discord OAuth not configured');
   res.setHeader('Set-Cookie',cookie('sc_oauth',token({type:'oauth',state,verifier},600),600));
   const params=new URLSearchParams({client_id:client,redirect_uri:origin()+'/api/portal?action=callback',response_type:'code',scope:'identify',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
   return redirect('https://discord.com/oauth2/authorize?'+params);
  }
  if(action==='callback'&&req.method==='GET'){
   const pending=verify(c.sc_oauth,'oauth');
   res.setHeader('Set-Cookie',cookie('sc_oauth','',0));
   if(!pending||req.query.state!==pending.state||typeof req.query.code!=='string')return res.status(400).send('Login expired or invalid. Return to /portal.html and try again.');
   const r=await fetch(discord+'/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.DISCORD_OAUTH_CLIENT_ID,client_secret:process.env.DISCORD_OAUTH_CLIENT_SECRET,grant_type:'authorization_code',code:req.query.code,redirect_uri:origin()+'/api/portal?action=callback',code_verifier:pending.verifier}),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!r.ok)throw Error('Discord token exchange failed');
   const {access_token}=await r.json();
   const u=await fetch(discord+'/users/@me',{headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!u.ok)throw Error('Discord identity unavailable');
   const user=await u.json();if(!/^\d{15,25}$/.test(user.id))throw Error('Invalid identity');
   // No OAuth token or user-supplied identity stored in browser; bridge verifies membership on every operation.
   res.setHeader('Set-Cookie',[cookie('sc_oauth','',0),cookie('sc_session',token({type:'session',id:user.id},3600),3600)]);
   return redirect('/portal.html');
  }
  if(action==='logout'&&req.method==='POST'){
   if(req.headers.origin!==origin())return res.status(403).json({error:'Invalid origin'});
   res.setHeader('Set-Cookie',cookie('sc_session','',0));return res.status(200).json({ok:true});
  }
  if(req.method!=='POST'||!actions.has(action))return res.status(404).json({error:'Not found'});
  if(req.headers.origin!==origin())return res.status(403).json({error:'Invalid origin'});
  const session=verify(c.sc_session,'session');
  if(!session||!/^\d{15,25}$/.test(session.id))return res.status(401).json({error:'Log in with Discord first'});
  let data;
  try{if(typeof req.body==='string'&&Buffer.byteLength(req.body)>1048576)return res.status(413).json({error:'Body too large'});data=typeof req.body==='string'?JSON.parse(req.body):req.body||{}}catch{return res.status(400).json({error:'Invalid JSON body'})}
  if(!data||typeof data!=='object'||Array.isArray(data))return res.status(400).json({error:'Invalid body'});
  const r=await bridge({...data,action,userId:session.id});return res.status(r.status).json(await r.json());
 }catch{return res.status(503).json({error:'StableCore service unavailable or not configured. Try again later.'})}
};
