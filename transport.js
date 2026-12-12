'use strict';
// Static Pages mode never sends course files or transcripts to a server.
const CompanionTransport=(()=>{
 const isStatic=document.querySelector('meta[name="coaching-mode"]')?.content==='static';
 let bundle=null;
 function validate(value){
  if(!value||value.format!=='coaching-content-v1'||!Array.isArray(value.sources)||!value.sources.length||!Array.isArray(value.curriculum)||!value.curriculum.length||!Array.isArray(value.quizzes)||!value.quizzes.length||!Array.isArray(value.competencies)||value.competencies.length!==143)throw Error('Choose the Coaching Companion browser content JSON file.');
  const ids=new Set();for(const s of value.sources){if(typeof s.id!=='string'||ids.has(s.id)||typeof s.title!=='string'||!Array.isArray(s.pages)||s.pages.some(p=>typeof p!=='string'))throw Error('Invalid source in content file.');ids.add(s.id);}
  const byId=new Map(value.sources.map(s=>[s.id,s]));
  for(const t of [...value.curriculum,...value.quizzes,...value.competencies]){const s=byId.get(t.source);if(!s||!Number.isInteger(t.page)||t.page<1||t.page>s.pages.length)throw Error('A content citation does not resolve.');}
  for(const q of value.quizzes)if(!Array.isArray(q.options)||!Number.isInteger(q.answer)||q.answer<0||q.answer>=q.options.length)throw Error('Invalid quiz in content file.');
  return value;
 }
 async function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open('coaching-course-content',1);r.onupgradeneeded=()=>r.result.createObjectStore('content');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Browser storage is unavailable.'));});}
 async function load(){if(!isStatic)return;try{const db=await database();const v=await new Promise((resolve,reject)=>{const r=db.transaction('content').objectStore('content').get('bundle');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});db.close();if(v)bundle=validate(v);}catch(e){console.warn('Course content must be selected again:',e.message);}}
 async function install(file,remember){if(file.size>20*1024*1024)throw Error('Choose a course content file under 20 MB.');const next=validate(JSON.parse(await file.text()));let saved=false;if(remember){try{const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('content','readwrite');tx.objectStore('content').put(next,'bundle');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();saved=true;}catch(e){/* Content remains usable in this tab if storage is denied. */}}else{await forget();}bundle=next;return saved;}
 async function forget(){bundle=null;try{const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('content','readwrite');tx.objectStore('content').delete('bundle');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();}catch(e){throw Error('Could not remove remembered content. Clear this site’s browser data to remove it.');}}
 function response(value,status=200){return {ok:status<400,status,json:async()=>value};}
 async function get(path){
  if(!isStatic)return fetch(path.replace(/^\//,''));
  const u=new URL(path,'https://local.invalid/');const p=u.pathname;const ss=bundle?.sources||[];
  if(p==='/curriculum.json')return response(bundle?.curriculum||[]);
  if(p==='/quizzes.json')return response(bundle?.quizzes||[]);
  if(p==='/api/competencies')return response(bundle?.competencies||[]);
  if(p==='/api/status')return response({ai_connected:false,static_mode:true,sources:ss.length,pages:ss.reduce((n,s)=>n+s.pages.length,0)});
  if(p==='/api/sources')return response(ss.map(({id,title,pages,aliases,kind,library_file_id})=>({id,title,page_count:pages.length,aliases,kind,library_file_id})));
  if(p.startsWith('/api/source/')){const [, , ,id,page]=p.split('/');const s=ss.find(s=>s.id===decodeURIComponent(id));const n=Number(page);return s&&Number.isInteger(n)&&n>=1&&n<=s.pages.length?response({title:s.title,text:s.pages[n-1],image:s.images?.[String(n)],library_file_id:s.library_file_id}):response({error:'Load your course content file to open this source page.'},404);}
  if(p==='/api/library/search'){const words=(u.searchParams.get('q')||'').trim().toLowerCase().split(/\s+/).filter(Boolean);const hits=[];if(words.join('').length>=2)for(const s of ss)for(let i=0;i<s.pages.length;i++){const text=s.pages[i].replace(/\s+/g,' '),low=text.toLowerCase();if(words.every(w=>low.includes(w))){const start=Math.max(0,Math.min(...words.map(w=>low.indexOf(w)))-100);hits.push({source_id:s.id,title:s.title,page:i+1,snippet:text.slice(start,start+650)});}}return response({total:hits.length,results:hits.slice(0,30)});}
  return response({error:'AI analysis requires a separate secure backend; it is unavailable on GitHub Pages.'},400);
 }
 async function post(path,data){if(isStatic){if(path!=='/api/transcript')throw Error('AI analysis is unavailable on GitHub Pages.');if(!/\.(txt|md|vtt|srt)$/i.test(data.name))throw Error('On GitHub Pages use TXT, MD, VTT or SRT, or paste text copied from a PDF or Word document.');const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'').trim();if(!text)throw Error('No transcript text found.');if(text.length>120000)throw Error('Transcript exceeds 120,000 characters. Nothing was truncated.');return {text};}const r=await fetch(path.replace(/^\//,''),{method:'POST',headers:{'Content-Type':'application/json','X-Coaching-Request':'1'},body:JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error||'Request failed.');return v;}
 return {isStatic,get,post,load,install,forget,validate,links:()=> (bundle?.resource_links||[]).filter(x=>typeof x.title==='string'&&typeof x.url==='string'&&/^https:\/\//.test(x.url))};
})();
