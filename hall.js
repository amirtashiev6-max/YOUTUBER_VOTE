const STORAGE_POLLS='yt_polls', STORAGE_HALL='yt_hall', STORAGE_THEME='yt_theme', STORAGE_PALETTE='yt_palette';
function read(key,fallback){try{const v=localStorage.getItem(key);return v?JSON.parse(v):fallback;}catch(e){return fallback;}}
function make(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
let theme=read(STORAGE_THEME,'dark'), palette=read(STORAGE_PALETTE,'violet-green');
const themeBtn=document.querySelector('#themeBtn'), paletteSelect=document.querySelector('#paletteSelect');
function apply(){document.documentElement.setAttribute('data-theme',theme);document.documentElement.setAttribute('data-palette',palette);themeBtn.textContent=theme==='dark'?'☀️':'🌙';paletteSelect.value=palette;}
apply();themeBtn.addEventListener('click',()=>{theme=theme==='dark'?'light':'dark';localStorage.setItem(STORAGE_THEME,JSON.stringify(theme));apply();});
paletteSelect.addEventListener('change',()=>{palette=paletteSelect.value;localStorage.setItem(STORAGE_PALETTE,JSON.stringify(palette));apply();});
function render(){const polls=read(STORAGE_POLLS,[]), saved=read(STORAGE_HALL,[]), map=new Map();
 saved.forEach(r=>map.set(r.id,r));
 polls.filter(p=>p.closed).forEach(p=>{if(!map.has(p.id)){const total=p.options.reduce((s,o)=>s+o.votes,0), max=total?Math.max(...p.options.map(o=>o.votes)):0;map.set(p.id,{id:p.id,title:p.title,closedAt:null,total,winners:total?p.options.filter(o=>o.votes===max).map(o=>({name:o.name,url:o.url||'',votes:o.votes})):[]});}});
 const entries=Array.from(map.values()).sort((a,b)=>(b.closedAt||0)-(a.closedAt||0));
 document.querySelector('#hallTotal').textContent=entries.length+' завершённых номинаций';const box=document.querySelector('#hallGrid');box.innerHTML='';
 if(!entries.length){box.appendChild(make('div','panel hall-empty','Пока нет победителей. Когда администратор завершит номинацию, её итоги появятся здесь.'));return;}
 entries.forEach((entry,i)=>{const card=make('article','hall-card');card.style.animationDelay=(i*70)+'ms';const top=make('div','hall-card-top');top.appendChild(make('span','hall-year',entry.closedAt?new Date(entry.closedAt).getFullYear():'COMMUNITY AWARDS'));top.appendChild(make('span','hall-mark','HALL OF FAME'));card.appendChild(top);card.appendChild(make('h3','',entry.title));
 if(!entry.winners||!entry.winners.length){card.appendChild(make('p','muted','В этой номинации не было голосов.'));}
 (entry.winners||[]).forEach(w=>{const winner=make('div','hall-winner');winner.appendChild(make('span','hall-crown','👑'));const info=make('div','hall-winner-info');info.appendChild(make('strong','',w.name));info.appendChild(make('small','',w.votes+' голосов'));winner.appendChild(info);if(w.url){const a=make('a','channel-link','YouTube ↗');a.href=w.url;a.target='_blank';a.rel='noopener noreferrer';winner.appendChild(a);}card.appendChild(winner);});
 card.appendChild(make('div','hall-card-footer',(entry.total||0)+' голосов сообщества'));box.appendChild(card);});}
window.addEventListener('storage',e=>{if(e.key===STORAGE_POLLS||e.key===STORAGE_HALL)render();});render();