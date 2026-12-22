// Only makes these mock-ups clickable in a browser. Not for the app.
window.DCLogic=class{constructor(p){this.props=p||{};this.state={}}setState(u){Object.assign(this.state,typeof u==='function'?u(this.state):u);window.__r&&window.__r()}forceUpdate(){window.__r&&window.__r()}};
addEventListener('DOMContentLoaded',()=>{
 const x=document.querySelector('x-dc'),hm=x.querySelector('helmet');document.head.append(...hm.children);hm.remove();
 const tpl=x.innerHTML,src=document.querySelector('[data-dc-script]').textContent;
 const C=new Function('DCLogic',src+';return Component')(DCLogic),c=new C({});window.__c=c;
 const get=(sc,p)=>{p=p.trim();if(p==='true')return true;if(p==='false')return false;return p.split('.').reduce((o,k)=>o==null?o:o[k],sc)};
 const walk=(n,sc)=>{for(const k of [...n.childNodes]){if(k.nodeType===3){k.textContent=k.textContent.replace(/\{\{(.+?)\}\}/g,(m,p)=>{const v=get(sc,p);if(v===undefined)console.error('HOLE '+p);return v==null?'':v})}
  else if(k.nodeType===1){const t=k.tagName.toLowerCase();
   if(t==='sc-if'){const v=get(sc,k.getAttribute('value').replace(/[{}]/g,''));if(v===undefined)console.error('HOLE if '+k.getAttribute('value'));if(v){walk(k,sc);k.replaceWith(...k.childNodes)}else k.remove();continue}
   if(t==='sc-for'){const l=get(sc,k.getAttribute('list').replace(/[{}]/g,''))||[],as=k.getAttribute('as');const out=[];l.forEach((it,i)=>{const cl=k.cloneNode(true);walk(cl,{...sc,[as]:it,$index:i});out.push(...cl.childNodes)});k.replaceWith(...out);continue}
   for(const a of [...k.attributes]){const w=a.value.match(/^\{\{(.+?)\}\}$/);if(w){const v=get(sc,w[1]);if(v===undefined)console.error('HOLE '+a.name+w[1]);if(a.name.startsWith('on')){k.removeAttribute(a.name);k[a.name.toLowerCase()==='onchange'?'oninput':a.name.toLowerCase()]=v}else if(v===false||v==null)a.name.startsWith('aria')?k.setAttribute(a.name,'false'):k.removeAttribute(a.name);else k.setAttribute(a.name,v)}
    else if(a.value.includes('{{'))k.setAttribute(a.name,a.value.replace(/\{\{(.+?)\}\}/g,(m,p)=>{const v=get(sc,p);if(v===undefined)console.error('HOLE '+p);return v}))}
   walk(k,sc)}}};
 window.__r=()=>{const d=document.createElement('div');d.innerHTML=tpl;walk(d,c.renderVals());x.replaceChildren(...d.childNodes)};window.__r();c.componentDidMount&&c.componentDidMount()});
