const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
class Node {
 constructor(tag,text,cls){this.tag=tag;this.textContent=text??'';this.className=cls??'';this.children=[];this.value='';this.classList={add(){}}}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 querySelector(tag){return this.walk().find(n=>n.tag===tag)}
 walk(){return [this,...this.children.flatMap(n=>typeof n==='object'?n.walk():[])]}
 setAttribute(k,v){this[k]=v}
}
test('visual automation editor creates, reorders, simulates and saves workflow via UI handlers',async()=>{
 const content=new Node('main'),calls=[],notices=[],cid='323456789012345678';let rows=[];
 const data={channels:[{id:cid,name:'general'}],roles:[],templates:[{name:'welcome',revision:1}],maxRules:30};
 const api=async(action,body={})=>{calls.push({action,body});switch(action){
  case 'automationDirectory':return {...data,rows};
  case 'automationPreview':return {matched:true,enabled:body.data.rule.enabled,payloads:[{content:'Hello'}]};
  case 'automationSave':rows=[{rule:JSON.parse(JSON.stringify(body.data.rule)),revision:1}];return {revision:1};
  default:throw Error(action);
 }};
 const el=(...args)=>new Node(...args),button=(t,fn)=>{const b=el('button',t);b.onclick=fn;return b};
 const context=vm.createContext({document:{getElementById:id=>content.walk().find(n=>n.id===id)},confirm:()=>true});
 vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../scripts/portal-automation.js'),'utf8'),context);
 const views=context.automationViews({api,el,button,content,title:t=>content.replaceChildren(el('h2',t)),notice:t=>notices.push(t),isActive:()=>true});
 const byLabel=label=>content.walk().find(n=>n.tag==='label'&&n.textContent===label)?.children[0];
 const click=label=>content.walk().find(n=>n.tag==='button'&&n.textContent===label).onclick();
 await views.automation();
 const name=byLabel('Workflow name');name.value='greeting';name.oninput();
 const trigger=byLabel('When');trigger.value='message';trigger.onchange();
 const ch=content.walk().find(n=>n.tag==='div'&&n.className==='automation-condition').querySelector('select');ch.value=cid;ch.onchange();
 await click('+ Add action');
 const steps=content.walk().filter(n=>n.className==='automation-step');const action=steps[1].querySelector('select');action.value='embed';action.onchange();
 const tpl=byLabel('Saved template');tpl.value='welcome';tpl.onchange();
 const up=content.walk().filter(n=>n['aria-label']==='Move step up')[1];await up.onclick();
 const sample=byLabel('Sample channel');sample.value=cid;sample.onchange();
 await click('Run simulation');
 assert.ok(content.walk().some(n=>n.textContent==='Conditions matched'));
 await click('Save workflow');
 assert.equal(rows[0].rule.name,'greeting');assert.equal(rows[0].rule.actions[0].type,'embed');assert.equal(rows[0].rule.channels[0],cid);
 assert.equal(rows[0].rule.enabled,false);assert.ok(notices.includes('Saved greeting · revision 1'));
 assert.equal(calls.filter(x=>x.action==='automationSave').length,1);
});
