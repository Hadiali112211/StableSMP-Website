const crypto=require('node:crypto');
const secret=()=>process.env.WEB_SESSION_SECRET||'';
const sign=payload=>crypto.createHmac('sha256',secret()).update(payload).digest('base64url');
function token(data,ttl=3600){if(secret().length<32)throw Error('Session not configured');const payload=Buffer.from(JSON.stringify({...data,exp:Math.floor(Date.now()/1000)+ttl})).toString('base64url');return payload+'.'+sign(payload)}
function verify(value,type){try{if(secret().length<32||typeof value!=='string'||value.length>4096)return null;const parts=value.split('.');if(parts.length!==2)return null;const [payload,signature]=parts;const a=Buffer.from(sign(payload)),b=Buffer.from(signature);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;const data=JSON.parse(Buffer.from(payload,'base64url').toString());return data.type===type&&Number.isInteger(data.exp)&&data.exp>Math.floor(Date.now()/1000)?data:null}catch{return null}}
function cookies(req){const o={};for(const part of String(req.headers.cookie||'').split(';')){const i=part.indexOf('=');if(i>0)o[part.slice(0,i).trim()]=part.slice(i+1).trim()}return o}
const cookie=(name,value,ttl)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+ttl;
function origin(){const raw=process.env.WEB_ORIGIN||'';const u=new URL(raw);if(u.protocol!=='https:'||u.origin!==raw)throw Error('WEB_ORIGIN must be the HTTPS origin');return u.origin}
async function bridge(body){const url=new URL(process.env.STABLECORE_API_URL||'');if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS bridge required');if((process.env.WEB_BRIDGE_SECRET||'').length<32)throw Error('Bridge not configured');return fetch(new URL('/internal/portal',url),{method:'POST',headers:{Authorization:'Bearer '+process.env.WEB_BRIDGE_SECRET,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:'error'})}
module.exports={token,verify,cookies,cookie,origin,bridge};
