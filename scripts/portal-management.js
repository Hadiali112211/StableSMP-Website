'use strict';
/* All writes use authenticated bot-side endpoints; the DOM is constructed with textContent. */
function managementViews({api,button,el,title,content,notice,run,isActive}){
 const node=(tag,text,cls)=>el(tag,text,cls);
 function options(values,chosen){const select=node('select');for(const [value,label] of values){const o=node('option',label);o.value=value;select.append(o)}select.value=chosen??values[0]?.[0]??'';return select}
 function field(label,input){const wrap=node('label',null,'sc-setting-label');wrap.append(node('span',label),input);return wrap}
 function textInput(v='',type='text'){const input=node('input');input.type=type;input.value=v??'';return input}
 function editor(value){if(typeof value==='boolean'){const control=options([['true','Enabled'],['false','Disabled']],String(value));return {control,read:()=>control.value==='true'}}if(typeof value==='number'){const control=textInput(value,'number');control.step='any';return {control,read:()=>{if(control.value.trim()==='')throw Error('Enter a number');const n=Number(control.value);if(!Number.isFinite(n))throw Error('Enter a valid number');return n}}}if(Array.isArray(value)){const control=node('textarea');control.value=JSON.stringify(value);return {control,read:()=>JSON.parse(control.value)}}const control=textInput(value);return {control,read:()=>control.value}}
 function filter(search,area){search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const row of area.children)row.hidden=!row.textContent.toLowerCase().includes(q)}}
 function searchBox(placeholder){const s=textInput('','search');s.placeholder=placeholder;s.setAttribute('aria-label',placeholder);return s}
 function panel(name,detail){const p=node('section',null,'sc-panel');p.append(node('h3',name));if(detail)p.append(node('p',detail,'sc-muted'));return p}
 function saveButton(label,fn){const b=button(label,async()=>{b.disabled=true;try{await fn()}finally{b.disabled=false}});return b}
 const confirm=message=>window.confirm(message);
 function success(message='Saved. Changes use the same bot configuration.'){notice(message)}
 async function config(){
  title('Bot settings');const d=await api('configDirectory');if(!isActive('config'))return;
  content.append(node('p','Edit supported settings directly. Other settings remain in Discord until their dedicated editors are ready.','sc-muted'));
  const search=searchBox('Search settings'),area=node('div');content.append(search,area);
  for(const f of d.fields){const p=panel(f.label,f.key),e=editor(f.value);p.append(field('Value',e.control),saveButton('Save setting',async()=>{const value=e.read();if(!confirm('Save '+f.label+'?'))return;await api('configWrite',{data:{key:f.key,value,expected:f.value}});f.value=value;success()}));area.append(p)}
  if(!d.fields.length)area.append(node('p','No supported settings are registered.','sc-muted'));filter(search,area)
 }
 async function commands(){
  title('Command settings');const d=await api('commandDirectory');if(!isActive('commands'))return;
  content.append(node('p','Adjust runtime command overrides. Core and application commands are protected in this editor. Existing aliases, roles and grouping are preserved.','sc-muted'));
  const search=searchBox('Search commands'),area=node('div');content.append(search,area);
  for(const c of d.commands){const p=node('details',null,'sc-setting-card');p.append(node('summary','/'+c.key+' · '+c.module),node('p',c.description,'sc-muted'));
   const enable=options([['inherit','Leave enabled state unchanged'],['true','Enabled'],['false','Disabled']],c.override.enabled===undefined?'inherit':String(c.override.enabled));
   const cooldown=textInput(c.override.cooldown??'','number');cooldown.min=0;cooldown.max=86400;cooldown.placeholder='Unchanged';
   const usage=textInput(c.override.usage??'');usage.placeholder=c.usage||'Unchanged';
   const desc=textInput(c.override.description??'');desc.placeholder='Unchanged';desc.maxLength=100;
   p.append(field('Enabled override',enable),field('Cooldown (seconds)',cooldown),field('Usage override',usage),field('Description override',desc),saveButton('Save command',async()=>{
    const patch={};if(enable.value!=='inherit')patch.enabled=enable.value==='true';if(cooldown.value!=='')patch.cooldown=Number(cooldown.value);if(usage.value!=='')patch.usage=usage.value;if(desc.value!=='')patch.description=desc.value;
    if(!Object.keys(patch).length)throw Error('No override entered');if(!confirm('Update /'+c.key+'?'))return;const saved=await api('commandWrite',{data:{key:c.key,value:patch,expected:c.override}});c.override=saved.override;if(enable.value==='inherit'&&c.override.enabled!==undefined)enable.value=String(c.override.enabled);success('Command overrides saved. Usage and description apply to StableCore help, not native Discord slash metadata.');
   }));area.append(p)}
  filter(search,area)
 }
 async function servers(){
  title('Minecraft servers');const d=await api('serverDirectory');if(!isActive('servers'))return;
  content.append(node('p','Edit registered server metadata, observation switches and lag thresholds. Connection secrets and privileged controls remain in Discord. Plugin-side opt-in is still required where applicable.','sc-muted'));
  for(const s of d.servers){const p=panel(s.name,s.id),inputs=[];for(const [key,value] of Object.entries(s.settings)){if(key==='features')continue;const e=editor(value);p.append(field(key,e.control));inputs.push([key,e]);if(key==='banner')p.append(button('Use Stable SMP server-status banner',()=>{e.control.value=location.origin+'/assets/brand/server-status-banner.png'}));if(key==='thumbnail')p.append(button('Use Stable SMP logo',()=>{e.control.value=location.origin+'/assets/brand/logo.png'}))}
   const switches=node('div',null,'sc-setting-grid');const features=[];for(const [key,value] of Object.entries(s.settings.features)){const e=editor(value);switches.append(field(key,e.control));features.push([key,e])}p.append(node('h4','Server features'),switches,saveButton('Save server settings',async()=>{const patch=Object.fromEntries(inputs.map(([k,e])=>[k,e.read()]));patch.features=Object.fromEntries(features.map(([k,e])=>[k,e.read()]));if(!confirm('Save settings for '+s.name+'?'))return;await api('serverWrite',{data:{key:s.id,value:patch,expected:s.settings}});s.settings=patch;success('Server registry saved. No live plugin acknowledgment is implied.')}));content.append(p)}
  if(!d.servers.length)content.append(node('p','No registered servers.','sc-muted'))
 }
 let whiteQuery='',whitePage=1;
 async function whitelist(){
  title('Whitelist');const d=await api('whitelistDirectory',{query:whiteQuery,page:whitePage});if(!isActive('whitelist'))return;
  content.append(node('p','Desired whitelist access is stored in StableCore. The Minecraft plugin receives queued changes asynchronously.','sc-muted'));
  const tools=panel('Find linked account'),search=searchBox('Minecraft IGN, Discord ID or UUID');search.value=whiteQuery;
  const form=node('form');form.append(search,node('button','Search'));form.onsubmit=e=>{e.preventDefault();whiteQuery=search.value.trim();whitePage=1;run(whitelist)};tools.append(form,button('Clear search',async()=>{whiteQuery='';whitePage=1;await whitelist()}));content.append(tools);
  if(d.canForce){const p=panel('Force link / whitelist','Administrator-only override, reason required. Does not take over an account linked to a different Discord member.'),target=textInput(),ign=textInput(),reason=textInput();p.append(field('Discord member ID',target),field('Minecraft IGN',ign),field('Reason',reason),saveButton('Force link',async()=>{if(!confirm('Force link '+ign.value+' to '+target.value+'?'))return;const r=await api('whitelistWrite',{data:{kind:'force',target:target.value.trim(),ign:ign.value.trim(),reason:reason.value,confirm:true}});await whitelist();success(r.message)}));content.append(p)}
  const rows=panel('Linked accounts',d.rows.length+' records on this page');
  for(const r of d.rows){const row=node('div',null,'sc-setting-card');row.append(node('strong',r.ign),node('p','Discord: '+r.discordId+' · '+r.status+' · '+(r.desired?'Desired access allowed':'Desired access denied')+(r.suspended?' · suspended':'')+(r.forced?' · forced':''),'sc-muted'),node('small',r.uuid,'sc-muted'));
   const reason=textInput();reason.placeholder='Reason required';row.append(field('Action reason',reason));const controls=node('div',null,'sc-actions');
   for(const kind of d.canForce?['remove','unlink']:['remove'])controls.append(saveButton(kind==='unlink'?'Unlink account':'Remove access',async()=>{if(!reason.value.trim())throw Error('Enter a reason');if(!confirm((kind==='unlink'?'Unlink ':'Remove access for ')+r.ign+'?'))return;const result=await api('whitelistWrite',{data:{kind,uuid:r.uuid,target:r.discordId,reason:reason.value,confirm:true}});await whitelist();success(result.message)}));
   row.append(controls);rows.append(row)}
  if(!d.rows.length)rows.append(node('p','No matching linked accounts.','sc-muted'));if(!whiteQuery){const nav=node('div',null,'sc-actions'),prev=button('Previous',async()=>{whitePage--;await whitelist()}),next=button('Next',async()=>{whitePage++;await whitelist()});prev.disabled=whitePage===1;next.disabled=d.rows.length<20;nav.append(prev,node('span','Page '+whitePage),next);rows.append(nav)}content.append(rows)
 }
 async function logRouting(initialFilter=''){
  title('Log routing');const d=await api('logDirectory');if(!isActive('logRouting'))return;
  content.append(node('p','Configure event-specific Discord destinations and presentation. New destinations must be private text channels. Webhook tokens are never shown; other existing destinations are preserved.','sc-muted'));
  const search=searchBox('Search log events'),area=node('div');content.append(search,area);
  for(const event of d.events){const p=node('details',null,'sc-setting-card');p.append(node('summary',event.id+' · '+event.category),node('p',event.name+' · '+(event.enabled?'Enabled':'Disabled')+' · '+event.otherDestinations.join(', '),'sc-muted'));
   const fmt=options(['container','embed','plain'].map(x=>[x,x]),event.format),sev=options(['debug','info','warn','error','critical'].map(x=>[x,x]),event.minSeverity),ch=options([['','Choose private channel'],...d.channels.map(c=>[c.id,'#'+c.name])]);
   async function write(operation,value){if(!confirm('Apply '+operation+' to '+event.id+'?'))return;await api('logWrite',{data:{event:event.id,operation,value,confirm:true}});await logRouting();success('Log routing saved. Existing channel access should be reviewed regularly.')}
   p.append(field('Format',fmt),saveButton('Save format',()=>write('format',fmt.value)),field('Minimum severity',sev),saveButton('Save severity',()=>write('minSeverity',sev.value)),field('Add private channel',ch),saveButton('Add destination',()=>{if(!ch.value)throw Error('Choose a channel');return write('addChannel',ch.value)}));
   for(const id of event.channels){const r=node('div',null,'sc-row');r.append(node('span',d.channels.find(c=>c.id===id)?.name||id),saveButton('Remove destination',()=>write('removeChannel',id)));p.append(r)}area.append(p)}
  search.value=initialFilter;filter(search,area);search.oninput()
 }
 return {config,commands,servers,whitelist,logRouting};
}
