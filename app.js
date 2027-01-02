
(function(){
"use strict";
if(window.top!==window.self){document.documentElement.style.display="none";return}
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const ymd=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=s=>{const a=s.split("-").map(Number);return new Date(a[0],a[1]-1,a[2])};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
const diffDays=(a,b)=>Math.round((parse(a)-parse(b))/864e5);
const uid6=()=>Math.random().toString(36).slice(2,9);
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOW=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const MIN="2026-12-01";
const calcMax=()=>Math.max(2027,new Date().getFullYear()+1)+"-12-31";
let MAX=calcMax();
const clamp=s=>s<MIN?MIN:s>MAX?MAX:s;
let TODAY=ymd(new Date());
const weekStart=s=>addDays(s,-parse(s).getDay());
const numIn=(v,lo,hi,def)=>{v=Number(v);return isFinite(v)&&v>=lo&&v<=hi?Math.round(v):def};

/* ---------- storage: this browser first, account sync when available ---------- */
const LS="planner1:";try{const t0=localStorage.getItem(LS+"uiTheme");if(t0==="glass"||t0==="dark"||t0==="aura"||t0==="auralight")document.documentElement.dataset.theme=t0}catch(e){}
const mem={},pulled={},pulling={},timers={},busy={},dirty={};
let db=null,me=null,pendingRender=false;
function defaults(key){
  if(key==="core")return{habits:[
    {id:"h1",name:"Water, 8 glasses",group:"daily"},{id:"h2",name:"Read 20 minutes",group:"daily"},{id:"h3",name:"In bed by midnight",group:"daily"},
    {id:"s1",name:"Yoga",group:"sport"},{id:"s2",name:"Pilates",group:"sport"},{id:"s3",name:"Gym",group:"sport"}],
    playlists:[],bucket:{},focusText:"",timerMin:25};
  if(key==="hw"||key==="grades"||key==="covers")return{items:[]};
  if(key==="cycle")return{starts:[],len:28,plen:5};
  if(key==="work")return{dl:[],tasks:[],ideas:[]};
  return{days:{}};
}
let REV=0;
function lsSave(key){REV++;try{localStorage.setItem(LS+key,JSON.stringify(mem[key]))}catch(e){}}
function get(key){
  if(!mem[key]){
    let v=null;try{v=JSON.parse(localStorage.getItem(LS+key))}catch(e){}
    mem[key]=v&&typeof v==="object"?v:Object.assign(defaults(key),{_t:0});snapDoc(key);
    if(db&&me)pull(key);
  }
  return mem[key];
}
function touch(key){const o=get(key);stampFields(key,o);o._t=Date.now();lsSave(key);schedulePush(key);driveSoon();remSoon();if(key==="hw")hwcSoon()}
const ref=key=>db.collection("data/users/"+me).doc(key);
function schedulePush(key){if(!db||!me||!pulled[key])return;clearTimeout(timers[key]);timers[key]=setTimeout(()=>push(key),1500)}
async function push(key){
  if(!db||!me)return;
  if(busy[key]){dirty[key]=true;return}
  busy[key]=true;
  try{await ref(key).set(JSON.parse(JSON.stringify(mem[key])));status(true)}
  catch(e){status(false);if(e&&e.code!=="unavailable"&&e.code!=="resource_exhausted"){db=null}}
  busy[key]=false;
  if(dirty[key]){dirty[key]=false;schedulePush(key)}
}
async function pull(key){
  if(pulling[key]||!db||!me)return;pulling[key]=true;
  try{
    const snap=await ref(key).get();const local=mem[key];
    if(snap.exists){
      const r=snap.data()||{};
      if((r._t||0)>(local._t||0)){mem[key]=JSON.parse(JSON.stringify(r));lsSave(key);requestRender()}
      pulled[key]=true;
      if((local._t||0)>(r._t||0))push(key);
    }else if(!snap.metadata||!snap.metadata.fromCache){pulled[key]=true;if((local._t||0)>0)push(key)}
    status(true);
  }catch(e){}
  pulling[key]=false;
}
function status(ok){const f=$("#status");f.className=ok?"ok":"";f.lastElementChild.textContent=ok?"Synced":"Saved on this device"}
async function initSync(tries){
  try{
    if(!window.claude||!window.claude.use){if(tries>0)setTimeout(()=>initSync(tries-1),1000);return}
    const r=await Promise.all([window.claude.use("db"),window.claude.use("user")]);
    const id=r[1]?await r[1].id():null;
    if(r[0]&&id){db=r[0];me=id;Object.keys(mem).forEach(pull)}
  }catch(e){}
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&db&&me)Object.keys(mem).forEach(pull)});

/* ---------- day data ---------- */
const mkey=ds=>"m-"+ds.slice(0,7);
const dayR=ds=>{const m=get(mkey(ds));return(m.days&&m.days[ds.slice(8)])||{}};
const dayW=ds=>{const m=get(mkey(ds));if(!m.days)m.days={};return m.days[ds.slice(8)]||(m.days[ds.slice(8)]={})};
const saveDay=ds=>touch(mkey(ds));

/* ---------- cycle ---------- */
const PH={
  men:{name:"Menstrual",season:"Inner winter",color:"var(--mango)",fg:"var(--oat)",now:"Energy is often at its lowest in the first days. Rest counts as productive here: lighter schedule, gentle movement, warm food.",soon:"Your period is expected. Keep the first two days light if you can."},
  fol:{name:"Follicular",season:"Inner spring",color:"#93ABD8",fg:"var(--coffee)",now:"Energy and focus tend to climb. A good stretch for starting new things, heavy study blocks and harder workouts.",soon:"Energy usually starts rising again."},
  ovu:{name:"Ovulatory",season:"Inner summer",color:"var(--ice)",fg:"var(--coffee)",now:"Often the peak for energy and for being around people. Good days for presentations, group work and big sessions at the gym.",soon:"Often the most energetic, social days of the cycle."},
  lut:{name:"Luteal",season:"Inner autumn",color:"var(--coffee)",fg:"var(--oat)",now:"Energy may taper, and the last days can bring PMS. Finish what’s open, plan steadier workouts, sleep a little more.",soon:"Energy often starts to taper. A good moment to wrap things up."}
};
/* the first day of each run of days marked as period, so the calendar marks alone are enough */
let MS={rev:-1,v:[]};
function markedStarts(){
  if(MS.rev===REV)return MS.v;
  const out=[];let prev=false;
  for(let i=420;i>=0;i--){const ds=addDays(TODAY,-i),f=hasFlow(dayR(ds).flow);
    if(f&&!prev&&(!out.length||diffDays(ds,out[out.length-1])>=10))out.push(ds);prev=f}
  MS={rev:REV,v:out};return out;
}
function cyc(){
  const c=get("cycle"),manual=(Array.isArray(c.starts)?c.starts:[]).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x)),marked=markedStarts(),
    starts=marked.concat(manual.filter(x=>!marked.some(m=>Math.abs(diffDays(m,x))<10))).sort(),setLen=numIn(c.len,20,45,28),setPl=numIn(c.plen,2,10,5);
  /* predictions learn from the last six cycles once two full ones are logged; the settings are the fallback */
  const lens=[];for(let i=0;i<starts.length-1;i++){const n=diffDays(starts[i+1],starts[i]);if(n>=15&&n<=60)lens.push(n)}
  const lastL=lens.slice(-6),pls=[];
  starts.slice(-6).forEach(x=>{let n=0;for(let k=0;k<14;k++){if(hasFlow(dayR(addDays(x,k)).flow))n++;else break}if(n)pls.push(n)});
  const mean=a=>Math.round(a.reduce((p,q)=>p+q,0)/a.length);
  const autoLen=lastL.length>=2?Math.max(20,Math.min(45,mean(lastL))):0,autoPl=pls.length>=2?Math.max(1,Math.min(10,mean(pls))):0;
  return{starts:starts,len:autoLen||setLen,pl:autoPl||setPl,setLen:setLen,setPl:setPl,autoLen:autoLen,autoPl:autoPl,nLen:lastL.length,nPl:pls.length};
}
function phaseOf(ds,c){
  c=c||cyc();if(!c.starts.length)return null;
  let s=null;for(const x of c.starts)if(x<=ds)s=x;
  if(!s)return null;
  const diff=diffDays(ds,s),idx=c.starts.indexOf(s),last=idx===c.starts.length-1;
  let len=c.len;if(!last){const real=diffDays(c.starts[idx+1],s);if(real>=15&&real<=60)len=real}
  const day=last?(diff%len)+1:diff+1,ovu=len-14;
  const key=day<=c.pl?"men":day<ovu-1?"fol":day<=ovu+1?"ovu":"lut";
  return{key:key,day:day,len:len,predicted:last&&diff>=len};
}
function ahead(ds,c){
  const cur=phaseOf(ds,c);if(!cur)return null;
  let next=null,period=null;
  for(let i=1;i<=60&&(!next||!period);i++){
    const p=phaseOf(addDays(ds,i),c);
    if(!next&&p.key!==cur.key)next={key:p.key,inDays:i};
    if(!period&&p.key==="men"&&p.day===1)period={date:addDays(ds,i),inDays:i};
  }
  return{next:next,period:period};
}
const okT=t=>/^\d\d:\d\d$/.test(t||"");
const fmtT=t=>okT(t)?tfmt(new Date(2000,0,1,+t.slice(0,2),+t.slice(3))):"";
const closed=x=>x.sub===true||(!!x.done&&x.sub===undefined);
const inDays=n=>n===0?"today":n===1?"tomorrow":"in "+n+" days";
const niceDate=ds=>{const d=parse(ds);return MONTHS[d.getMonth()].slice(0,3)+" "+d.getDate()};


/* ---------- Google Calendar (reads at load, writes only from a button) ---------- */
const SERVER="Google Calendar";
const GC={mcp:null,state:"wait",ready:false,err:"",cals:null,months:{},loading:{},failed:{},busy:{},gen:0,at:0,fresh:{},pick:false};
const PRIMARY={id:"",name:"Primary calendar"};
const gread=()=>get("core").gcal||{cals:[],target:PRIMARY};
const gset=()=>{const c=get("core");return c.gcal||(c.gcal={cals:[],target:PRIMARY})};
const selCals=()=>{const g=gread();return g.cals&&g.cals.length?g.cals:[{id:"",name:""}]};
const tfmt=d=>{const h=d.getHours(),m=d.getMinutes();return(h%12||12)+(m?":"+pad(m):"")+(h<12?" am":" pm")};
let toastT=0;
function toast(t){const el=$("#toast");el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true},5000)}
function norm(e,c){
  if(!e||e.status==="cancelled"||!e.start)return null;
  const o={id:String(e.id||""),title:String(e.summary||"(no title)"),cal:c.name,link:typeof e.htmlLink==="string"&&/^https:\/\//.test(e.htmlLink)?e.htmlLink:""};
  if(e.start.dateTime){const s=new Date(e.start.dateTime);if(isNaN(s))return null;const en=e.end&&e.end.dateTime?new Date(e.end.dateTime):null;o.day=ymd(s);o.ts=+s;if(en&&!isNaN(en))o.te=+en;o.time=tfmt(s)+(en&&!isNaN(en)?" – "+tfmt(en):"")}
  else if(e.start.date){o.day=String(e.start.date).slice(0,10);o.end=e.end&&e.end.date?String(e.end.date).slice(0,10):addDays(o.day,1);if(o.end<=o.day)o.end=addDays(o.day,1);o.ts=0;o.time="All day"}
  else return null;
  return o;
}
function eventsOn(ds){const l=GC.months[ds.slice(0,7)];return l?l.filter(e=>e.end?e.day<=ds&&ds<e.end:e.day===ds).sort((a,b)=>a.ts-b.ts):[]}
function gcMsg(e){const c=e&&e.code;
  return c==="needs_reauth"||c==="server_not_connected"||c==="selection_required"||c==="server_not_found"?"Google Calendar is signed out. Open Plan → Month → Google Calendar and tap Reconnect."
    :c==="not_in_manifest"||c==="consent_required"||c==="blocked_by_policy"?"Google didn’t allow this. Reconnect Google in Plan → Month → Google Calendar."
    :c==="approval_required"?"Google didn’t allow this. Reconnect Google in Plan → Month → Google Calendar."
    :c==="not_granted"||c==="capability_disabled"||c==="capability_removed"||c==="held_export"?"Calendar sync isn’t available right now."
    :"Couldn’t reach Google Calendar just now. Tap Retry."}
function neededMonths(){const s={};[st.date,st.week,addDays(st.week,6),st.month+"-01"].forEach(d=>{s[d.slice(0,7)]=1});return Object.keys(s)}
function ensureCal(){if(!GC.mcp||!GC.ready)return;neededMonths().forEach(m=>{if((!GC.months[m]||!GC.fresh[m])&&!GC.failed[m])loadMonth(m)})}
async function loadMonth(m){
  if(!GC.mcp||GC.loading[m])return;GC.loading[m]=true;
  const gen=GC.gen,d=parse(m+"-01");d.setMonth(d.getMonth()+1);const out=[],seen={};let err=null;
  for(const c of selCals()){
    try{let token="",pages=0;
      do{const inp={startTime:m+"-01T00:00:00",endTime:ymd(d)+"T00:00:00",orderBy:"startTime",pageSize:250};if(c.id)inp.calendarId=c.id;if(token)inp.pageToken=token;
        const r=await GC.mcp.callTool(SERVER,"list_events",inp,{cache:{staleTime:300000,gcTime:600000}});
        const p=r&&r.payload&&typeof r.payload==="object"?r.payload:{};
        (Array.isArray(p.events)?p.events:[]).forEach(e=>{const n=norm(e,c);if(n&&!seen[n.id+n.day]){seen[n.id+n.day]=1;out.push(n)}});
        token=typeof p.nextPageToken==="string"?p.nextPageToken:"";
      }while(token&&++pages<4);
    }catch(e){err=e;if(!e||e.code!=="tool_error")break}
  }
  GC.loading[m]=false;
  if(gen!==GC.gen){ensureCal();return}
  if(err&&!out.length){GC.failed[m]=true;GC.err=gcMsg(err)}else{GC.months[m]=out;GC.fresh[m]=true;GC.err="";GC.at=Date.now();lsSet(LS+"gcache",JSON.stringify(GC.months))}
  requestRender();
}
/* repairs a saved calendar choice whose ids no longer match Google (matches by name, drops repeats) */
function fixCals(){if(!GC.cals||!GC.cals.length)return;const g=get("core").gcal;if(!g||typeof g!=="object")return;
  const byId={},byName={};GC.cals.forEach(c=>{byId[c.id]=c;if(!(c.name in byName))byName[c.name]=c});
  const seen={},out=[];let ch=false;
  (Array.isArray(g.cals)?g.cals:[]).forEach(x=>{const c=x&&(byId[x.id]||byName[x.name]);if(!c||seen[c.id]){ch=true;return}if(c.id!==x.id)ch=true;seen[c.id]=1;out.push({id:c.id,name:c.name})});
  if(g.target&&g.target.id&&!byId[g.target.id]){const c=byName[g.target.name];g.target=c?{id:c.id,name:c.name}:PRIMARY;ch=true}
  if(ch){g.cals=out;touch("core");GC.gen++;GC.fresh={};GC.failed={}}}
async function loadCals(){
  if(!GC.mcp||GC.cals)return;
  try{const r=await GC.mcp.callTool(SERVER,"list_calendars",{pageSize:250},{cache:{staleTime:300000,gcTime:600000}});const p=r&&r.payload;
    GC.cals=(p&&Array.isArray(p.calendars)?p.calendars:[]).filter(c=>c&&c.id).map(c=>({id:String(c.id),name:String(c.summary||c.id)}));fixCals()}
  catch(e){GC.err=gcMsg(e)}
}
async function startCal(){GC.ready=false;GC.err="";GC.failed={};requestRender();await loadCals();GC.ready=true;ensureCal();requestRender()}
async function initCal(tries){
  try{
    if(!window.claude||!window.claude.use){if(tries>0)setTimeout(()=>initCal(tries-1),1000);else{GC.state="off";requestRender()}return}
    const m=await window.claude.use("mcp");
    if(!m){GC.state="off";requestRender();return}
    GC.mcp=m;GC.state="on";startCal();
  }catch(e){GC.state="off";requestRender()}
}
async function gcCreate(key,inp,onOk,tool){
  tool=tool||"create_event";
  if(!GC.mcp){toast("Connect Google Calendar first: Plan → Month → Google Calendar.");return}
  if(GC.busy[key])return;GC.busy[key]=true;
  const t=tool==="create_event"?gread().target:null;if(t&&t.id)inp.calendarId=t.id;
  try{
    const r=await GC.mcp.callTool(SERVER,tool,inp,{cache:false});const p=r&&r.payload;
    onOk(p&&typeof p==="object"&&p.id?String(p.id):"1");
    toast(tool==="create_task"?"Added to Google Tasks":"Added to Google Calendar"+(t&&t.id?" · "+t.name:""));
    try{await GC.mcp.invalidate(SERVER,"list_events")}catch(e){}
    GC.gen++;GC.fresh={};GC.failed={};ensureCal();
  }catch(e){const c=e&&e.code;
    toast(c==="forbidden"?"Google didn’t allow this yet. Check that the Google Tasks API is switched on, then try again."
      :c==="tool_error"?"Google Calendar refused this event. Pick a calendar you can edit under Month → Google Calendar."
      :c==="server_unavailable"||c==="upstream_error"?"No clear answer from Google Calendar. Check the calendar before adding again."
      :gcMsg(e).replace("Tap Retry","Try again"))}
  GC.busy[key]=false;render();
}
function rCal(){
  const el=$("#gcal"),g=gread(),a=document.activeElement;
  if(a&&(a.id==="gcTarget"||a.id==="gclient"))return;
  $("#gcstat").textContent=GC.at?"Updated "+tfmt(new Date(GC.at)):"";
  if(!clientId()){el.innerHTML='<div class="empty">Paste your Google client ID to switch on calendar sync.</div><form class="addrow" data-form="gclient"><input class="field" id="gclient" name="id" placeholder="…apps.googleusercontent.com" autocomplete="off" autocapitalize="off"><button class="btn solid">Save</button></form>';return}
  const was=!!lsGet(LS+"gon");let h="";
  if(!gToken())h+='<div class="empty">'+(was?"Google signs the planner out after about an hour. Reconnect to refresh events or add new ones. Events loaded earlier stay visible.":"Connect Google Calendar to see your events in the planner and send plans back to it.")+'</div><div class="addrow" style="margin-bottom:12px"><button class="btn solid" data-act="gConnect">'+(was?"Reconnect":"Connect Google Calendar")+'</button></div>';
  else if(!hasDrive())h+='<div class="empty">Reconnect once to switch on sync between your devices.</div><div class="addrow" style="margin-bottom:12px"><button class="btn solid" data-act="gConnect">Reconnect</button></div>';
  if(gToken()&&GC.err)h+='<div class="empty" role="status">'+esc(GC.err)+'</div><div class="addrow" style="margin-bottom:12px"><button class="btn solid" data-act="gcRetry">Retry</button></div>';
  if(GC.cals&&GC.cals.length){
    const on={};(g.cals||[]).forEach(c=>{on[c.id]=1});
    h+='<p class="small" style="margin:0 0 8px">Showing '+esc(g.cals&&g.cals.length?g.cals.map(c=>c.name).join(", "):"your primary calendar")+'.</p><div class="addrow" style="margin:0 0 10px"><button class="btn" data-act="gcPick">'+(GC.pick?"Done choosing":"Choose calendars")+'</button><button class="btn" data-act="gcRefresh">Refresh events</button></div>'+
      (GC.pick?'<div class="cals">'+GC.cals.map((c,i)=>'<label class="row" for="gc'+i+'"><input type="checkbox" class="check" id="gc'+i+'" data-ch="gcCal" data-i="'+i+'"'+(on[c.id]?" checked":"")+'><span>'+esc(c.name)+'</span></label>').join("")+'</div>':'')+
      '<p class="sub"><label for="gcTarget">Add new events to</label></p><select class="field" id="gcTarget" data-ch="gcTarget"><option value="">Primary calendar</option>'+GC.cals.map((c,i)=>'<option value="'+i+'"'+(g.target&&g.target.id===c.id?" selected":"")+'>'+esc(c.name)+'</option>').join("")+'</select>'+
      '<p class="small" style="margin:10px 0 0">Events show up on Today, Week and Month. To send something the other way, tap <b>+ cal</b> next to an hour on Today. In Study, <b>+ task</b> sends a homework deadline to Google Tasks.</p>';
  }
  el.innerHTML=h||'<div class="empty">Loading your calendars…</div>';
}
document.addEventListener("change",e=>{
  const k=e.target.dataset&&e.target.dataset.ch;if(!k||!GC.cals)return;const g=gset();
  if(k==="gcCal"){const c=GC.cals[+e.target.dataset.i];if(!c)return;g.cals=(g.cals||[]).filter(x=>x.id!==c.id);if(e.target.checked)g.cals.push({id:c.id,name:c.name});touch("core");GC.gen++;GC.fresh={};GC.failed={};render()}
  if(k==="gcTarget"){const c=GC.cals[+e.target.value];g.target=e.target.value===""||!c?PRIMARY:{id:c.id,name:c.name};touch("core")}
});


/* ---------- standalone app: Google Calendar straight from Google ---------- */
const GOOGLE_CLIENT_ID="143305233619-334ff93pkua1up4a4n6c0tvlcl1malfr.apps.googleusercontent.com";
const GSCOPE="https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/tasks";
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const lsSet=(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}};
const clientId=()=>(GOOGLE_CLIENT_ID.indexOf("__")<0&&GOOGLE_CLIENT_ID)||lsGet(LS+"gclient")||"";
const gToken=()=>{const t=lsGet(LS+"gtok"),x=+lsGet(LS+"gexp")||0;return t&&Date.now()<x-60000?t:""};
/* the Google sign-in lasts an hour; when it has run out, ask Google quietly for a new one (no screen if the account is still signed in) */
function gSilent(){
  if(!clientId()||!lsGet(LS+"gon")||gToken()||navigator.onLine===false)return false;
  if(Date.now()-(+lsGet(LS+"gsil")||0)<15*60000)return false;
  const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return false;
  lsSet(LS+"gsil",String(Date.now()));gConnect(true);return true}
function gConnect(silent){
  const id=clientId();if(!id)return;
  const rb=new Uint8Array(16);crypto.getRandomValues(rb);const stt=Array.from(rb,x=>("0"+x.toString(16)).slice(-2)).join("");lsSet(LS+"gstate",stt);lsSet(LS+"gback",location.hash||"#home");
  location.href="https://accounts.google.com/o/oauth2/v2/auth?client_id="+encodeURIComponent(id)+"&redirect_uri="+encodeURIComponent(location.origin+location.pathname)+"&response_type=token&scope="+encodeURIComponent(GSCOPE)+"&include_granted_scopes=true&state="+stt+(silent===true?"&prompt=none"+(lsGet(LS+"ghint")?"&login_hint="+encodeURIComponent(lsGet(LS+"ghint")):""):"");
}
function gReturn(){
  const h=location.hash.slice(1);if(h.indexOf("access_token=")<0&&h.indexOf("error=")<0)return;
  const p=new URLSearchParams(h);lsSet(LS+"gerr",p.get("error")||null);
  if(p.get("access_token")&&p.get("state")&&p.get("state")===lsGet(LS+"gstate")){lsSet(LS+"gtok",p.get("access_token"));lsSet(LS+"gexp",String(Date.now()+(+p.get("expires_in")||3600)*1000));lsSet(LS+"gon","1");lsSet(LS+"gscope",p.get("scope")||"")}
  lsSet(LS+"gstate",null);
  const back=lsGet(LS+"gback");lsSet(LS+"gback",null);const hh=/^#(home|today|week|month|habits|focus|study|body)$/.test(back||"")?back:"#home";
  try{history.replaceState(null,"",location.pathname+hh)}catch(e){location.hash=hh.slice(1)}
}
async function gFetch(path,opt){
  const t=gToken();if(!t)throw{code:"needs_reauth"};
  let r;try{r=await fetch("https://www.googleapis.com/calendar/v3"+path,Object.assign({headers:{Authorization:"Bearer "+t,"Content-Type":"application/json"}},opt||{}))}catch(e){throw{code:"server_unavailable"}}
  if(r.status===401){lsSet(LS+"gtok",null);throw{code:"needs_reauth"}}
  if(r.status===400||r.status===403||r.status===404)throw{code:"tool_error"};
  if(!r.ok)throw{code:"server_unavailable"};
  return r.json();
}
const gApi={
  callTool:async(srv,tool,i)=>{
    i=i||{};const cal=encodeURIComponent(i.calendarId||"primary");
    if(tool==="list_calendars"){const j=await gFetch("/users/me/calendarList?maxResults=250");
      /* the main calendar is named after the account: remembered on this device only, so the quiet sign-in knows which Google account to ask for */
      const pr=(j.items||[]).filter(c=>c&&c.primary)[0];if(pr&&/^[^@\s]+@[^@\s]+$/.test(String(pr.id)))lsSet(LS+"ghint",String(pr.id));
      return{payload:{calendars:(j.items||[]).map(c=>({id:c.id,summary:c.summaryOverride||c.summary}))}}}
    if(tool==="list_events"){const j=await gFetch("/calendars/"+cal+"/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin="+encodeURIComponent(new Date(i.startTime).toISOString())+"&timeMax="+encodeURIComponent(new Date(i.endTime).toISOString())+(i.pageToken?"&pageToken="+encodeURIComponent(i.pageToken):""));return{payload:{events:j.items||[],nextPageToken:j.nextPageToken}}}
    if(tool==="create_event"){const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const body=i.allDay?{summary:i.summary,start:{date:i.startTime.slice(0,10)},end:{date:i.endTime.slice(0,10)}}:{summary:i.summary,start:{dateTime:new Date(i.startTime).toISOString(),timeZone:tz},end:{dateTime:new Date(i.endTime).toISOString(),timeZone:tz}};
      const j=await gFetch("/calendars/"+cal+"/events",{method:"POST",body:JSON.stringify(body)});return{payload:{id:j.id}}}
    if(tool==="create_task"){const j=await gReq("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:String(i.title||"").slice(0,900),notes:"From Planner",due:i.due+"T00:00:00.000Z"})});return{payload:{id:j.id}}}
    throw{code:"bad_request"};
  },
  invalidate:async()=>{}
};
const hasTasks=()=>/auth\/tasks(\s|$)/.test(lsGet(LS+"gscope")||"");
function pwaCalInit(){
  GC.mcp=gApi;GC.state="on";GC.tasks=true;
  GC.preTask=()=>{if(gToken()&&hasTasks())return true;toast("Opening Google to allow Tasks…");setTimeout(gConnect,900);return false};
  try{const c=JSON.parse(lsGet(LS+"gcache")||"{}");if(c&&typeof c==="object")GC.months=c}catch(e){}
  if(clientId()&&gToken())startCal();else requestRender();
}

/* ---------- sync between devices: one private file in the app-data folder of Google Drive ---------- */
const DRIVE="https://www.googleapis.com/drive/v3/files",DUP="https://www.googleapis.com/upload/drive/v3/files";
const hasDrive=()=>(lsGet(LS+"gscope")||"").indexOf("drive.appdata")>=0;
const SY={busy:false,again:false,at:0,err:"",timer:0};
const isDoc=k=>/^(core|hw|grades|cycle|work|covers|m-\d{4}-\d{2})$/.test(k);
function localDocs(){const o={};try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.indexOf(LS)===0&&isDoc(k.slice(LS.length))){try{const v=JSON.parse(localStorage.getItem(k));if(v&&typeof v==="object")o[k.slice(LS.length)]=v}catch(e){}}}}catch(e){}return o}
/* merge by part (each list in settings, each day of a month), so two devices editing different parts both keep their changes */
const SNAP={};
function fieldsOf(k,o){const f={};if(!o)return f;
  if(k.indexOf("m-")===0){const d=o.days||{};Object.keys(d).forEach(x=>{const day=d[x];if(day&&typeof day==="object")Object.keys(day).forEach(y=>{f["d"+x+"."+y]=day[y]})})}
  else Object.keys(o).forEach(x=>{if(x!=="_t"&&x!=="_ft"&&x!=="_ft0")f[x]=o[x]});
  return f}
function setField(k,o,p,v){
  if(k.indexOf("m-")===0){const i=p.indexOf("."),dd=p.slice(1,i<0?undefined:i),y=i<0?"":p.slice(i+1);if(!y)return;o.days=o.days||{};
    if(v===undefined){if(o.days[dd])delete o.days[dd][y]}else{(o.days[dd]=o.days[dd]||{})[y]=v}}
  else if(v===undefined)delete o[p];else o[p]=v}
function snapDoc(k){const f=fieldsOf(k,mem[k]),s={};Object.keys(f).forEach(p=>{s[p]=JSON.stringify(f[p])});SNAP[k]=s}
/* stamps every part that changed, including parts that were removed, so a deletion on one device is not undone by another */
function stampFields(k,o){if(!o._ft){o._ft={};o._ft0=+o._t||0}const f=fieldsOf(k,o),s=SNAP[k]||(SNAP[k]={}),now=Date.now();
  /* p+"#" remembers how old the untouched items of a list are: the list's time just before this device first changed it item by item */
  const items=(p,was,is)=>{const A=itemMap(was),B=itemMap(is);if(!A&&!B)return;const a=A||{},b=B||{};
    if(!((p+"#") in o._ft))o._ft[p+"#"]=stampOf(o,p)||(o._ft0!=null?+o._ft0:+o._t||0);
    Object.keys(b).forEach(id=>{if(b[id]!==a[id])o._ft[p+"#"+id]=now});Object.keys(a).forEach(id=>{if(!(id in b))o._ft[p+"#"+id]=now})};
  const old=j=>{try{return j===undefined?undefined:JSON.parse(j)}catch(e){return undefined}};
  Object.keys(f).forEach(p=>{const j=JSON.stringify(f[p]);if(j!==s[p]){items(p,old(s[p]),f[p]);o._ft[p]=now;s[p]=j}});
  Object.keys(s).forEach(p=>{if(!(p in f)){items(p,old(s[p]),undefined);o._ft[p]=now;delete s[p]}});
  /* marks of long-removed items are dropped once they pile up */
  const ks=Object.keys(o._ft);if(ks.length>3000){const lim=now-90*864e5;ks.forEach(x=>{if(x.indexOf("#")>0&&o._ft[x]<lim)delete o._ft[x]})}}
/* lists of things with ids (tasks, homework, habits, food entries) are merged item by item, so a device adding to a list never wipes what another device added */
function listOf(v){const a=Array.isArray(v)?v:(v&&typeof v==="object"&&Array.isArray(v.items)?v.items:null);if(!a)return null;
  return a.every(x=>x&&typeof x==="object"&&!Array.isArray(x)&&x.id!=null&&String(x.id)!=="")?a:null}
function itemMap(v){const a=listOf(v);if(!a)return null;const m={};a.forEach(x=>{m[String(x.id)]=JSON.stringify(x)});return m}
function mergeList(p,L,R,lv,rv){
  const la=listOf(lv)||[],ra=listOf(rv)||[],fl=ftime(L,p,lv!==undefined),fr=ftime(R,p,rv!==undefined),lm={},rm={},ft={},pre=p+"#";
  la.forEach(x=>{lm[String(x.id)]=x});ra.forEach(x=>{rm[String(x.id)]=x});
  const spec=(o,id)=>(o&&o._ft&&+o._ft[pre+id])||0,base=(o,f)=>o&&o._ft&&(pre in o._ft)?Math.min(+o._ft[pre]||0,f):f,bl=base(L,fl),br=base(R,fr);
  const ids=[];const seen={};const add=id=>{if(!seen[id]){seen[id]=1;ids.push(id)}};
  (fl>=fr?la.concat(ra):ra.concat(la)).forEach(x=>add(String(x.id)));
  [L,R].forEach(o=>{if(o&&o._ft)Object.keys(o._ft).forEach(x=>{if(x.indexOf(pre)===0&&x.length>pre.length)add(x.slice(pre.length))})});
  const res=[];
  ids.forEach(id=>{const inL=id in lm,inR=id in rm,sl=spec(L,id),sr=spec(R,id),tL=inL?(sl||bl):sl,tR=inR?(sr||br):sr;let v;
    if(inL&&inR)v=tR>tL?rm[id]:lm[id];
    else if(inL)v=sr>tL?undefined:lm[id];
    else if(inR)v=sl>tR?undefined:rm[id];
    if(v!==undefined)res.push(v);
    if(sl||sr)ft[pre+id]=Math.max(tL,tR)});
  const wrap=a=>{const base=fl>=fr?(lv!==undefined?lv:rv):(rv!==undefined?rv:lv);return Array.isArray(base)||base===undefined?a:Object.assign({},base,{items:a})};
  const val=wrap(res),j=JSON.stringify(val);
  return{val:val,ft:ft,t:Math.max(fl,fr,1),pull:j!==JSON.stringify(lv),push:j!==JSON.stringify(rv)}}
const stampOf=(o,p)=>{if(!o||!o._ft)return 0;if(o._ft[p])return +o._ft[p]||0;const i=p.indexOf(".");return i>0&&o._ft[p.slice(0,i)]?+o._ft[p.slice(0,i)]||0:0};
const stamped=(o,p)=>stampOf(o,p)>0;
const ftime=(o,p,has)=>{if(!o)return 0;const st=stampOf(o,p);if(st)return st;return has?(o._ft0!=null?+o._ft0:+o._t||0):0};
const emptyVal=v=>v==null||v===""||(Array.isArray(v)&&!v.length)||(typeof v==="object"&&!Array.isArray(v)&&!Object.keys(v).length);
function mergeDoc(k,L,R){
  if(!L)return{doc:R,pull:true,push:false};
  const lf=fieldsOf(k,L),rf=fieldsOf(k,R),doc=JSON.parse(JSON.stringify(L));let pull=false,push=false;
  if(!doc._ft){doc._ft={};doc._ft0=+doc._t||0}
  const all={};Object.keys(lf).forEach(p=>{all[p]=1});Object.keys(rf).forEach(p=>{all[p]=1});
  [L,R].forEach(o=>{if(o&&o._ft)Object.keys(o._ft).forEach(p=>{if(p.indexOf("#")<0&&(k.indexOf("m-")!==0||p.indexOf(".")>0))all[p]=1})});
  Object.keys(all).forEach(p=>{
    if(p.indexOf("#")>=0)return;
    const lv=lf[p],rv=rf[p],ll=(p in lf)?listOf(lv):undefined,rl=(p in rf)?listOf(rv):undefined;
    if(ll!==null&&rl!==null&&((ll&&ll.length)||(rl&&rl.length))){
      const m=mergeList(p,L,R,lv,rv);if(m.pull){setField(k,doc,p,m.val);pull=true}if(m.push)push=true;
      Object.assign(doc._ft,m.ft);doc._ft[p]=m.t;return}
    let tl=ftime(L,p,p in lf),tr=ftime(R,p,p in rf);
    if(!stamped(L,p)&&!stamped(R,p)&&(p in lf)&&(p in rf)){if(emptyVal(rf[p])&&!emptyVal(lf[p]))tr=-1;else if(emptyVal(lf[p])&&!emptyVal(rf[p]))tl=-1}
    if(tr>tl){setField(k,doc,p,(p in rf)?rf[p]:undefined);doc._ft[p]=Math.max(tr,1);pull=true}else if(tl>tr){if(!doc._ft[p])doc._ft[p]=Math.max(tl,1);push=true}
  });
  doc._t=Math.max(+L._t||0,+R._t||0);
  return{doc:doc,pull:pull,push:push};
}
/* clean anything that arrives from the synced file before it is used */
const DATE=/^\d{4}-\d\d-\d\d$/;
function cleanIds(v,depth){
  if(!v||typeof v!=="object"||depth>8)return;
  if(Array.isArray(v)){v.forEach(x=>cleanIds(x,depth+1));return}
  if("id" in v&&!/^[\w-]{1,40}$/.test(String(v.id)))v.id=String(v.id).replace(/[^\w-]/g,"").slice(0,40)||uid6();else if("id" in v)v.id=String(v.id);
  Object.keys(v).forEach(k=>{if(k==="__proto__"||k==="constructor"||k==="prototype")delete v[k];else cleanIds(v[k],depth+1)});
}
function sanitizeDoc(k,d){
  if(!d||typeof d!=="object"||Array.isArray(d))return null;
  let j;try{j=JSON.stringify(d)}catch(e){return null}
  if(j.length>2000000)return null;
  d=JSON.parse(j);
  /* Google calendar ids are addresses, not short ids: keep them out of the id clean-up, which would replace them */
  let gc=null;if(k==="core"&&d.gcal&&typeof d.gcal==="object"&&!Array.isArray(d.gcal)){gc=d.gcal;delete d.gcal}
  cleanIds(d,0);d._t=+d._t||0;
  if(gc){const okc=x=>x&&typeof x==="object"&&typeof x.id==="string"&&/^[\w.@#%+-]{1,200}$/.test(x.id),seen={};
    d.gcal={cals:(Array.isArray(gc.cals)?gc.cals:[]).filter(x=>okc(x)&&!seen[x.id]&&(seen[x.id]=1)).slice(0,60).map(x=>({id:x.id,name:String(x.name||"").slice(0,120)})),
      target:gc.target&&typeof gc.target==="object"&&(gc.target.id===""||okc(gc.target))?{id:gc.target.id,name:String(gc.target.name||"").slice(0,120)}:{id:"",name:"Primary calendar"}}}
  if(d._ft&&typeof d._ft==="object"){Object.keys(d._ft).forEach(x=>{d._ft[x]=+d._ft[x]||0})}else delete d._ft;
  /* book covers: only small JPEG pictures made by the app itself are accepted */
  if(k==="covers"){d.items=(Array.isArray(d.items)?d.items:[]).filter(x=>x&&typeof x==="object"&&typeof x.src==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{100,70000}$/.test(x.src)).slice(0,120).map(x=>({id:String(x.id).slice(0,40),src:x.src}))}
  if(k==="hw"||k==="grades"){d.items=Array.isArray(d.items)?d.items.filter(x=>x&&typeof x==="object"):[];
    d.items.forEach(x=>{if(k==="hw"){x.due=DATE.test(x.due)?x.due:"";x.time=/^\d\d:\d\d$/.test(x.time||"")?x.time:"";x.done=!!x.done;if("sub" in x)x.sub=!!x.sub;x.title=String(x.title||"");x.course=String(x.course||"");if("note" in x)x.note=String(x.note||"").slice(0,4000);
      if("links" in x){x.links=(Array.isArray(x.links)?x.links:[]).filter(l=>l&&typeof l==="object"&&/^https?:\/\/[^\s<>"']{3,}$/i.test(String(l.u||""))).slice(0,30);x.links.forEach(l=>{l.u=String(l.u).slice(0,600);l.t=String(l.t||"").slice(0,80)})}
      if("steps" in x){x.steps=(Array.isArray(x.steps)?x.steps:[]).filter(r=>r&&typeof r==="object").slice(0,60);x.steps.forEach(r=>{r.t=String(r.t||"").slice(0,200);r.d=!!r.d})}}else{x.score=+x.score||0;x.weight=+x.weight||0;x.course=String(x.course||"");x.title=String(x.title||"")}})}
  if(k==="grades"){if(d.courses&&typeof d.courses==="object"&&!Array.isArray(d.courses)){Object.keys(d.courses).forEach(c=>{const o=d.courses[c];if(!o||typeof o!=="object"||c.length>60)delete d.courses[c];else d.courses[c]={exam:+o.exam||0,target:+o.target||90}})}else delete d.courses}
  if(k==="work"){["dl","tasks","ideas"].forEach(n=>{d[n]=(Array.isArray(d[n])?d[n]:[]).filter(x=>x&&typeof x==="object")});
    d.dl.forEach(x=>{x.title=String(x.title||"").slice(0,200);x.proj=String(x.proj||"").slice(0,80);x.due=DATE.test(x.due)?x.due:"";x.time=/^\d\d:\d\d$/.test(x.time||"")?x.time:"";x.done=!!x.done});
    d.tasks.forEach(x=>{x.t=String(x.t||"").slice(0,300);x.d=!!x.d});d.ideas.forEach(x=>{x.t=String(x.t||"").slice(0,300)})}
  if(k==="cycle"){d.starts=(Array.isArray(d.starts)?d.starts:[]).filter(x=>DATE.test(x));d.len=+d.len||28;d.plen=+d.plen||5}
  if(k==="core"){d.habits=(Array.isArray(d.habits)?d.habits:[]).filter(x=>x&&typeof x==="object");d.habits.forEach(x=>{x.name=String(x.name||"");x.group=x.group==="sport"?"sport":"daily"});
    d.feels=(Array.isArray(d.feels)?d.feels:[]).filter(x=>x&&typeof x==="object");d.feels.forEach(x=>{x.name=String(x.name||"").slice(0,30)});
    d.foodWords=(Array.isArray(d.foodWords)?d.foodWords:[]).filter(x=>x&&typeof x==="object");d.foodWords.forEach(x=>{x.w=String(x.w||"").slice(0,30);x.g=/^[PFLDVRGNSXCWAUO]$/.test(x.g)?x.g:"O"});
    d.meds=(Array.isArray(d.meds)?d.meds:[]).filter(x=>x&&typeof x==="object");d.meds.forEach(x=>{x.name=String(x.name||"").slice(0,80);x.time=/^\d\d:\d\d$/.test(x.time||"")?x.time:""});
    d.playlists=(Array.isArray(d.playlists)?d.playlists:[]).filter(x=>x&&typeof x==="object"&&/^https:\/\/\S+$/.test(x.url));d.playlists.forEach(x=>{x.name=String(x.name||"")});
    d.shop=(Array.isArray(d.shop)?d.shop:[]).filter(x=>x&&typeof x==="object").slice(0,300);d.shop.forEach(x=>{x.t=String(x.t||"").slice(0,120);x.d=!!x.d});
    ["repeats","exams"].forEach(n=>{d[n]=(Array.isArray(d[n])?d[n]:[]).filter(x=>x&&typeof x==="object"&&!Array.isArray(x)).slice(0,60)});
    d.exams.forEach(x=>{x.name=String(x.name||"").slice(0,60);x.date=DATE.test(x.date)?x.date:"";x.course=String(x.course||"").slice(0,60);x.time=/^\d\d:\d\d$/.test(x.time||"")?x.time:"";x.where=String(x.where||"").slice(0,80);x.about=String(x.about||"").slice(0,2000);x.weight=Math.max(0,Math.min(100,+x.weight||0));x.read=(Array.isArray(x.read)?x.read:[]).filter(r=>r&&typeof r==="object").slice(0,80);x.read.forEach(r=>{r.t=String(r.t||"").slice(0,200);r.d=!!r.d})});
    d.repeats.forEach(x=>{x.t=String(x.t||"").slice(0,120);x.days=(Array.isArray(x.days)?x.days:[]).map(n=>+n).filter(n=>n>=0&&n<=6&&n===Math.floor(n));x.from=DATE.test(x.from)?x.from:"";x.to=DATE.test(x.to)?x.to:""});
    if(!d.bucket||typeof d.bucket!=="object"||Array.isArray(d.bucket))d.bucket={};d.timerMin=+d.timerMin||25;d.focusText=String(d.focusText||"")}
  if(k.indexOf("m-")===0){if(!d.days||typeof d.days!=="object"||Array.isArray(d.days))d.days={};Object.keys(d.days).forEach(x=>{if(!/^\d\d$/.test(x)||!d.days[x]||typeof d.days[x]!=="object")delete d.days[x]})}
  return d;
}
async function gReq(url,opt){
  const t=gToken();if(!t)throw{code:"needs_reauth"};
  let r;try{r=await fetch(url,Object.assign({},opt||{},{headers:Object.assign({Authorization:"Bearer "+t},(opt&&opt.headers)||{})}))}catch(e){throw{code:"server_unavailable"}}
  if(r.status===401){lsSet(LS+"gtok",null);throw{code:"needs_reauth"}}
  if(!r.ok)throw{code:r.status===403?"forbidden":r.status===404?"not_found":"server_unavailable"};
  if(r.status===204)return{};
  return r.json();
}
/* the synced copy is encrypted on the device with a password only the user knows; Drive stores ciphertext */
const KDF_ITER=310000;
function toB64(buf){const u=new Uint8Array(buf);let t="";for(let i=0;i<u.length;i+=8192)t+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(t)}
function fromB64(t){const b=atob(String(t||"")),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
async function deriveKey(pw,salt,iter){const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:salt,iterations:iter},base,256))}
const okIter=n=>{n=+n||0;return n>=100000&&n<=5000000?n:KDF_ITER};
async function encDocs(docs){
  const key=await crypto.subtle.importKey("raw",fromB64(lsGet(LS+"gkey")),"AES-GCM",false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv:iv},key,new TextEncoder().encode(JSON.stringify(docs)));
  return{v:2,enc:{alg:"AES-256-GCM",kdf:"PBKDF2-SHA256",iter:okIter(lsGet(LS+"giter")),salt:lsGet(LS+"gsalt"),iv:toB64(iv),ct:toB64(ct)}};
}
async function decDocs(enc,raw){
  const key=await crypto.subtle.importKey("raw",raw||fromB64(lsGet(LS+"gkey")),"AES-GCM",false,["decrypt"]);
  const pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(enc.iv)},key,fromB64(enc.ct));
  const o=JSON.parse(new TextDecoder().decode(pt));return o&&typeof o==="object"&&!Array.isArray(o)?o:{};
}
const hasKey=()=>!!(lsGet(LS+"gkey")&&lsGet(LS+"gsalt"));
const PW={mode:"set"};
function openPw(mode){
  PW.mode=mode;const m=$("#pwModal");
  $("#pwText").textContent=mode==="enter"?"Your synced copy is encrypted. Type the sync password you chose on your other device."
    :mode==="reset"?"This replaces the synced copy with the data on this device, under a new password. Your other devices will then ask for the new password."
    :"Choose a password for your synced copy. Your data is encrypted on this device before it goes to Google Drive, so Google only stores scrambled data. You type the same password once on each of your devices. If you forget it, the synced copy cannot be read, but each device keeps its own data.";
  $("#pw2").hidden=mode==="enter";$("#pwForgot").hidden=mode!=="enter";$("#pwErr").hidden=true;$("#pw1").value="";$("#pw2").value="";
  $("#pw1").setAttribute("autocomplete",mode==="enter"?"current-password":"new-password");
  m.hidden=false;$("#pw1").focus();
}
async function pwSubmit(){
  const p1=$("#pw1").value,p2=$("#pw2").value,er=$("#pwErr"),say=t=>{er.textContent=t;er.hidden=false};
  if(p1.length<8){say("Use at least 8 characters.");return}
  if(PW.mode!=="enter"&&p1!==p2){say("The two passwords don’t match.");return}
  if(PW.busy)return;PW.busy=true;er.hidden=true;
  try{
    if(PW.mode==="enter"){const enc=SY.fileEnc;if(!enc){$("#pwModal").hidden=true;PW.busy=false;driveSync();return}
      const it=okIter(enc.iter),raw=await deriveKey(p1,fromB64(enc.salt),it);
      try{await decDocs(enc,raw)}catch(e){say("That password doesn’t open your synced copy.");PW.busy=false;return}
      lsSet(LS+"gkey",toB64(raw));lsSet(LS+"gsalt",String(enc.salt));lsSet(LS+"giter",String(it))}
    else{const salt=crypto.getRandomValues(new Uint8Array(16)),raw=await deriveKey(p1,salt,KDF_ITER);
      lsSet(LS+"gkey",toB64(raw));lsSet(LS+"gsalt",toB64(salt));lsSet(LS+"giter",String(KDF_ITER));if(PW.mode==="reset")SY.overwrite=true}
    $("#pwModal").hidden=true;$("#pw1").value="";$("#pw2").value="";SY.err="";PW.busy=false;driveSync();
  }catch(e){PW.busy=false;say("Couldn’t set the password in this browser.")}
}
async function driveSync(){
  if(!clientId()||!gToken()||!hasDrive()){syncStatus();return}
  if(SY.busy){SY.again=true;return}
  SY.busy=true;SY.again=false;
  try{
    /* always ask Drive which file is current: a remembered id can point at a file another device has since replaced */
    let remote={},j=null,legacy=false;
    const l=await gReq(DRIVE+"?spaces=appDataFolder&orderBy=modifiedTime%20desc&fields=files(id)&q="+encodeURIComponent("name='planner.json'"));
    const files=(l.files||[]).map(f=>f&&f.id).filter(Boolean);let id=files[0]||"";
    if(id)j=await gReq(DRIVE+"/"+id+"?alt=media");
    if(j&&j.enc&&typeof j.enc==="object"&&j.enc.ct){
      SY.fileEnc=j.enc;
      if(SY.overwrite&&hasKey())remote={};
      else if(!hasKey()||lsGet(LS+"gsalt")!==String(j.enc.salt))throw{code:"pw"};
      else{try{remote=await decDocs(j.enc)}catch(e){lsSet(LS+"gkey",null);throw{code:"pw"}}}
    }else{
      SY.fileEnc=null;legacy=!!(j&&j.docs);
      if(!hasKey())throw{code:"setpw"};
      remote=j&&j.docs&&typeof j.docs==="object"?j.docs:{};
    }
    const local=localDocs(),out={};let pull=false,push=!id;
    Object.keys(remote).forEach(k=>{
      if(!isDoc(k))return;
      const clean=sanitizeDoc(k,remote[k]);if(!clean){delete remote[k];return}
      remote[k]=clean;
      const m=mergeDoc(k,local[k],remote[k]);out[k]=m.doc;
      if(m.pull||m.push){mem[k]=m.doc;lsSave(k);snapDoc(k)}
      if(m.pull)pull=true;if(m.push)push=true;
    });
    Object.keys(local).forEach(k=>{if(!remote[k]&&(+local[k]._t||0)>0){out[k]=local[k];push=true}});
    if(push||legacy||SY.overwrite){
      const body=JSON.stringify(await encDocs(out)),oldId=legacy?id:"";SY.overwrite=false;if(legacy)id="";
      if(id)await gReq(DUP+"/"+id+"?uploadType=media",{method:"PATCH",headers:{"Content-Type":"application/json"},body:body});
      else{const b="pl"+uid6(),multi="--"+b+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify({name:"planner.json",parents:["appDataFolder"]})+"\r\n--"+b+"\r\nContent-Type: application/json\r\n\r\n"+body+"\r\n--"+b+"--";
        const c=await gReq(DUP+"?uploadType=multipart&fields=id",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+b},body:multi});if(c&&c.id)lsSet(LS+"gfile",c.id)}
      if(oldId){try{await gReq(DRIVE+"/"+oldId,{method:"DELETE"})}catch(e){}}
      /* older duplicates are removed once the current file has been read and written */
      for(const x of files.slice(1)){if(x!==oldId){try{await gReq(DRIVE+"/"+x,{method:"DELETE"})}catch(e){}}}
    }
    SY.at=Date.now();SY.err="";
    if(pull)requestRender();
  }catch(e){SY.err=e&&(e.code==="pw"||e.code==="setpw")?e.code:e&&e.code==="forbidden"?"drive":e&&e.code==="needs_reauth"?"":"net"}
  SY.busy=false;syncStatus();
  if(SY.again)driveSoon();
}
function driveSoon(){if(SY.busy)SY.again=true;clearTimeout(SY.timer);SY.timer=setTimeout(driveSync,3000)}
function syncStatus(){
  const f=$("#status");let ok=false,t="Saved on this device";
  if(clientId()){
    if(!gToken())t=lsGet(LS+"gon")?"Sync paused. Tap here to reconnect Google":"Saved on this device. Connect Google in Settings to sync";
    else if(!hasDrive())t="Tap here and reconnect Google once to sync between devices";
    else if(SY.err==="setpw")t="Tap here to set a sync password. Your synced copy will be encrypted";
    else if(SY.err==="pw")t="Tap here and enter your sync password to keep syncing";
    else if(SY.err==="drive")t="Sync is off: Google Drive API isn’t switched on yet";
    else if(SY.err==="net")t="Couldn’t reach Google Drive. Trying again soon";
    else if(SY.at){ok=true;t="Synced and encrypted · "+tfmt(new Date(SY.at))}
    else t="Syncing…";
  }
  f.className=ok?"ok":"";f.lastElementChild.textContent=t;
  const sw=$("#syncWarn");if(sw)sw.hidden=!(clientId()&&lsGet(LS+"gon")&&!gToken());
  const sx=$("#setSync"),sb=$("#setSyncBtn"),sc=$("#setSyncPw");
  if(sx&&sb&&sc){let x="Connect Google Calendar above and your planner will sync between your devices.",l="";
    if(clientId()&&gToken()){
      if(!hasDrive()){x="Reconnect Google once to switch on sync between devices.";l="Reconnect Google"}
      else if(SY.err==="setpw"){x="Set a sync password. Your synced copy is encrypted on this device before it goes to Google Drive.";l="Set sync password"}
      else if(SY.err==="pw"){x="Enter the sync password you chose on your other device.";l="Enter sync password"}
      else if(SY.err==="drive"){x="Sync is off: Google Drive API isn’t switched on yet."}
      else if(SY.err==="net"){x="Couldn’t reach Google Drive. Trying again soon.";l="Try now"}
      else if(SY.at){x="Synced and encrypted · "+tfmt(new Date(SY.at));l="Sync now"}
      else x="Syncing…";
    }else if(clientId()&&lsGet(LS+"gon")){x="Sync paused. Reconnect Google to keep syncing."+(lsGet(LS+"gerr")?" Google answered the quiet sign-in with: "+String(lsGet(LS+"gerr")).slice(0,60)+".":"");l="Reconnect Google"}
    sx.textContent=x;sb.textContent=l;sb.hidden=!l;sc.hidden=!(ok&&hasKey());}
}
function driveInit(){
  $("#status").style.cursor="pointer";
  $("#status").addEventListener("click",()=>{if(clientId()&&(!gToken()||!hasDrive()))gConnect();else if(SY.err==="setpw")openPw("set");else if(SY.err==="pw")openPw("enter");else driveSync()});
  document.addEventListener("submit",e=>{if(e.target&&e.target.id==="pwForm"){e.preventDefault();e.stopPropagation();pwSubmit()}},true);
  document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-pw]");if(!b)return;if(b.dataset.pw==="close")$("#pwModal").hidden=true;else if(b.dataset.pw==="forgot")openPw("reset");else if(b.dataset.pw==="sync"){$("#setPanel").hidden=true;$("#status").click()}else if(b.dataset.pw==="change"){$("#setPanel").hidden=true;openPw("reset")}});
  document.addEventListener("click",e=>{if(e.target&&e.target.closest&&e.target.closest("#syncWarn"))gConnect()});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){if(!gSilent())driveSync()}});
  setInterval(()=>{if(!document.hidden)driveSync()},60000);
  driveSync();
}

/* ---------- reminders: sealed on this device, sent on time by a small postman server that cannot read them ---------- */
const PUSH="https://planner-reminders.4maryfeldman.workers.dev",pushOn=()=>/^https:\/\//.test(PUSH);
const pb64=b=>btoa(String.fromCharCode.apply(null,new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const pun64=s=>Uint8Array.from(atob(String(s).replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const pcat=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let i=0;a.forEach(x=>{o.set(x,i);i+=x.length});return o};
/* Web Push message encryption (RFC 8291, aes128gcm): only the device that made the subscription can open it */
async function pushSeal(p256dh,auth,text){
  const te=new TextEncoder(),ua=new Uint8Array(p256dh),salt=crypto.getRandomValues(new Uint8Array(16));
  const kp=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]),as=new Uint8Array(await crypto.subtle.exportKey("raw",kp.publicKey));
  const uaKey=await crypto.subtle.importKey("raw",ua,{name:"ECDH",namedCurve:"P-256"},false,[]);
  const shared=await crypto.subtle.deriveBits({name:"ECDH",public:uaKey},kp.privateKey,256);
  const hk=async(ikm,s,info,n)=>new Uint8Array(await crypto.subtle.deriveBits({name:"HKDF",hash:"SHA-256",salt:s,info:info},await crypto.subtle.importKey("raw",ikm,"HKDF",false,["deriveBits"]),n*8));
  const ikm=await hk(shared,new Uint8Array(auth),pcat(te.encode("WebPush: info\0"),ua,as),32);
  const cek=await hk(ikm,salt,te.encode("Content-Encoding: aes128gcm\0"),16),nonce=await hk(ikm,salt,te.encode("Content-Encoding: nonce\0"),12);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},await crypto.subtle.importKey("raw",cek,"AES-GCM",false,["encrypt"]),pcat(te.encode(text),new Uint8Array([2]))));
  return pcat(salt,new Uint8Array([0,0,16,0,as.length]),as,ct)}
const REMOPT=[["d2","2 days before",2*864e5],["d1","1 day before",864e5],["at","At the time",0]];
function remOpts(){const r=get("core").remind;return r&&typeof r==="object"?{d2:!!r.d2,d1:!!r.d1,at:!!r.at}:{d2:false,d1:true,at:true}}
/* what to remind about: open homework, open work deadlines, countdowns. A deadline with no time counts as 09:00 */
function remList(){const now=Date.now(),o=remOpts(),out=[];
  const add=(id,kind,name,sub,date,time)=>{if(!DATE_RE.test(date||""))return;const hasT=okT(time),p=date.split("-"),t=hasT?time.split(":"):["9","0"],base=new Date(+p[0],+p[1]-1,+p[2],+t[0],+t[1]).getTime();if(!isFinite(base))return;
    REMOPT.forEach(r=>{if(!o[r[0]])return;const at=base-r[2];if(at<now+20000||at>now+60*864e5)return;
      const head=kind==="exam"?(r[0]==="d2"?"In 2 days":r[0]==="d1"?"Tomorrow":hasT?"Now":"Today"):(r[0]==="d2"?"Due in 2 days":r[0]==="d1"?"Due tomorrow":hasT?"Due now":"Due today");
      out.push({at:Math.floor(at/1000),t:head+(hasT&&r[0]!=="at"?" at "+time:""),b:String(name||"").slice(0,140)+(sub?" · "+String(sub).slice(0,60):""),g:kind+id+r[0]})})};
  try{get("hw").items.forEach(x=>{if(!closed(x))add(x.id,"hw",x.title,x.course,x.due,x.time)});
    if(get("core").ws!=="study")wItems("dl").forEach(x=>{if(!x.done)add(x.id,"wd",x.title,x.proj,x.due,x.time)});
    exList().forEach(x=>add(x.id,"exam",x.name,x.course,x.date,x.time))}catch(e){}
  return out.sort((a,b)=>a.at-b.at).slice(0,60)}
const RM={timer:0,busy:false,msg:""};
async function remSub(){if(!("serviceWorker" in navigator)||!("PushManager" in window))return null;const reg=await navigator.serviceWorker.ready;return reg.pushManager.getSubscription()}
async function remPost(path,body){const r=await fetch(PUSH+path,{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify(body)});let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error("the server answered "+r.status+(j&&(j.why||j.error)?": "+String(j.why||j.error).slice(0,120):""));if(j)remInfo(j);return j||{}}
/* what the server reports about itself: when its once-a-minute timer last ran, and how the last send to this device went */
function remInfo(j){if("tick" in j)lsSet(LS+"ptick",j.tick==null?"never":String(Date.now()-j.tick*1000))}
const pushName=u=>/apple\.com/.test(u)?"Apple":/googleapis\.com/.test(u)?"Google":/mozilla\.com/.test(u)?"Mozilla":"The push service";
async function remSend(force,extra){
  if(!pushOn()||!lsGet(LS+"pon")||RM.busy)return;RM.busy=true;
  try{const sub=await remSub();if(!sub){RM.msg="Reminders stopped on this device. Turn them on again.";lsSet(LS+"pon",null);remDraw();return}
    const list=remList().concat(extra||[]),sig=sub.endpoint.slice(-24)+JSON.stringify(list);
    if(!force&&sig===lsGet(LS+"psig"))return;
    const items=[];for(const x of list)items.push({at:x.at,body:pb64(await pushSeal(sub.getKey("p256dh"),sub.getKey("auth"),JSON.stringify({t:x.t,b:x.b,g:x.g})))});
    await remPost("/set",{endpoint:sub.endpoint,token:lsGet(LS+"ptok"),items:items});
    lsSet(LS+"psig",extra?"":sig);RM.msg="";lsSet(LS+"pn",String(list.length-(extra?extra.length:0)))}
  catch(e){RM.msg="Reminder server problem: "+String(e&&e.message||e).slice(0,160)}
  finally{RM.busy=false;remDraw()}}
function remSoon(){if(!pushOn()||!lsGet(LS+"pon"))return;clearTimeout(RM.timer);RM.timer=setTimeout(()=>remSend(false),5000)}
async function remEnable(){
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){RM.msg="On iPhone and iPad reminders work only in the planner opened from the Home Screen icon.";remDraw();return}
  try{const perm=await Notification.requestPermission();if(perm!=="granted"){RM.msg="Notifications are blocked for the planner. Allow them in the phone’s Settings, then try again.";remDraw();return}
    const key=pun64((await (await fetch(PUSH+"/key")).json()).key),reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(sub){const k=sub.options&&sub.options.applicationServerKey;if(!k||pb64(k)!==pb64(key)){await sub.unsubscribe();sub=null}}
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    if(!lsGet(LS+"ptok"))lsSet(LS+"ptok",pb64(crypto.getRandomValues(new Uint8Array(24))));
    lsSet(LS+"pon","1");RM.msg="";await remSend(true)}
  catch(e){RM.msg="Couldn’t turn reminders on: "+String(e&&e.message||e).slice(0,80);remDraw()}}
async function remDisable(){try{const sub=await remSub();if(sub){try{await remPost("/off",{endpoint:sub.endpoint,token:lsGet(LS+"ptok")})}catch(e){}await sub.unsubscribe()}}catch(e){}
  lsSet(LS+"pon",null);lsSet(LS+"psig",null);lsSet(LS+"pn",null);RM.msg="";remDraw()}
async function remTest(){RM.msg="Sending a test…";remDraw();
  try{const sub=await remSub();if(!sub){RM.msg="Reminders stopped on this device. Turn them on again.";lsSet(LS+"pon",null);remDraw();return}
    await remSend(true);
    const body=pb64(await pushSeal(sub.getKey("p256dh"),sub.getKey("auth"),JSON.stringify({t:"Test reminder",b:"Reminders work on this device",g:"test"})));
    const j=await remPost("/test",{endpoint:sub.endpoint,token:lsGet(LS+"ptok"),body:body}),s=j.sent||{},who=pushName(sub.endpoint);
    RM.msg=(s.status>=200&&s.status<300?who+" accepted the test ("+s.status+"). It should show within seconds. If it doesn’t, look in Notification Centre and check that no Focus mode is on.":who+" refused the test: "+(s.status||"no answer")+(s.text?" "+s.text:"")+".")+
      (j.tick==null?" The server’s timer has not run yet.":j.tick>180?" The server’s timer last ran "+Math.round(j.tick/60)+" min ago, it should run every minute.":" The server’s timer is running.")}
  catch(e){RM.msg="Test failed: "+String(e&&e.message||e).slice(0,160)}
  remDraw()}
function remDraw(){const box=$("#setRem");if(!box)return;if(!pushOn()){box.innerHTML="";return}
  const on=!!lsGet(LS+"pon"),o=remOpts(),n=+lsGet(LS+"pn")||0;
  box.innerHTML='<p class="sub sgap">Reminders</p><p class="small" style="margin:0 0 8px">'+esc(RM.msg||(on?"On for this device. "+(n?n+" reminder"+(n===1?"":"s")+" waiting.":"Nothing to remind about yet."):"A notification for homework, work deadlines and countdowns. Turned on separately on each device."))+'</p>'+
    '<div class="hwchk" style="margin:0 0 10px;flex-wrap:wrap">'+REMOPT.map(r=>'<label><input type="checkbox" class="check" data-rm="opt" data-k="'+r[0]+'"'+(o[r[0]]?" checked":"")+'>'+r[1]+'</label>').join("")+'</div>'+
    '<div class="addrow">'+(on?'<button class="btn" data-rm="test">Send a test</button><button class="btn" data-rm="off">Turn off on this device</button>':'<button class="btn solid" data-rm="on">Turn on reminders</button>')+'</div>'+
    '<p class="small" style="margin:8px 0 0">The text is locked on this device before it leaves. The server only knows when to send it. A deadline without a time counts as 09:00.</p>'}
function remInit(){if(!pushOn())return;remDraw();
  document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-rm]");if(!b)return;const a=b.dataset.rm;
    if(a==="on")remEnable();else if(a==="off")remDisable();
    else if(a==="test")remTest()
    else if(a==="opt"){const c=get("core"),o=remOpts();o[b.dataset.k]=b.checked;c.remind=o;touch("core");remDraw();remSoon()}});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)remSoon()});remSoon()}

/* ---------- homework in a calendar of its own (site only) ----------
   Open homework with a due date is mirrored as events in the Google calendar named "Homework", so that a Home Screen widget can read it.
   The planner only writes there; it never reads the calendar back. Off until the user has made such a calendar, and theirs to hide in Google Calendar.
   Only the title, the course and the due date go: nothing from Body, the food log or notes. */
const HWC={timer:0,busy:false,id:"",state:"",n:0},HWC_API="https://www.googleapis.com/calendar/v3";
const hwcPad=n=>String(n).padStart(2,"0"),hwcDay=d=>d.getFullYear()+"-"+hwcPad(d.getMonth()+1)+"-"+hwcPad(d.getDate());
function hwcWant(){const out={};try{get("hw").items.forEach(x=>{if(!x||closed(x)||x.done||!DATE_RE.test(x.due||"")||!String(x.title||"").trim())return;const p=x.due.split("-").map(Number);
    const summary=(String(x.title).trim()+(x.course?" · "+String(x.course).trim():"")).slice(0,300);let start,end;
    if(okT(x.time)){const t=x.time.split(":").map(Number),a=new Date(p[0],p[1]-1,p[2],t[0],t[1]),b=new Date(a.getTime()+30*60000),tz=Intl.DateTimeFormat().resolvedOptions().timeZone,f=d=>hwcDay(d)+"T"+hwcPad(d.getHours())+":"+hwcPad(d.getMinutes())+":00";start={dateTime:f(a),timeZone:tz};end={dateTime:f(b),timeZone:tz}}
    else{start={date:x.due};end={date:hwcDay(new Date(p[0],p[1]-1,p[2]+1))}}
    out[String(x.id)]={summary:summary,start:start,end:end}})}catch(e){}return out}
const hwcSame=(e,w)=>e.summary===w.summary&&(w.start.date?(e.start&&e.start.date===w.start.date):(e.start&&e.start.dateTime&&new Date(e.start.dateTime).getTime()===new Date(w.start.dateTime).getTime()));
async function hwcSync(force){if(HWC.busy||!gToken())return;const want=hwcWant(),sig=JSON.stringify(want);if(!force&&sig===lsGet(LS+"hwcsig")&&Date.now()-(+lsGet(LS+"hwcat")||0)<6*3600e3)return;
  HWC.busy=true;try{
    const l=await gReq(HWC_API+"/users/me/calendarList?maxResults=250"),c=(l.items||[]).filter(c=>c&&/^homework$/i.test(String(c.summaryOverride||c.summary||"").trim())&&(c.accessRole==="owner"||c.accessRole==="writer"))[0];
    if(!c){HWC.id="";HWC.state="none";return}HWC.id=String(c.id);
    const base=HWC_API+"/calendars/"+encodeURIComponent(HWC.id)+"/events",J={"Content-Type":"application/json"},have=[];let tok="",pages=0;
    do{const j=await gReq(base+"?maxResults=250&privateExtendedProperty="+encodeURIComponent("planner=hw")+(tok?"&pageToken="+encodeURIComponent(tok):""));(j.items||[]).forEach(e=>{if(e&&e.id&&e.status!=="cancelled")have.push(e)});tok=j.nextPageToken||""}while(tok&&++pages<8);
    const seen={};let ops=0;
    for(const e of have.sort((a,b)=>a.id<b.id?-1:1)){const hid=e.extendedProperties&&e.extendedProperties.private&&e.extendedProperties.private.hid,w=hid&&want[hid];if(ops>=60)break;
      if(!w||seen[hid]){await gReq(base+"/"+encodeURIComponent(e.id),{method:"DELETE"}).catch(x=>{if(!x||x.code!=="not_found")throw x});ops++}
      else{seen[hid]=1;if(!hwcSame(e,w)){await gReq(base+"/"+encodeURIComponent(e.id),{method:"PATCH",headers:J,body:JSON.stringify(w)});ops++}}}
    for(const hid of Object.keys(want)){if(seen[hid]||ops>=60)continue;await gReq(base,{method:"POST",headers:J,body:JSON.stringify(Object.assign({transparency:"transparent",reminders:{useDefault:false},extendedProperties:{private:{planner:"hw",hid:hid}}},want[hid]))});seen[hid]=1;ops++}
    HWC.n=Object.keys(want).length;HWC.state="on";if(ops<60){lsSet(LS+"hwcsig",sig);lsSet(LS+"hwcat",String(Date.now()))}
  }catch(e){HWC.state=e&&e.code==="forbidden"?"forbidden":"error"}finally{HWC.busy=false;hwcDraw()}}
function hwcSoon(){if(!gToken())return;clearTimeout(HWC.timer);HWC.timer=setTimeout(()=>hwcSync(false),6000)}
function hwcDraw(){const el=$("#hwcInfo");if(!el)return;if(!gToken()){el.textContent="";return}
  el.innerHTML=HWC.state==="on"?"Homework for the widget: "+HWC.n+" open "+(HWC.n===1?"item":"items")+" in your Google calendar “Homework”. <button class=\"btn\" data-hwc=\"now\">Update now</button>"
    :HWC.state==="none"?"To see homework in a Home Screen widget, make a calendar named <b>Homework</b> in Google Calendar (on the web: Other calendars, +, Create new calendar). The planner will keep your open homework there; hide that calendar in Google Calendar if you do not want to see it. <button class=\"btn\" data-hwc=\"now\">Check again</button>"
    :HWC.state==="forbidden"?"Google did not let the planner write to the calendar “Homework”. <button class=\"btn\" data-hwc=\"now\">Try again</button>"
    :HWC.state==="error"?"Could not reach the calendar “Homework” just now. <button class=\"btn\" data-hwc=\"now\">Try again</button>":""}
function hwcInit(){document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-hwc]");if(b)hwcSync(true)});if(lsGet(LS+"hwcsig")){HWC.state="on";HWC.n=Object.keys(hwcWant()).length;hwcDraw()}setTimeout(()=>hwcSync(false),4000)}

/* ---------- view state ---------- */
const st={food:TODAY,bm:TODAY.slice(0,7),bmode:"per",sym:TODAY,date:clamp(TODAY),week:weekStart(clamp(TODAY)),month:clamp(TODAY).slice(0,7)};
function dayTick(){
  const t=ymd(new Date());if(t===TODAY)return;
  const old=TODAY,oc=clamp(old);TODAY=t;MAX=calcMax();const nc=clamp(t);
  if(st.date===oc)st.date=nc;if(st.week===weekStart(oc))st.week=weekStart(nc);if(st.month===oc.slice(0,7))st.month=nc.slice(0,7);
  if(st.sym===old)st.sym=t;if(st.food===old)st.food=t;if(st.bm===old.slice(0,7))st.bm=t.slice(0,7);
  REV++;requestRender();
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)dayTick()});
setInterval(dayTick,60000);
const VIEWS=["home","today","week","month","habits","focus","study","body","exam","hw"],PLANV=["today","week","month"];
/* living header: a pond drawn in code. Koi follow the pointer or finger and wander when left alone.
   The light on the water changes with the hour. No images, no network. */
function pond(cv,opt){
  opt=opt||{};const cx=cv.getContext("2d"),R=(a,b)=>a+Math.random()*(b-a),TAU=Math.PI*2,N=16;
  let W=0,H=0,dpr=1,t=0,raf=0,last=0,run=false,bg=null,bgKey="",cau=null;
  const ptr={x:0,y:0,on:0},fish=[],pads=[],rip=[],motes=[];
  /* deep water, shallow water, three lights, lily pad, sparkle */
  const SKY={
    dawn:["#4B3F9E","#C58FD0",["#FFC9A3","#FF9CC4","#B7A6FF"],"#3F8A6B","#FFF3E0"],
    day:["#0B4A63","#2E9C97",["#B8F5D8","#59D2C8","#F6F3A8"],"#2E8656","#FFFFFF"],
    dusk:["#2A1B5E","#A8457A",["#FFB067","#FF7FB0","#8C6BFF"],"#27664F","#FFE7C2"],
    night:["#070B2E","#1C2166",["#F2B95C","#6C5CE0","#2F7FD0"],"#17493F","#FFE9A8"]};
  const phase=()=>{const h=opt.hour!=null?opt.hour:new Date().getHours();return h<5?"night":h<9?"dawn":h<17?"day":h<20?"dusk":"night"};
  const KOI=[["#FFF8F0",["#E8502A","#E8502A","#C8301C"]],["#FFF8F0",["#1D1F2B","#E8502A","#1D1F2B"]],["#F5A13A",["#FFF1DC","#E8502A"]],
    ["#FFF8F0",["#D8341E"]],["#F7CE5B",["#FFF6D6","#F5A13A"]],["#EFEFFA",["#E8502A","#F7A7C4"]],["#E8502A",["#FFF8F0","#1D1F2B"]],["#FFF8F0",["#F5A13A","#F5A13A"]]];
  /* half-width of the body along its length, as a share of the length: round head, full shoulders, slim tail stalk */
  const PROF=[[0,.018],[.04,.062],[.1,.098],[.2,.124],[.32,.132],[.46,.118],[.6,.092],[.74,.06],[.87,.034],[1,.02]];
  const wid=u=>{for(let i=1;i<PROF.length;i++)if(u<=PROF[i][0]){const a=PROF[i-1],b=PROF[i],k=(u-a[0])/(b[0]-a[0]),s=k*k*(3-2*k);return a[1]+(b[1]-a[1])*s}return .02};
  function size(){const r=cv.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=Math.max(200,r.width);H=Math.max(120,r.height);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);bgKey="";seed()}
  function seed(){
    const small=W<520,n=small?5:Math.min(8,Math.round(W/130));
    while(fish.length<n){const k=KOI[fish.length%KOI.length],L=R(64,96)*(small?.74:1);
      const f={x:R(0,W),y:R(0,H),a:R(0,TAU),w:0,v:R(16,26),L:L,base:k[0],sp:[],ph:R(0,TAU),wa:R(0,TAU),ring:R(.6,1.4),pts:[]};
      const m=2+Math.floor(R(0,3));for(let i=0;i<m;i++)f.sp.push({u:i===0&&Math.random()<.6?R(.05,.14):R(.2,.82),s:R(-.7,.7),r:R(.1,.2),e:R(.55,1),rot:R(-.6,.6),c:k[1][i%k[1].length]});
      fish.push(f)}
    fish.length=n;
    pads.length=0;const pn=small?7:Math.min(14,Math.round(W/75));
    for(let i=0;i<pn;i++){const edge=i%3!==1,r=R(15,34)*(small?.82:1);
      pads.push({x:(i+R(.1,.9))/pn*W,y:edge?(i%2?R(H*.74,H*.98):R(H*.02,H*.24)):R(H*.3,H*.7),r:r,rot:R(0,TAU),ph:R(0,TAU),tone:R(-.12,.14),fl:i%3===0?(i%2?"#FFC4DE":"#FFFFFF"):null})}
    motes.length=0;for(let i=0;i<(small?16:30);i++)motes.push({x:R(0,W),y:R(0,H),r:R(.7,2),ph:R(0,TAU),v:R(3,9)})}
  function paintBg(C){ /* painted once per size and time of day, then reused every frame */
    const s=.5,c=document.createElement("canvas");c.width=Math.max(2,Math.round(W*s));c.height=Math.max(2,Math.round(H*s));const g=c.getContext("2d");g.scale(s,s);
    const lg=g.createLinearGradient(0,0,W*.25,H);lg.addColorStop(0,C[0]);lg.addColorStop(1,C[1]);g.fillStyle=lg;g.fillRect(0,0,W,H);
    g.globalCompositeOperation="screen";
    [[.18,.72,.55,0,.55],[.8,.3,.5,1,.5],[.52,.5,.4,2,.32],[.95,.95,.35,0,.3],[.05,.1,.3,2,.28]].forEach(b=>{const x=W*b[0],y=H*b[1],r=Math.max(W*.5,H)*b[2],rg=g.createRadialGradient(x,y,0,x,y,r);rg.addColorStop(0,C[2][b[3]]);rg.addColorStop(1,"rgba(0,0,0,0)");g.globalAlpha=b[4];g.fillStyle=rg;g.fillRect(0,0,W,H)});
    g.globalAlpha=1;g.globalCompositeOperation="source-over";
    const vg=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.75);vg.addColorStop(0,"rgba(0,0,20,0)");vg.addColorStop(1,"rgba(0,0,30,.42)");g.fillStyle=vg;g.fillRect(0,0,W,H);
    bg=c;
    if(!cau){cau=document.createElement("canvas");cau.width=cau.height=256;const q=cau.getContext("2d");
      for(let i=0;i<46;i++){const x=R(0,256),y=R(0,256),r=R(14,44);[-256,0,256].forEach(ox=>[-256,0,256].forEach(oy=>{const rg=q.createRadialGradient(x+ox,y+oy,r*.55,x+ox,y+oy,r);rg.addColorStop(0,"rgba(255,255,255,0)");rg.addColorStop(.8,"rgba(255,255,255,.1)");rg.addColorStop(1,"rgba(255,255,255,0)");q.fillStyle=rg;q.fillRect(x+ox-r,y+oy-r,r*2,r*2)}))}}}
  function step(dt){t+=dt;const live=ptr.on>0;if(live){ptr.on-=dt;fish.slice().sort((a,b)=>Math.hypot(a.x-ptr.x,a.y-ptr.y)-Math.hypot(b.x-ptr.x,b.y-ptr.y)).forEach((f,k)=>f.near=k<2?k+1:0)}
    fish.forEach((f,i)=>{
      let tx,ty;if(live&&f.near){const ring=(46+f.near*34)*f.ring,sp=.35+.05*i;tx=ptr.x+Math.cos(f.wa+t*sp+i*2.1)*ring;ty=ptr.y+Math.sin(f.wa+t*sp+i*2.1)*ring*.62}
      else{ /* left alone, each fish picks its own spot, drifts there at its own pace, then picks another; now and then one darts */
        f.tt=(f.tt||0)-dt;if(f.tt<=0||f.tx==null||Math.hypot(f.tx-f.x,f.ty-f.y)<28){let bs=-1;for(let k=0;k<7;k++){const qx=R(-.06,1.06)*W,qy=R(-.12,1.12)*H;let m=1e9;fish.forEach(o=>{if(o!==f)m=Math.min(m,Math.hypot(qx-o.x,qy-o.y),Math.hypot(qx-(o.tx==null?o.x:o.tx),qy-(o.ty==null?o.y:o.ty)))});if(m>bs){bs=m;f.tx=qx;f.ty=qy}}f.tt=R(2.2,6.5);f.cs=Math.random()<.16?R(60,95):R(14,40)}tx=f.tx;ty=f.ty}
      let ax=tx-f.x,ay=ty-f.y;const d=Math.hypot(ax,ay)||1;
      fish.forEach(o=>{if(o===f)return;const dx=f.x-o.x,dy=f.y-o.y,q=Math.hypot(dx,dy)||1,min=(f.L+o.L)*.7;if(q<min){ax+=dx/q*(min-q)*3;ay+=dy/q*(min-q)*3}});
      let da=Math.atan2(ay,ax)-f.a;da=Math.atan2(Math.sin(da),Math.cos(da));
      const turn=Math.max(-1.9,Math.min(1.9,da*2.2));f.w+=(turn-f.w)*Math.min(1,dt*3.2);f.a+=f.w*dt;
      const want=live?Math.max(14,Math.min(135,d*1.25)):(f.cs||22);f.v+=(want-f.v)*Math.min(1,dt*1.8);
      f.x+=Math.cos(f.a)*f.v*dt;f.y+=Math.sin(f.a)*f.v*dt;f.ph+=dt*(2.6+f.v*.075);
      /* spine: stiff through the head and shoulders, the tail does the swimming */
      const amp=.16+Math.min(.3,f.v*.003),seg=f.L/(N-1);let x=f.x,y=f.y;f.pts.length=0;
      for(let k=0;k<N;k++){const u=k/(N-1),ang=f.a+Math.PI-f.w*.42*Math.pow(u,1.35)+amp*Math.sin(f.ph-u*4.1)*Math.pow(u,1.7);f.pts.push([x,y,ang]);x+=Math.cos(ang)*seg;y+=Math.sin(ang)*seg}});
    for(let i=rip.length-1;i>=0;i--){rip[i].a+=dt;if(rip[i].a>rip[i].life)rip.splice(i,1)}
    motes.forEach(m=>{m.y-=m.v*dt*.3;m.x+=Math.sin(t*.4+m.ph)*dt*5;if(m.y<-4){m.y=H+4;m.x=R(0,W)}})}
  function fin(x,y,a,len,wide,curl){ /* a soft leaf shape that starts at x,y and trails along angle a */
    const c=Math.cos(a),s=Math.sin(a),nx=-s,ny=c,tip=[x+c*len+nx*curl*len,y+s*len+ny*curl*len];
    cx.beginPath();cx.moveTo(x,y);cx.bezierCurveTo(x+c*len*.25+nx*wide,y+s*len*.25+ny*wide,x+c*len*.8+nx*wide*.9,y+s*len*.8+ny*wide*.9,tip[0],tip[1]);
    cx.bezierCurveTo(x+c*len*.75-nx*wide*.75,y+s*len*.75-ny*wide*.75,x+c*len*.25-nx*wide*.55,y+s*len*.25-ny*wide*.55,x,y);cx.closePath()}
  function drawFish(f,shadow){
    const p=f.pts,L=f.L,Lp=[],Rp=[];
    for(let k=0;k<N;k++){const a=p[k][2],nx=-Math.sin(a),ny=Math.cos(a),w=wid(k/(N-1))*L;Lp.push([p[k][0]+nx*w,p[k][1]+ny*w]);Rp.push([p[k][0]-nx*w,p[k][1]-ny*w])}
    const body=()=>{cx.beginPath();cx.moveTo(Lp[0][0],Lp[0][1]);for(let k=1;k<N-1;k++){const a=Lp[k],b=Lp[k+1];cx.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2)}cx.lineTo(Lp[N-1][0],Lp[N-1][1]);cx.lineTo(Rp[N-1][0],Rp[N-1][1]);
      for(let k=N-2;k>0;k--){const a=Rp[k],b=Rp[k-1];cx.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2)}cx.quadraticCurveTo(p[0][0]-Math.cos(p[0][2])*L*.03,p[0][1]-Math.sin(p[0][2])*L*.03,Lp[0][0],Lp[0][1]);cx.closePath()};
    const tl=p[N-1],ta=tl[2]+Math.sin(f.ph-4.6)*.42,sw=Math.sin(f.ph-5.2)*.18;
    const tail=()=>{fin(tl[0],tl[1],ta+.34+sw,L*.34,L*.075,.1);cx.fill();fin(tl[0],tl[1],ta-.34+sw,L*.34,L*.075,-.1);cx.fill();fin(tl[0],tl[1],ta+sw,L*.24,L*.05,0);cx.fill()};
    const sh=p[3],hp=p[8],flap=.16*Math.sin(f.ph*.7),fins=()=>{[1,-1].forEach(sd=>{const a=sh[2],nx=-Math.sin(a)*sd,ny=Math.cos(a)*sd,w=wid(3/(N-1))*L*.86;fin(sh[0]+nx*w,sh[1]+ny*w,a+sd*(.95+flap),L*.25,L*.07,sd*.12);cx.fill();
        const b=hp[2],mx=-Math.sin(b)*sd,my=Math.cos(b)*sd,w2=wid(8/(N-1))*L*.8;fin(hp[0]+mx*w2,hp[1]+my*w2,b+sd*.7,L*.12,L*.035,sd*.1);cx.fill()})};
    if(shadow){cx.save();cx.translate(L*.07,L*.12);cx.fillStyle="rgba(4,6,30,.2)";body();cx.fill();tail();cx.restore();return}
    cx.save();cx.globalAlpha=.6;const fg=cx.createRadialGradient(tl[0],tl[1],0,tl[0],tl[1],L*.36);fg.addColorStop(0,f.base);fg.addColorStop(1,"rgba(255,255,255,.55)");cx.fillStyle=fg;tail();
    cx.fillStyle="rgba(255,255,255,.62)";fins();cx.restore();
    cx.save();body();cx.fillStyle=f.base;cx.fill();cx.clip();
    f.sp.forEach(s=>{const i=Math.min(N-1,Math.round(s.u*(N-1))),c=p[i],a=c[2],nx=-Math.sin(a),ny=Math.cos(a),w=wid(s.u)*L,x=c[0]+nx*w*s.s,y=c[1]+ny*w*s.s;
      cx.fillStyle=s.c;cx.beginPath();cx.ellipse(x,y,L*s.r,L*s.r*s.e,a+s.rot,0,TAU);cx.fill();cx.beginPath();cx.ellipse(x+Math.cos(a)*L*s.r*.7,y+Math.sin(a)*L*s.r*.7,L*s.r*.62,L*s.r*.5,a-s.rot,0,TAU);cx.fill()});
    /* roundness: darker along the edges, a soft light down the back */
    cx.lineJoin="round";cx.strokeStyle="rgba(20,10,50,.22)";cx.lineWidth=L*.07;body();cx.stroke();
    cx.lineCap="round";cx.strokeStyle="rgba(255,255,255,.3)";cx.lineWidth=L*.045;cx.beginPath();cx.moveTo(p[1][0],p[1][1]);for(let k=2;k<N-4;k++)cx.lineTo(p[k][0],p[k][1]);cx.stroke();
    cx.strokeStyle="rgba(30,20,60,.16)";cx.lineWidth=L*.014;cx.beginPath();cx.moveTo(p[5][0],p[5][1]);for(let k=6;k<N-4;k++)cx.lineTo(p[k][0],p[k][1]);cx.stroke();
    cx.restore();
    const h=p[1],ha=h[2],ex=-Math.sin(ha),ey=Math.cos(ha),ew=wid(1/(N-1))*L*.78;cx.fillStyle="rgba(18,18,40,.8)";[1,-1].forEach(sd=>{cx.beginPath();cx.arc(h[0]+ex*ew*sd,h[1]+ey*ew*sd,Math.max(.9,L*.017),0,TAU);cx.fill()})}
  function shade(hex,k){const n=parseInt(hex.slice(1),16),f=v=>Math.max(0,Math.min(255,Math.round(v+(k>0?(255-v)*k:v*k))));return "rgb("+f(n>>16)+","+f(n>>8&255)+","+f(n&255)+")"}
  function drawPad(p,C,pass){const x=p.x+Math.sin(t*.6+p.ph)*1.8,y=p.y+Math.cos(t*.45+p.ph)*1.4,rot=p.rot+Math.sin(t*.25+p.ph)*.05,leaf=()=>{cx.beginPath();cx.moveTo(0,0);cx.arc(0,0,p.r,.24,TAU-.24);cx.closePath()};
    cx.save();
    if(pass===0){cx.translate(x+p.r*.14,y+p.r*.26);cx.rotate(rot);cx.fillStyle="rgba(4,6,30,.22)";leaf();cx.fill();cx.restore();return}
    cx.translate(x,y);cx.rotate(rot);
    const col=shade(C[3],p.tone),g=cx.createRadialGradient(-p.r*.25,-p.r*.3,p.r*.05,0,0,p.r);g.addColorStop(0,shade(C[3],p.tone+.28));g.addColorStop(.55,col);g.addColorStop(1,shade(C[3],p.tone-.32));
    cx.fillStyle=g;leaf();cx.fill();cx.strokeStyle="rgba(255,255,255,.2)";cx.lineWidth=1;cx.stroke();
    cx.strokeStyle="rgba(255,255,255,.13)";for(let i=1;i<9;i++){const a=.24+i*(TAU-.48)/9;cx.beginPath();cx.moveTo(0,0);cx.lineTo(Math.cos(a)*p.r*.92,Math.sin(a)*p.r*.92);cx.stroke()}
    if(p.fl){const r=p.r*.62;cx.rotate(-rot);const gl=cx.createRadialGradient(0,0,0,0,0,r*1.9);gl.addColorStop(0,"rgba(255,255,255,.3)");gl.addColorStop(1,"rgba(255,255,255,0)");cx.fillStyle=gl;cx.beginPath();cx.arc(0,0,r*1.9,0,TAU);cx.fill();
      [[10,1,p.fl,.0],[8,.74,"#FFFFFF",.35],[6,.46,"#FFF7E8",.1]].forEach(l=>{for(let i=0;i<l[0];i++){cx.save();cx.rotate(i/l[0]*TAU+l[3]+p.ph);const len=r*l[1];cx.fillStyle=l[2];cx.beginPath();cx.moveTo(0,0);cx.quadraticCurveTo(len*.5,-len*.3,len,0);cx.quadraticCurveTo(len*.5,len*.3,0,0);cx.fill();cx.strokeStyle="rgba(190,90,140,.18)";cx.lineWidth=.6;cx.stroke();cx.restore()}});
      cx.fillStyle="#F7C948";cx.beginPath();cx.arc(0,0,r*.17,0,TAU);cx.fill()}
    cx.restore()}
  function draw(){const key=phase(),C=SKY[key];if(bgKey!==key+W+"x"+H){paintBg(C);bgKey=key+W+"x"+H}
    cx.setTransform(dpr,0,0,dpr,0,0);cx.globalAlpha=1;cx.globalCompositeOperation="source-over";cx.drawImage(bg,0,0,W,H);
    /* moving light on the water: two drifting layers of the same soft net */
    cx.globalCompositeOperation="soft-light";cx.globalAlpha=key==="night"?.5:.8;
    [[t*9,t*5,1.5],[-t*6+90,t*8+40,2.3]].forEach(l=>{const s=256*l[2],ox=((l[0]%s)+s)%s-s,oy=((l[1]%s)+s)%s-s;for(let x=ox;x<W;x+=s)for(let y=oy;y<H;y+=s)cx.drawImage(cau,x,y,s,s)});
    cx.globalAlpha=1;cx.globalCompositeOperation="source-over";
    pads.forEach(p=>drawPad(p,C,0));fish.forEach(f=>drawFish(f,true));fish.forEach(f=>drawFish(f,false));
    rip.forEach(r=>{const k=r.a/r.life;cx.lineWidth=1.5;[0,.3].forEach(o=>{const kk=k-o;if(kk>0){cx.strokeStyle="rgba(255,255,255,"+(.55*(1-k))+")";cx.beginPath();cx.ellipse(r.x,r.y,kk*r.R,kk*r.R*.74,0,0,TAU);cx.stroke()}})});
    pads.forEach(p=>drawPad(p,C,1));
    cx.globalCompositeOperation="screen";motes.forEach(m=>{const a=.2+.5*Math.sin(t*1.3+m.ph)**2,r=m.r*(key==="night"||key==="dusk"?3.2:2);const g=cx.createRadialGradient(m.x,m.y,0,m.x,m.y,r);g.addColorStop(0,C[4]);g.addColorStop(1,"rgba(255,255,255,0)");cx.globalAlpha=a;cx.fillStyle=g;cx.fillRect(m.x-r,m.y-r,r*2,r*2)});
    cx.globalAlpha=1;cx.globalCompositeOperation="source-over";
    const v=cx.createLinearGradient(0,0,0,H);v.addColorStop(0,"rgba(6,8,36,.42)");v.addColorStop(.5,"rgba(6,8,36,0)");cx.fillStyle=v;cx.fillRect(0,0,W,H)}
  function frame(ts){if(!run)return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;step(dt);draw();raf=requestAnimationFrame(frame)}
  function at(e){const r=cv.getBoundingClientRect(),nx=e.clientX-r.left,ny=e.clientY-r.top;if(Math.hypot(nx-ptr.x,ny-ptr.y)>60&&rip.length<4)rip.push({x:nx,y:ny,a:0,life:1.4,R:22});ptr.x=nx;ptr.y=ny;ptr.on=1.4}
  cv.addEventListener("pointermove",at);cv.addEventListener("pointerdown",e=>{at(e);rip.push({x:ptr.x,y:ptr.y,a:0,life:2,R:52})});
  const calm=!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches),start=()=>{if(run||document.hidden||calm||!cv.offsetParent)return;run=true;last=performance.now();raf=requestAnimationFrame(frame)},stop=()=>{run=false;cancelAnimationFrame(raf)};
  document.addEventListener("visibilitychange",()=>document.hidden?stop():start());
  if(window.ResizeObserver)new ResizeObserver(()=>{const r=cv.getBoundingClientRect();if(r.width&&(Math.abs(r.width-W)>1||Math.abs(r.height-H)>1)){size();for(let i=0;i<60;i++)step(.033);draw()}}).observe(cv);
  size();for(let i=0;i<120;i++)step(.033);draw();
  if(!opt.manual)start();
  return {step:dt=>{step(dt);draw()},point:(x,y,tap)=>{ptr.x=x;ptr.y=y;ptr.on=1.4;if(tap)rip.push({x,y,a:0,life:2,R:52})},stop,start}}

/* living header, cat scene: a painted-looking cat peeks at goldfish. All drawn in code, no images.
   opt.kind: "bowl" (cat peeks over the table at a glass bowl) or "water" (the whole header is an aquarium, the cat looks in through the glass).
   Eyes follow the pointer or a finger; left alone they follow a fish, or the tilt of the phone. Fish drift after a pointer held in the water. */
function catScene(cv,opt){
  opt=opt||{};const K=opt.kind||"water",cx=cv.getContext("2d"),TAU=Math.PI*2,R=(a,b)=>a+Math.random()*(b-a),L=(a,b,k)=>a+(b-a)*k,CL=(v,a,b)=>Math.max(a,Math.min(b,v));
  let W=0,H=0,dpr=1,t=0,raf=0,last=0,run=false,head=null,grain=null;
  const ptr={x:0,y:0,on:0},tilt={x:0,y:0,on:0,ok:false},eye={x:0,y:0},fish=[],bub=[],G={};
  const cat={up:0,duck:0,spread:0,earL:0,earR:0,nextEar:2,blink:0,nextBlink:2.5,paw:0,pawX:0,pawY:0,wide:.3,nextBub:.4,nextDart:4};
  const SKY={ /* wall top, wall bottom, table top, table bottom, water top, water bottom */
    dawn:["#F6D9C9","#FBE9C8","#B9C2F2","#9AA5E6","#9FD6E8","#3F7FC0"],
    day:["#FBE7A8","#FDF0C4","#BFD0F6","#A3B6EE","#8FD0EA","#2F74C2"],
    dusk:["#E9A0A8","#F6C9A0","#8E8AD6","#6F6BC0","#6FA9DA","#27458F"],
    night:["#2A2A66","#3B3480","#3A3C86","#2A2B6A","#3F7DC0","#141B55"]};
  const phase=()=>{const h=opt.hour!=null?opt.hour:new Date().getHours();return h<5?"night":h<9?"dawn":h<17?"day":h<20?"dusk":"night"};
  const FC=[{b:["#E2501A","#FF8A2B","#FFC980"],f:"255,150,60",veil:1},{b:["#F2EADF","#FFFFFF","#FFF4E6"],f:"255,236,220",veil:1.25,patch:"#EE6428"},{b:["#E39A2E","#FFC552","#FFE8AE"],f:"255,205,110",veil:.9},{b:["#D8431C","#F96B2C","#FFB27A"],f:"255,120,70",veil:1.1}];
  let sd=11;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};
  /* ---------- the cat's head, painted once into its own canvas (units: 1 = half the width of the skull) ---------- */
  const isDark=(x,y)=>{const ax=Math.abs(x);if(y<-.36){const a=Math.atan2(ax,-(y+.02));return Math.abs(a-.14)<.055||Math.abs(a-.46)<.075||Math.abs(a-.84)<.085}
    if(ax>.7){const yy=y-(ax-.7)*.3;return Math.abs(yy+.0)<.045||Math.abs(yy-.22)<.045}return false};
  const isWhite=(x,y)=>{const ax=Math.abs(x);return(y>-.46&&ax<.04+Math.max(0,y+.46)*.17)||(y>.2&&ax<.36+(y-.2)*1.7)};
  function buildHead(r){const c=document.createElement("canvas"),k=Math.min(2,dpr)*r;c.width=Math.ceil(4.8*k);c.height=Math.ceil(3.9*k);const g=c.getContext("2d");g.translate(2.4*k,2.1*k);g.scale(k,k);g.lineCap="round";g.lineJoin="round";sd=11;
    const DK=opt.coat==="dark",ST=opt.st==null?.55:opt.st,DARK=DK?"#16110E":"#2E241D",COAT=DK?"#4A3F36":"#8B7964",WH=["#FFFFFF","#F7F1E8","#EEE6DA"];
    /* a soft brush mark: the same path stroked several times, wide and faint to narrow and strong */
    const soft=(path,w,col,al)=>{g.strokeStyle=col;for(let i=0;i<5;i++){g.globalAlpha=al*(.18+i*.12);g.lineWidth=w*(1.7-i*.3);path();g.stroke()}g.globalAlpha=1};
    const spike=(x,y,ang,len,w,col)=>{g.fillStyle=col;g.beginPath();g.moveTo(x-Math.sin(ang)*w,y+Math.cos(ang)*w);g.quadraticCurveTo(x+Math.cos(ang)*len*.6,y+Math.sin(ang)*len*.6-.05,x+Math.cos(ang)*len,y+Math.sin(ang)*len-.04);g.quadraticCurveTo(x+Math.cos(ang)*len*.5,y+Math.sin(ang)*len*.5+.03,x+Math.sin(ang)*w,y-Math.cos(ang)*w);g.closePath();g.fill()};
    /* one ear, painted on its own so that it can turn */
    const ec=document.createElement("canvas");ec.width=Math.ceil(1.5*k);ec.height=Math.ceil(1.8*k);(g=>{g.translate(1.4*k,1.65*k);g.scale(k,k);g.lineCap="round";
      const eg=g.createLinearGradient(0,-1.4,0,-.2);eg.addColorStop(0,DK?"#241D19":"#4A3C31");eg.addColorStop(1,DK?"#3F352E":"#7A6957");g.fillStyle=eg;g.beginPath();g.moveTo(-1.14,-.1);g.quadraticCurveTo(-1.2,-.95,-1.0,-1.44);g.quadraticCurveTo(-.6,-1.12,-.26,-.6);g.closePath();g.fill();
      const pg=g.createLinearGradient(-1,-1.2,-.5,-.5);pg.addColorStop(0,"#E9B3AE");pg.addColorStop(1,"#C98C8E");g.fillStyle=pg;g.beginPath();g.moveTo(-1.02,-.38);g.quadraticCurveTo(-1.08,-.92,-.97,-1.22);g.quadraticCurveTo(-.68,-1.0,-.48,-.62);g.closePath();g.fill();
      for(let i=0;i<9;i++){const u=i/8;g.strokeStyle="rgba(150,90,96,.35)";g.lineWidth=.02;g.beginPath();g.moveTo(L(-.98,-.56,u),L(-.46,-.66,u));g.quadraticCurveTo(L(-1.0,-.74,u),-.9,L(-.97,-.86,u),L(-1.14,-1.0,u));g.stroke()}
      for(let i=0;i<7;i++){const u=i/6;g.strokeStyle=WH[i%3];g.globalAlpha=.85;g.lineWidth=.012;g.beginPath();g.moveTo(L(-.62,-.46,u),L(-.62,-.66,u));g.quadraticCurveTo(L(-.74,-.6,u),-.86,L(-.92,-.72,u),L(-1.0,-.9,u));g.stroke()}g.globalAlpha=1;
      })(ec.getContext("2d"));
    /* cheek tufts and a few hairs on the crown, then the smooth head */
    [-1,1].forEach(s=>{g.save();g.scale(s,1);for(let i=0;i<7;i++){const u=i/6,y=L(.0,.8,u)+(rnd()-.5)*.05,x=-1.12-Math.sin(u*Math.PI*.9)*.1;spike(x,y,Math.PI+L(.2,-.25,u)+(rnd()-.5)*.15,.07+Math.sin(u*Math.PI)*.07+rnd()*.04,.06,DK?'#463B33':'#8E7C66')}g.restore()});
    
    const skull=()=>{g.beginPath();g.moveTo(0,-.76);g.bezierCurveTo(.5,-.78,.96,-.62,1.1,-.16);g.bezierCurveTo(1.2,.12,1.3,.5,1.14,.9);g.lineTo(.95,1.3);g.lineTo(-.95,1.3);g.lineTo(-1.14,.9);g.bezierCurveTo(-1.3,.5,-1.2,.12,-1.1,-.16);g.bezierCurveTo(-.96,-.62,-.5,-.78,0,-.76);g.closePath()};
    const bg=g.createLinearGradient(0,-.75,0,1);bg.addColorStop(0,DK?"#2C2420":"#5E4F42");bg.addColorStop(.3,DK?"#40362F":"#85735F");bg.addColorStop(1,DK?"#4E433A":"#9C8A72");skull();g.fillStyle=bg;g.fill();g.save();skull();g.clip();
    /* pale fur round the eyes */
    [-1,1].forEach(s=>{const eg=g.createRadialGradient(s*.5,.04,.1,s*.5,.04,.5);eg.addColorStop(0,"rgba(214,198,170,"+(DK?.3:.8)+")");eg.addColorStop(1,"rgba(214,198,170,0)");g.fillStyle=eg;g.fillRect(s*.5-.6,-.6,1.2,1.3)});
    /* tabby stripes */
    [-1,1].forEach(s=>{[[.08,-.3,.1,-.74,.05],[.24,-.34,.34,-.72,.06],[.42,-.36,.62,-.66,.065]].forEach(q=>soft(()=>{g.beginPath();g.moveTo(s*q[0],q[1]);g.quadraticCurveTo(s*(q[0]+q[2])/2-s*.02,(q[1]+q[3])/2,s*q[2],q[3])},q[4],DARK,.95*ST));
      [[.78,-.02,1.16,-.14,.05],[.8,.22,1.18,.2,.05],[.7,-.3,1.1,-.42,.045]].forEach(q=>soft(()=>{g.beginPath();g.moveTo(s*q[0],q[1]);g.quadraticCurveTo(s*(q[0]+q[2])/2,(q[1]+q[3])/2+.03,s*q[2],q[3])},q[4],DARK,.9*ST))});
    /* white blaze and muzzle, with a feathered edge */
    const blaze=()=>{g.beginPath();g.moveTo(0,.14);g.bezierCurveTo(.22,.14,.34,.26,.5,.36);g.bezierCurveTo(.7,.46,.9,.52,1.0,.66);g.lineTo(1.0,1.3);g.lineTo(-1.0,1.3);g.lineTo(-1.0,.66);g.bezierCurveTo(-.9,.52,-.7,.46,-.5,.36);g.bezierCurveTo(-.34,.26,-.22,.14,0,.14);g.closePath()};
    blaze();g.fillStyle="#FBF8F2";g.fill();
    for(let i=0;i<70;i++){const sgn=rnd()<.5?-1:1,u=rnd();let x,y;{const v=u;x=sgn*L(0,1.0,v);y=.14+Math.pow(v,1.15)*.5}
      const d=Math.atan2(y-.5,x)+(rnd()-.5)*.6,len=.02+rnd()*.025;g.strokeStyle=WH[i%3];g.globalAlpha=.9;g.lineWidth=.014+rnd()*.012;g.beginPath();g.moveTo(x,y+.02);g.lineTo(x+Math.cos(d)*len,y+Math.sin(d)*len);g.stroke()}g.globalAlpha=1;
    /* a light veil of fine hairs for texture */
    for(let i=0;i<1600;i++){const x=(rnd()*2-1)*1.15,y=L(-.74,1.3,rnd()),d=Math.atan2(y-.3,x)+(rnd()-.5)*.5,len=.05+rnd()*.08;g.strokeStyle=rnd()<.5?"rgba(255,245,228,.16)":"rgba(40,28,20,.14)";g.lineWidth=.01+rnd()*.01;g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(d)*len,y+Math.sin(d)*len);g.stroke()}
    const lt=g.createRadialGradient(-.4,-.5,0,-.4,-.5,1);lt.addColorStop(0,"rgba(255,244,225,.16)");lt.addColorStop(1,"rgba(255,244,225,0)");g.fillStyle=lt;g.fillRect(-1.3,-1,2.6,2.4);g.restore();
    /* nose */
    const ng=g.createLinearGradient(0,.3,0,.5);ng.addColorStop(0,"#EDA9B2");ng.addColorStop(1,"#CF7F8E");g.fillStyle=ng;g.beginPath();g.moveTo(-.11,.34);g.quadraticCurveTo(0,.3,.11,.34);g.quadraticCurveTo(.07,.46,0,.49);g.quadraticCurveTo(-.07,.46,-.11,.34);g.closePath();g.fill();
    g.strokeStyle="rgba(120,95,90,.55)";g.lineWidth=.018;g.beginPath();g.moveTo(0,.49);g.lineTo(0,.6);g.quadraticCurveTo(-.1,.74,-.26,.64);g.moveTo(0,.6);g.quadraticCurveTo(.1,.74,.26,.64);g.stroke();
    return{c:c,k:k,e:ec}}
  function buildGrain(){const c=document.createElement("canvas");c.width=c.height=160;const g=c.getContext("2d"),d=g.createImageData(160,160);for(let i=0;i<d.data.length;i+=4){const v=Math.random();d.data[i]=d.data[i+1]=d.data[i+2]=v>.5?255:0;d.data[i+3]=Math.random()*16}g.putImageData(d,0,0);return c}
  /* ---------- goldfish ---------- */
  function smooth(p){cx.beginPath();const n=p.length;cx.moveTo((p[n-1][0]+p[0][0])/2,(p[n-1][1]+p[0][1])/2);for(let i=0;i<n;i++){const q=p[(i+1)%n];cx.quadraticCurveTo(p[i][0],p[i][1],(p[i][0]+q[0])/2,(p[i][1]+q[1])/2)}cx.closePath()}
  function goldfish(f){const l=f.L,s=f.face>=0?Math.max(.25,f.face):Math.min(-.25,f.face),N=14,top=[],bot=[],mid=[],C=f.c;
    cx.save();cx.translate(f.x,f.y);cx.rotate(CL(f.vy/60,-.3,.3)*Math.sign(s));cx.scale(s,1);cx.lineJoin="round";cx.lineCap="round";
    for(let i=0;i<=N;i++){const u=i/N,x=l*(.5-u*.84),bend=Math.sin(f.ph-u*3.2)*u*u*l*.07,hh=l*(.265*Math.pow(Math.sin(Math.PI*Math.pow(u,.6)),.8)*(1-u*.3)+.022);mid.push([x,bend]);top.push([x,bend-hh]);bot.push([x,bend+hh])}
    const bx=mid[N][0]+l*.03,by=mid[N][1],KK=12,ends=[];
    for(let k=0;k<=KK;k++){const a=L(-1.05,1.05,k/KK),len=l*(.5+.16*Math.abs(Math.sin(a*1.5)))*C.veil,wv=Math.sin(f.ph-3.4-Math.abs(a)*1.1)*l*.11+Math.sin(f.ph*.5+k)*l*.015;ends.push([bx-Math.cos(a)*len,by+Math.sin(a)*len*.9+wv])}
    const fin=(a0,a1)=>{const g=cx.createRadialGradient(bx,by,l*.04,bx,by,l*.7*C.veil);g.addColorStop(0,"rgba("+C.f+","+a0+")");g.addColorStop(1,"rgba("+C.f+","+a1+")");return g};
    cx.fillStyle=fin(.95,.3);cx.beginPath();cx.moveTo(bx+l*.04,by-l*.03);for(let k=0;k<=KK;k++){const e=ends[k],p=ends[Math.max(0,k-1)];cx.quadraticCurveTo((p[0]+e[0])/2-l*.015,(p[1]+e[1])/2,e[0],e[1])}cx.lineTo(bx+l*.04,by+l*.03);cx.closePath();cx.fill();
    cx.strokeStyle="rgba(255,255,255,.22)";cx.lineWidth=Math.max(.5,l*.008);ends.forEach((e,k)=>{if(k%1===0){cx.beginPath();cx.moveTo(bx,by);cx.quadraticCurveTo((bx+e[0])/2,(by+e[1])/2+Math.sin(f.ph-2.4)*l*.02,e[0],e[1]);cx.stroke()}});
    /* dorsal, ventral and anal fins */
    cx.fillStyle="rgba("+C.f+",.78)";cx.beginPath();cx.moveTo(top[3][0],top[3][1]+l*.02);for(let i=3;i<=10;i++){const u=(i-3)/7,rz=l*.2*Math.pow(Math.sin(Math.PI*Math.pow(u,.7)),.8);cx.lineTo(top[i][0]-l*.07*u+Math.sin(f.ph-i*.5)*l*.012,top[i][1]-rz)}cx.lineTo(top[10][0],top[10][1]+l*.02);cx.closePath();cx.fill();
    [[7,.2,.1],[10,.17,.16]].forEach(q=>{const b=bot[q[0]];cx.beginPath();cx.moveTo(b[0]+l*.05,b[1]-l*.02);cx.quadraticCurveTo(b[0]-l*.02,b[1]+l*q[1]*.7,b[0]-l*q[2]-l*.08+Math.sin(f.ph-q[0]*.4)*l*.02,b[1]+l*q[1]);cx.quadraticCurveTo(b[0]-l*.1,b[1]+l*.04,b[0]-l*.08,b[1]-l*.02);cx.closePath();cx.fill()});
    /* body */
    const out=top.concat(bot.slice().reverse());smooth(out);const g=cx.createLinearGradient(0,-l*.3,0,l*.3);g.addColorStop(0,C.b[0]);g.addColorStop(.5,C.b[1]);g.addColorStop(1,C.b[2]);cx.fillStyle=g;cx.fill();cx.save();smooth(out);cx.clip();
    if(C.patch){cx.fillStyle=C.patch;f.pt.forEach(q=>{cx.globalAlpha=.9;cx.beginPath();cx.ellipse(l*q[0],l*q[1],l*q[2],l*q[3],q[4],0,TAU);cx.fill()});cx.globalAlpha=1}
    cx.strokeStyle="rgba(255,255,255,.16)";cx.lineWidth=Math.max(.5,l*.01);for(let i=0;i<5;i++)for(let j=0;j<4;j++){const sx=l*(.12-i*.11)+(j%2)*l*.05,sy=l*(-.13+j*.085)+mid[Math.min(N,3+i*2)][1];cx.beginPath();cx.arc(sx,sy,l*.05,-1.2,1.2);cx.stroke()}
    const hl=cx.createLinearGradient(0,-l*.26,0,-l*.02);hl.addColorStop(0,"rgba(255,255,255,0)");hl.addColorStop(.5,"rgba(255,255,255,.34)");hl.addColorStop(1,"rgba(255,255,255,0)");cx.fillStyle=hl;cx.fillRect(-l*.3,-l*.3,l*.75,l*.3);
    cx.strokeStyle="rgba(120,40,10,.22)";cx.lineWidth=Math.max(.6,l*.012);cx.beginPath();cx.arc(l*.14,0,l*.2,-.85,.85);cx.stroke();cx.restore();
    cx.fillStyle="rgba("+C.f+",.8)";cx.beginPath();cx.ellipse(l*.1,l*.11,l*.13,l*.05,.7+Math.sin(f.ph*1.3)*.35,0,TAU);cx.fill();
    cx.fillStyle="#15131A";cx.beginPath();cx.arc(l*.36,-l*.035,l*.036,0,TAU);cx.fill();cx.strokeStyle="rgba(255,225,150,.9)";cx.lineWidth=Math.max(.5,l*.012);cx.stroke();cx.fillStyle="rgba(255,255,255,.9)";cx.beginPath();cx.arc(l*.37,-l*.047,l*.011,0,TAU);cx.fill();cx.restore()}
  /* ---------- layout and motion ---------- */
  function clampW(p){if(K==="bowl"){const dx=(p.x-G.wcx)/G.wrx,dy=(p.y-G.wcy)/G.wry,d=Math.hypot(dx,dy);if(d>1){p.x=G.wcx+dx/d*G.wrx;p.y=G.wcy+dy/d*G.wry}}else{p.x=CL(p.x,G.fx0,G.fx1);p.y=CL(p.y,G.fy0,G.fy1)}return p}
  function inW(x,y){return K==="bowl"?Math.hypot((x-G.wcx)/(G.wrx*1.25),(y-G.wcy)/(G.wry*1.35))<1:true}
  function aim(f){if(K==="water"){let best=null,bs=-1;for(let i=0;i<14;i++){const side=Math.random()<.75?Math.sign(f.x-G.cx)||-1:0,x=side<0?R(G.fx0,Math.max(G.fx0+10,G.cx-G.r*1.35)):side>0?R(Math.min(G.fx1-10,G.cx+G.r*1.35),G.fx1):R(G.fx0,G.fx1),y=R(G.fy0,G.fy1);
        if(Math.hypot((x-G.cx)/(G.r*1.3),(y-(G.cy-G.r*.2))/(G.r*.8))<1)continue;let m=1e9;fish.forEach(o=>{if(o!==f){m=Math.min(m,Math.hypot(x-o.x,y-o.y),Math.hypot(x-(o.tx||o.x),y-(o.ty||o.y)))}});if(m>bs){bs=m;best=[x,y]}}
      if(!best)best=[R(G.fx0,G.cx-G.r*1.3),R(G.fy0,G.fy1)];f.tx=best[0];f.ty=best[1];f.tm=R(4,9);return}
    if(K==="bowl"){const a=R(0,TAU),k=Math.sqrt(R(0,1));f.tx=G.wcx+Math.cos(a)*G.wrx*k;f.ty=G.wcy+Math.sin(a)*G.wry*k}else{f.tx=R(G.fx0,G.fx1);f.ty=R(G.fy0,G.fy1)}f.tm=R(3,7)}
  function size(){const r=cv.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=Math.max(200,r.width);H=Math.max(120,r.height);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);const small=W<520;let n,fl;
    if(K==="bowl"){G.ty=H*.62;G.r=Math.min(H*.27,W*.17);G.cx=W*(small?.72:.68);G.cy=G.ty-G.r*.5;G.bot=G.ty+(H-G.ty)*.74;G.br=Math.min(H*.4,W*(small?.23:.2));G.bx=W*(small?.27:.3);G.by=G.bot-G.br*.9;G.wtop=G.by-G.br*.5;G.wcx=G.bx;G.wcy=G.by+G.br*.2;G.wrx=G.br*.64;G.wry=G.br*.42;fl=G.br*.38;n=3}
    else{G.sand=H*.1;G.ty=H-G.sand*.55;G.r=Math.min(H*.4,W*.23);G.cx=W*(small?.6:.62);G.cy=G.ty-G.r*.44;fl=H*(small?.17:.2);G.fx0=fl*.7;G.fx1=W-fl*.7;G.fy0=fl*.5;G.fy1=H-G.sand-fl*.4;G.wtop=-10;n=small?3:4}
    fish.length=0;for(let i=0;i<n;i++){const f={c:FC[i%FC.length],L:fl*L(1,.72,i/Math.max(1,n-1)),ph:R(0,TAU),ph0:R(0,TAU),burst:0,x:0,y:0,vx:0,vy:0,face:i%2?1:-1,sp:R(13,20)*(small?.8:1)*(K==="bowl"?.8:1.3),ox:R(-1,1),oy:R(-1,1),pt:[[.28,-.14,.16,.12,.3],[-.02,.02,.14,.16,1],[-.24,-.08,.12,.1,.4],[.4,.06,.08,.07,0]]};fish.push(f);aim(f);f.x=f.tx;f.y=f.ty}fish.forEach(f=>aim(f));
    head=buildHead(G.r);if(!grain)grain=buildGrain();eye.x=W*.3;eye.y=H*.5}
  function step(dt){t+=dt;if(ptr.on>0)ptr.on-=dt;if(tilt.on>0)tilt.on-=dt;const follow=ptr.on>0&&inW(ptr.x,ptr.y)&&(K==="bowl"||Math.hypot(ptr.x-G.cx,ptr.y-G.cy)>0);
    let near1=null,nd=1e9;if(follow)fish.forEach(f=>{const q=Math.hypot(f.x-ptr.x,f.y-ptr.y);if(q<nd){nd=q;near1=f}});
    fish.forEach(f=>{f.burst=Math.max(0,f.burst-dt*.7);f.tm-=dt;if(follow&&f.burst<=0&&(K==="bowl"||f===near1)){const p=clampW({x:ptr.x+f.ox*f.L*1.4,y:ptr.y+f.oy*f.L*.9});f.tx=p.x;f.ty=p.y;f.tm=1.5}
      let dx=f.tx-f.x,dy=f.ty-f.y,d=Math.hypot(dx,dy)||1;if((d<f.L*.4&&!follow)||f.tm<=0){aim(f);dx=f.tx-f.x;dy=f.ty-f.y;d=Math.hypot(dx,dy)||1}
      const sp=f.sp*(1+f.burst*2.4)*(follow?1.5:1)*(d<f.L*.6?.25+.75*d/(f.L*.6):1);f.vx+=(dx/d*sp-f.vx)*Math.min(1,dt*1.3);f.vy+=(dy/d*sp*.6-f.vy)*Math.min(1,dt*1.3);
      fish.forEach(o=>{if(o!==f){const ax=f.x-o.x,ay=f.y-o.y,dd=Math.hypot(ax,ay)||1,m=(f.L+o.L)*(K==="water"?1.1:.6);if(dd<m){f.vx+=ax/dd*(m-dd)*dt*3;f.vy+=ay/dd*(m-dd)*dt*3}}});f.x+=f.vx*dt;f.y+=f.vy*dt+Math.sin(t*.9+f.ph0)*2.2*dt;clampW(f);f.ph+=dt*(2.6+Math.hypot(f.vx,f.vy)*.11);if(Math.abs(f.vx)>1.5)f.face+=(Math.sign(f.vx)-f.face)*Math.min(1,dt*3.2)});
    cat.nextDart-=dt;if(cat.nextDart<=0){const f=fish[Math.floor(R(0,fish.length))];f.burst=1;aim(f);cat.nextDart=R(4,8)}
    cat.nextBub-=dt;if(cat.nextBub<=0){const f=fish[Math.floor(R(0,fish.length))],own=Math.random()<.35;bub.push({x:own?f.x+f.face*f.L*.5:(K==="bowl"?G.wcx+G.wrx*.5:W*.12)+R(-5,5),y:own?f.y:(K==="bowl"?G.wcy+G.wry:H+4),r:R(1.2,3.4),v:R(22,40),p:R(0,TAU)});cat.nextBub=R(.25,.9)}
    for(let i=bub.length-1;i>=0;i--){const b=bub[i];b.y-=b.v*dt;b.x+=Math.sin(t*3+b.p)*8*dt;if(b.y<G.wtop+2)bub.splice(i,1)}
    let tx,ty;const bf=fish.filter(f=>f.burst>.5)[0];if(ptr.on>0){tx=ptr.x;ty=ptr.y}else if(tilt.ok&&tilt.on>0){tx=G.cx+tilt.x*W*.6;ty=G.cy+tilt.y*H*.9}else{const g=bf||fish[Math.floor(t/4)%fish.length];tx=g.x;ty=g.y}
    eye.x+=(tx-eye.x)*Math.min(1,dt*5);eye.y+=(ty-eye.y)*Math.min(1,dt*5);
    cat.wide+=((bf||cat.paw>0||ptr.on>0?1:.45)-cat.wide)*Math.min(1,dt*3);cat.nextBlink-=dt;if(cat.nextBlink<=0){cat.blink=1;cat.nextBlink=R(3,7)}cat.blink=Math.max(0,cat.blink-dt*5);if(cat.paw>0)cat.paw=Math.max(0,cat.paw-dt/1.3);
    const near=fish.some(f=>Math.hypot(f.x-G.cx,f.y-(G.cy-G.r*.3))<G.r*1.25);cat.spread+=(((bf||near||cat.alert>0)?1:0)-cat.spread)*Math.min(1,dt*3.5);if(cat.alert>0)cat.alert-=dt;if(cat.duck>0)cat.duck-=dt;cat.up+=((cat.duck>0?.25:1)-cat.up)*Math.min(1,dt*(cat.duck>0?9:2.2));
    cat.nextEar-=dt;if(cat.nextEar<=0){if(Math.random()<.5)cat.earL=1;else cat.earR=1;cat.nextEar=R(2,5)}cat.earL=Math.max(0,cat.earL-dt*3);cat.earR=Math.max(0,cat.earR-dt*3)}
  /* ---------- drawing ---------- */
  function drawCat(night){const r=G.r,gx=CL((eye.x-G.cx)/(W*.4),-1,1),gy=CL((eye.y-G.cy)/(H*.6),-1,1),hx=G.cx+gx*r*.06,hy=G.cy+gy*r*.03+(K==="water"?(1-cat.up)*r*.85+Math.sin(t*.7)*r*.035:Math.sin(t*1.2)*r*.008);
    cx.save();cx.translate(hx,hy);cx.rotate((K==="water"?-.09:0)+gx*.04);cx.scale(1.13,.87);
    [-1,1].forEach(s=>{const tw=s<0?cat.earL:cat.earR;cx.save();cx.scale(s,1);cx.translate(-.74*r,-.4*r);cx.rotate(-(.12+cat.spread*.24+Math.sin(tw*Math.PI)*.16));cx.drawImage(head.e,(-1.4+.74)*r,(-1.65+.4)*r,head.e.width/head.k*r,head.e.height/head.k*r);cx.restore()});
    cx.drawImage(head.c,-2.4*r,-2.1*r,head.c.width/head.k*r,head.c.height/head.k*r);cx.scale(r,r);cx.lineCap="round";
    [-1,1].forEach(s=>{cx.save();cx.translate(s*.5,.04);cx.scale(s/1.13*1.06,1/.87*.96);const z=(opt.eye||.25)/.215;cx.scale(z,z);const ex=.215,ey=.205;
      cx.fillStyle="#1C1612";cx.beginPath();cx.ellipse(0,0,ex+.035,ey+.035,0,0,TAU);cx.fill();
      cx.beginPath();cx.ellipse(0,0,ex,ey,0,0,TAU);const g=cx.createRadialGradient(0,.03,.03,0,0,ex);g.addColorStop(0,night?"#FFF6A8":"#FBEF8E");g.addColorStop(.65,"#F0E26A");g.addColorStop(.92,"#CFC552");g.addColorStop(1,"#A9A444");cx.fillStyle=g;cx.fill();cx.save();cx.clip();
      const pw=L(.12,.158,Math.max(cat.wide,night?.85:0)),pxx=gx*s*.05,pyy=gy*.035;cx.fillStyle="#0D0C11";cx.beginPath();cx.ellipse(pxx,pyy,pw,.158,0,0,TAU);cx.fill();
      const lid=cx.createLinearGradient(0,-ey,0,-ey*.3);lid.addColorStop(0,"rgba(25,15,10,.18)");lid.addColorStop(1,"rgba(25,15,10,0)");cx.fillStyle=lid;cx.fillRect(-ex,-ey,ex*2,ey);
      cx.strokeStyle="rgba(255,255,255,.9)";cx.lineWidth=.03;cx.beginPath();cx.arc(pxx,pyy,.105,Math.PI*(s>0?1.08:1.5),Math.PI*(s>0?1.5:1.92));cx.stroke();cx.fillStyle="rgba(255,255,255,.55)";cx.beginPath();cx.arc(pxx+s*.07,pyy+.08,.02,0,TAU);cx.fill();
      if(cat.blink>0){cx.fillStyle=opt.coat==="dark"?"#4A3F36":"#94826C";cx.beginPath();cx.ellipse(0,-ey*1.6+Math.min(1,cat.blink*1.4)*ey*2.4,ex*1.3,ey*1.5,0,0,TAU);cx.fill()}cx.restore();cx.restore()});
    /* whiskers and long brow hairs, thin and sparse */
    cx.strokeStyle="rgba(255,255,255,.9)";cx.lineWidth=.011;[-1,1].forEach(s=>{for(let i=0;i<3;i++){const w=Math.sin(t*1.6+i)*.02;cx.beginPath();cx.moveTo(s*.3,.52+i*.03);cx.quadraticCurveTo(s*1.0,.34+i*.08,s*1.85,.1+i*.2+w);cx.stroke()}
      [[.2,.18,-1.34],[.3,.38,-1.5],[.38,.62,-1.4],[.44,.86,-1.2]].forEach((q,i)=>{cx.beginPath();cx.moveTo(s*q[0],-.44);cx.quadraticCurveTo(s*(q[0]+q[1])/2-s*.04,-.95,s*q[1]+Math.sin(t*1.3+i)*.012,q[2]);cx.stroke()})});
    cx.restore()}
  function drawPaws(){const r=G.r,k=cat.paw>0?Math.sin((1-cat.paw)*Math.PI):0;[-1,1].forEach(s=>{let px=G.cx+s*r*.62,py=G.ty+r*.04;if(s<0&&k>0){const tx=L(px,cat.pawX,k),ty=L(py,cat.pawY,k);cx.strokeStyle="#FBF8F2";cx.lineCap="round";cx.lineWidth=r*.34;cx.beginPath();cx.moveTo(px,py-r*.05);cx.quadraticCurveTo(L(px,tx,.5),Math.min(py,ty)-r*.5*k,tx,ty);cx.stroke();px=tx;py=ty}
      cx.fillStyle="rgba(20,20,70,.16)";cx.beginPath();cx.ellipse(px+2,py+r*.12,r*.27,r*.09,0,0,TAU);cx.fill();const g=cx.createRadialGradient(px,py-r*.06,0,px,py,r*.3);g.addColorStop(0,"#FFFFFF");g.addColorStop(1,"#E9E1D6");cx.fillStyle=g;cx.beginPath();cx.ellipse(px,py,r*.27,r*.18,0,0,TAU);cx.fill();
      cx.strokeStyle="rgba(150,130,115,.5)";cx.lineWidth=Math.max(.8,r*.016);[-.3,0,.3].forEach(o=>{cx.beginPath();cx.moveTo(px+o*r*.3,py+r*.04);cx.lineTo(px+o*r*.33,py+r*.15);cx.stroke()})})}
  function plant(x,y,h,col,n,dir){cx.lineCap="round";for(let i=0;i<n;i++){const o=(i-(n-1)/2)*h*.1,sw=Math.sin(t*.8+i*1.3+x)*h*.1;cx.strokeStyle=col;cx.lineWidth=Math.max(2,h*.05);cx.beginPath();cx.moveTo(x+o,y);cx.bezierCurveTo(x+o*1.5-sw*.3,y-dir*h*.4,x+o*2+sw,y-dir*h*.7,x+o*2.6+sw*1.3,y-dir*h*(.8+.2*((i*7)%3)/2));cx.stroke()}}
  function rays(x,y,w,h){cx.save();cx.globalCompositeOperation="screen";for(let i=0;i<5;i++){const xx=x+((i*.23+t*.012)%1)*w,g=cx.createLinearGradient(0,y,0,y+h);g.addColorStop(0,"rgba(255,255,255,.16)");g.addColorStop(1,"rgba(255,255,255,0)");cx.fillStyle=g;cx.beginPath();cx.moveTo(xx,y);cx.lineTo(xx+w*.07,y);cx.lineTo(xx+w*.07-h*.3,y+h);cx.lineTo(xx-w*.03-h*.3,y+h);cx.closePath();cx.fill()}cx.restore()}
  function bubbles(){bub.forEach(b=>{cx.strokeStyle="rgba(255,255,255,.8)";cx.lineWidth=1;cx.fillStyle="rgba(255,255,255,.2)";cx.beginPath();cx.arc(b.x,b.y,b.r,0,TAU);cx.fill();cx.stroke()})}
  function drawBowl(C){const bx=G.bx,by=G.by,br=G.br,neck=by-br*.8,a=.42,shape=()=>{cx.beginPath();cx.arc(bx,by,br,-Math.PI/2+Math.acos(.8),Math.PI/2-a);cx.arc(bx,by,br,Math.PI/2+a,Math.PI*1.5-Math.acos(.8));cx.closePath()};
    cx.fillStyle="rgba(20,20,70,.2)";cx.beginPath();cx.ellipse(bx+8,G.bot+1,br*.85,br*.11,0,0,TAU);cx.fill();
    shape();cx.fillStyle="rgba(255,255,255,.18)";cx.fill();cx.save();shape();cx.clip();cx.save();cx.beginPath();cx.rect(bx-br,G.wtop,br*2,br*2);cx.clip();
    const g=cx.createLinearGradient(0,G.wtop,0,by+br);g.addColorStop(0,C[4]);g.addColorStop(1,C[5]);cx.fillStyle=g;cx.globalAlpha=.9;cx.fillRect(bx-br,G.wtop,br*2,br*2);cx.globalAlpha=1;rays(bx-br,G.wtop,br*2,br*1.5);
    plant(bx-br*.45,by+br*.86,br*.95,"#4DAE86",3,1);plant(bx+br*.5,by+br*.86,br*.5,"#7CC08A",2,1);
    cx.fillStyle="#F1E3C2";cx.beginPath();cx.ellipse(bx,by+br*1.0,br*.8,br*.22,0,0,TAU);cx.fill();
    fish.forEach(goldfish);bubbles();cx.restore();
    cx.strokeStyle="rgba(255,255,255,.85)";cx.lineWidth=1.5;cx.beginPath();for(let i=0;i<=20;i++){const xx=bx-br+br*2*i/20,yy=G.wtop+Math.sin(t*1.6+i*.9)*1.4;i?cx.lineTo(xx,yy):cx.moveTo(xx,yy)}cx.stroke();
    cx.strokeStyle="rgba(255,255,255,.3)";cx.lineWidth=br*.08;cx.lineCap="round";cx.beginPath();cx.arc(bx,by,br*.82,Math.PI*1.02,Math.PI*1.28);cx.stroke();cx.restore();
    shape();cx.strokeStyle="rgba(255,255,255,.85)";cx.lineWidth=2;cx.stroke();cx.strokeStyle="rgba(255,255,255,.95)";cx.lineWidth=4;cx.beginPath();cx.ellipse(bx,neck,br*.62,br*.085,0,0,TAU);cx.stroke()}
  function draw(){const key=phase(),C=SKY[key],night=key==="night";cx.setTransform(dpr,0,0,dpr,0,0);
    if(K==="bowl"){const wg=cx.createLinearGradient(0,0,0,G.ty);wg.addColorStop(0,C[0]);wg.addColorStop(1,C[1]);cx.fillStyle=wg;cx.fillRect(0,0,W,G.ty+2);drawCat(night);
      const tg=cx.createLinearGradient(0,G.ty,0,H);tg.addColorStop(0,C[2]);tg.addColorStop(1,C[3]);cx.fillStyle=tg;cx.fillRect(0,G.ty,W,H-G.ty);cx.fillStyle="rgba(255,255,255,.4)";cx.fillRect(0,G.ty,W,1.5);drawBowl(C);drawPaws()}
    else{const g=cx.createLinearGradient(0,0,0,H);g.addColorStop(0,C[4]);g.addColorStop(1,C[5]);cx.fillStyle=g;cx.fillRect(0,0,W,H);
      const gl=cx.createRadialGradient(G.cx,G.cy,G.r*.4,G.cx,G.cy,G.r*2.6);gl.addColorStop(0,"rgba(255,255,255,.22)");gl.addColorStop(1,"rgba(255,255,255,0)");cx.fillStyle=gl;cx.fillRect(0,0,W,H);
      drawCat(night);cx.fillStyle=C[5];cx.globalAlpha=.2;cx.fillRect(0,0,W,H);cx.globalAlpha=1;rays(0,0,W,H*1.1);
      plant(W*.06,H-G.sand*.5,H*.75,"rgba(70,170,130,.9)",4,1);plant(W*.95,H-G.sand*.5,H*.5,"rgba(110,190,140,.85)",3,1);plant(W*.9,-4,H*.42,"rgba(60,150,120,.7)",3,-1);
      const sg=cx.createLinearGradient(0,H-G.sand*1.3,0,H);sg.addColorStop(0,"#F3E6C6");sg.addColorStop(1,"#CDBE9C");cx.fillStyle=sg;cx.beginPath();cx.moveTo(0,H);cx.lineTo(0,H-G.sand);for(let i=0;i<=24;i++)cx.lineTo(W*i/24,H-G.sand*(.8+.35*Math.sin(i*.9)+.2*Math.sin(i*2.3)));cx.lineTo(W,H);cx.closePath();cx.fill();
      [[.1,"#F3A9C4",.5],[.16,"#FFFFFF",.36],[.83,"#B9A6F0",.46],[.9,"#FFFFFF",.3],[.36,"#C9D6F6",.32]].forEach(q=>{cx.fillStyle=q[1];cx.beginPath();cx.ellipse(W*q[0],H-G.sand*.45,G.sand*q[2]*1.4,G.sand*q[2],0,0,TAU);cx.fill()});
      fish.forEach(goldfish);bubbles();const v=cx.createLinearGradient(0,0,0,H);v.addColorStop(0,"rgba(8,14,60,.28)");v.addColorStop(.5,"rgba(8,14,60,0)");cx.fillStyle=v;cx.fillRect(0,0,W,H)}
    cx.globalCompositeOperation="overlay";cx.fillStyle=cx.createPattern(grain,"repeat");cx.fillRect(0,0,W,H);cx.globalCompositeOperation="source-over"}
  function frame(ts){if(!run)return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;step(dt);draw();raf=requestAnimationFrame(frame)}
  function at(e){const r=cv.getBoundingClientRect();ptr.x=e.clientX-r.left;ptr.y=e.clientY-r.top;ptr.on=1.8}
  function tap(){cat.alert=1.6;if(K==="water"&&Math.hypot(ptr.x-G.cx,ptr.y-G.cy)<G.r*1.5)cat.duck=.8;if(K==="bowl"&&!inW(ptr.x,ptr.y)&&cat.paw<=0){cat.paw=1;cat.pawX=G.bx+G.br*1.04;cat.pawY=G.by-G.br*.05;setTimeout(()=>fish.forEach(f=>{f.burst=1;aim(f)}),420)}else if(K!=="bowl"){fish.forEach(f=>{if(Math.hypot(f.x-ptr.x,f.y-ptr.y)<f.L*1.6){f.burst=1;aim(f)}});for(let i=0;i<6;i++)bub.push({x:ptr.x+R(-8,8),y:ptr.y+R(-6,6),r:R(1.5,3.5),v:R(30,60),p:R(0,TAU)})}}
  let asked=false;cv.addEventListener("pointermove",at);cv.addEventListener("pointerdown",e=>{at(e);tap();if(!asked){asked=true;try{const D=window.DeviceOrientationEvent;if(D&&typeof D.requestPermission==="function")D.requestPermission().catch(()=>{})}catch(x){}}});
  window.addEventListener("deviceorientation",e=>{if(e.gamma==null||e.beta==null)return;const nx=CL(e.gamma/28,-1,1),ny=CL((e.beta-45)/30,-1,1);if(Math.abs(nx-tilt.x)+Math.abs(ny-tilt.y)>.03)tilt.on=2.5;tilt.x=nx;tilt.y=ny;tilt.ok=true});
  const calm=!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches),start=()=>{if(run||document.hidden||calm||!cv.offsetParent)return;run=true;last=performance.now();raf=requestAnimationFrame(frame)},stop=()=>{run=false;cancelAnimationFrame(raf)};
  document.addEventListener("visibilitychange",()=>document.hidden?stop():start());
  if(window.ResizeObserver)new ResizeObserver(()=>{const r=cv.getBoundingClientRect();if(r.width&&(Math.abs(r.width-W)>1||Math.abs(r.height-H)>1)){size();draw()}}).observe(cv);
  size();for(let i=0;i<80;i++)step(.033);draw();if(!opt.manual)start();
  return{step:dt=>{step(dt);draw()},point:(x,y,tp)=>{ptr.x=x;ptr.y=y;ptr.on=1.8;if(tp)tap()},stop,start}}

/* living header, third scene: a little pixel cat lives in a room, like a pocket pet on an old screen.
   The cat is drawn as smooth shapes on a tiny canvas and then snapped to the pixel grid, so its outline stays natural.
   It wanders, naps in its basket, eats, stretches and bats a ball of yarn, and digs in the litter box. Tap the floor and it walks there; tap the cat for a heart. */
function pixelCat(cv,opt){
  opt=opt||{};const cx=cv.getContext("2d"),R=(a,b)=>a+Math.random()*(b-a),INK="#0B0A0C",BG="#B96F9B",TAU=6.2832;
  let W=0,H=0,dpr=1,cell=3,cols=0,rows=0,gy=0,lo=null,g=null,raf=0,run=false,last=0,acc=0,tick=0,heart=0;
  const it={},cat={x:30,dir:1,state:"sit",tx:30,then:"sit",tm:14,ph:0},parts=[],ball={x:0};
  const phase=()=>{const h=opt.hour!=null?opt.hour:new Date().getHours();return h<5?"night":h<9?"dawn":h<17?"day":h<20?"dusk":"night"};
  const ell=(x,y,rx,ry,r)=>{g.beginPath();g.ellipse(x,y,rx,ry,r||0,0,TAU);g.fill()};
  const limb=(x0,y0,x1,y1,w)=>{g.lineWidth=w;g.lineCap="round";g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke()};
  const curve=(x0,y0,qx,qy,x1,y1,w)=>{g.lineWidth=w;g.lineCap="round";g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo(qx,qy,x1,y1);g.stroke()};
  const tri=(a,b,c,d,e,f)=>{g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.lineTo(e,f);g.closePath();g.fill()};
  const head=(x,y)=>{ell(x,y,4.3,3.8);ell(x+3.3,y+1.1,2.3,1.9);tri(x-3.8,y-1.2,x-3.3,y-7.2,x-.1,y-3.2);tri(x+.3,y-3.4,x+2.8,y-7.2,x+3.8,y-1.4)};
  function size(){const r=cv.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=Math.max(200,r.width);H=Math.max(120,r.height);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
    cell=Math.max(2,Math.round(H/64));cols=Math.ceil(W/cell);rows=Math.ceil(H/cell);gy=rows-9;const wide=cols>170;
    it.bed=wide?Math.round(cols*.06):3;it.lit=cols-(wide?Math.round(cols*.06)+34:37);it.bowl=it.bed+43;it.yarn=it.lit-9;it.wx=wide?Math.round(cols*.62):cols-27;it.wy=Math.max(4,gy-48);ball.x=it.yarn+2;
    lo=document.createElement("canvas");lo.width=cols;lo.height=rows;g=lo.getContext("2d",{willReadFrequently:true});cat.x=Math.max(19,Math.min(cols-20,cat.x))}
  function go(act){const m={stretch:Math.round(R(20,cols-21)),sleep:it.bed+19,eat:it.bowl+24,dig:it.lit+17,play:it.yarn-20,sit:Math.round(R(20,cols-21))};cat.then=act;cat.tx=Math.max(19,Math.min(cols-20,m[act]));cat.state="walk";cat.dir=cat.tx>=cat.x?1:-1}
  function next(){const night=phase()==="night",all=["sleep","eat","play","dig","sit","sit","stretch"].filter(a=>a!==cat.state);go(night&&Math.random()<.6&&cat.state!=="sleep"?"sleep":all[Math.floor(R(0,all.length))])}
  function logic(){tick++;if(heart>0)heart--;
    if(cat.state==="walk"){cat.ph+=.95;if(Math.abs(cat.tx-cat.x)<1.6){cat.x=cat.tx;cat.state=cat.then;cat.dir=1;cat.tm={sleep:phase()==="night"?300:130,stretch:30,eat:54,dig:52,play:90,sit:Math.round(R(22,52))}[cat.then]}else cat.x+=cat.dir*1.5}
    else{cat.tm--;cat.ph+=.25;if(cat.state==="dig"&&(cat.tm>34||cat.tm<14)){cat.ph+=.9;if(tick%2===0)parts.push({x:cat.x-6,y:gy-2,vx:-R(.6,1.9),vy:-R(1,2.4)})}
      if(cat.state==="play")ball.x=it.yarn+2+Math.sin(tick*.3)*2.6;if(cat.tm<=0){ball.x=it.yarn+2;if(cat.state==="sleep"){cat.state="stretch";cat.tm=30;cat.x=Math.min(cols-20,cat.x+22)}else next()}}
    for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.x+=p.vx;p.y+=p.vy;p.vy+=.4;if(p.y>gy)parts.splice(i,1)}}
  function drawCat(){const st=cat.state,s=Math.sin(cat.ph),c=Math.cos(cat.ph),digging=st==="dig"&&(cat.tm>34||cat.tm<14);g.save();g.translate(Math.round(cat.x),gy+1.2);if(st==="walk"?cat.dir<0:st==="eat")g.scale(-1,1);
    if(st==="walk"||digging){const a=digging?1.6:3,sw=s*a,sw2=c*a,up=digging?1:0;
      limb(7.5,-6,7.5+sw,-.9,2.5);limb(5.2,-6,5.2-sw,-.9,2.5);limb(-7.6,-6,-7.6+sw2*(digging?.3:1),-.9,2.7);limb(-5.4,-6,-5.4-sw2*(digging?.3:1),-.9,2.7);
      ell(0,-8.6+up,11,4.8);ell(7,-9+up,5,5.3);ell(-7.6,-8.6,5,5.6);ell(10.6,-11.2+up*2,3.2,3.8,.6);head(13.6,-14.6+up*3+Math.abs(s)*.4);curve(-11.6,-10,-17,-11.5,-18.5,-20+c,2.2)}
    else if(st==="sit"||st==="dig"){ell(-3,-6.2,6.8,6.4);ell(2,-9.4,4.6,7.4,.12);limb(4.6,-7,5.6,-.9,2.5);limb(2,-7,2.6,-.9,2.5);head(4.2,-18.6);curve(-7,-1.8,-17,-.6,-15,-6.5+s*1.2,2.2)}
    else if(st==="sleep"){const br=Math.sin(tick*.22)*.45;ell(0,-5.6,12.6,5.4+br);head(9.6,-5.6);curve(-11.4,-3.4,-2,.8,9,-1.4,2.2)}
    else if(st==="eat"){const bob=Math.sin(tick*.9)>0?0:1;limb(7.5,-6,7.5,-.9,2.5);limb(5,-6,5,-.9,2.5);limb(-7.6,-6,-7.6,-.9,2.7);limb(-5.2,-6,-5.2,-.9,2.7);
      ell(0,-8.6,11,4.8);ell(7,-8.4,5,5.2);ell(-7.6,-8.6,5,5.6);ell(10.6,-7,3.4,3.8,.3);head(13,-5.4+bob);curve(-11.6,-10,-18,-10,-19.5,-17+s*1.4,2.2)}
    else if(st==="play"||st==="stretch"){const str=st==="stretch",wig=str?Math.sin(tick*.25)*.5:Math.sin(tick*.8)*.9,bat=!str&&ball.x<it.yarn+1.2;limb(-8+wig,-8,-8,-.9,2.7);limb(-5+wig,-8,-4.6,-.9,2.7);ell(-7+wig,-10.2,5,5.4);ell(0,-7.6,10.6,4.2,.3);ell(7,-5,4.8,3.6,.25);
      limb(6,-3.4,bat?18:str?17.5:15,bat?-3.4:-1.4,2.3);limb(5,-2.6,str?16:13,-1.3,2.3);head(10.4,-7.2);curve(-11+wig,-13,-15,-19,-18+wig*1.6,-24,2.2)}
    g.restore()}
  function scene(){g.clearRect(0,0,cols,rows);g.fillStyle=INK;g.strokeStyle=INK;const night=phase()==="night",b=it.bed,bw=it.bowl,l=it.lit,wx=it.wx,wy=it.wy;
    g.fillRect(0,gy+1.2,cols,1.6);for(let i=3;i<cols;i+=9)g.fillRect(i,gy+5,3,1.2);
    g.lineWidth=1.6;g.strokeRect(wx,wy,22,18);g.fillRect(wx+10.2,wy,1.6,18);g.fillRect(wx,wy+8.2,22,1.6);ell(wx+16.5,wy+4.4,2.6,2.6);if(night){g.globalCompositeOperation="destination-out";ell(wx+17.8,wy+3.6,2.2,2.2);g.globalCompositeOperation="source-over"}
    g.beginPath();g.moveTo(bw,gy-3.6);g.lineTo(bw+11,gy-3.6);g.lineTo(bw+9,gy+1.2);g.lineTo(bw+2,gy+1.2);g.closePath();g.fill();ell(bw+5.5,gy-4,3.6,1.5);
    g.fillRect(l,gy-5,1.6,6.2);g.fillRect(l+32.4,gy-5,1.6,6.2);g.fillRect(l-1.6,gy-6.2,4.8,1.5);g.fillRect(l+30.8,gy-6.2,4.8,1.5);for(let i=0;i<10;i++)g.fillRect(l+3+i*3,gy-1.2-(i%2)*1.2,1.3,1.3);
    ell(b+19,gy-.6,15,1.5);
    ell(ball.x,gy-2.6,3.7,3.7);g.globalCompositeOperation="destination-out";curve(ball.x-3,gy-3.6,ball.x,gy-5.4,ball.x+3,gy-2.4,.9);curve(ball.x-2.4,gy-.6,ball.x+.6,gy-2.4,ball.x+1.4,gy+.8,.9);g.globalCompositeOperation="source-over";if(cat.state==="play")curve(ball.x-3,gy-.4,ball.x-7,gy+1.2,it.yarn-9,gy+.4,.9);
    drawCat();
    g.lineWidth=1.8;g.lineCap="round";g.beginPath();g.moveTo(b,gy-6.6);g.quadraticCurveTo(b+.6,gy+1.2,b+7,gy+.6);g.lineTo(b+31,gy+.6);g.quadraticCurveTo(b+37.4,gy+1.2,b+38,gy-6.6);g.stroke();
    parts.forEach(p=>g.fillRect(Math.round(p.x),Math.round(p.y),1,1));
    if(cat.state==="sleep"){const k=Math.floor(tick/6)%3,zx=Math.round(cat.x)+15,zy=gy-14-k*4;g.fillRect(zx,zy,4,1);g.fillRect(zx+2,zy+1,1,1);g.fillRect(zx+1,zy+2,1,1);g.fillRect(zx,zy+3,4,1)}
    if(heart>0){const hx=Math.round(cat.x)+(cat.state==="sit"?1:10),hy=gy-31-(heart<10?0:1);g.fillRect(hx,hy,2,1);g.fillRect(hx+3,hy,2,1);g.fillRect(hx-1,hy+1,7,2);g.fillRect(hx,hy+3,5,1);g.fillRect(hx+1,hy+4,3,1);g.fillRect(hx+2,hy+5,1,1)}
    /* snap to the grid: every cell is either ink or empty */
    const im=g.getImageData(0,0,cols,rows),d=im.data;for(let i=3;i<d.length;i+=4)d[i]=d[i]>118?255:0;g.putImageData(im,0,0)}
  function draw(){scene();cx.setTransform(dpr,0,0,dpr,0,0);cx.fillStyle=BG;cx.fillRect(0,0,W,H);cx.imageSmoothingEnabled=false;cx.drawImage(lo,0,0,cols*cell,rows*cell);
    cx.fillStyle="rgba(185,111,155,.22)";for(let i=0;i<=cols;i++)cx.fillRect(i*cell,0,1,H);for(let j=0;j<=rows;j++)cx.fillRect(0,j*cell,W,1);
    cx.fillStyle="rgba(0,0,0,.2)";for(let i=0;i<=cols;i++)cx.fillRect(i*cell,0,1,H);for(let j=0;j<=rows;j++)cx.fillRect(0,j*cell,W,1)}
  function frame(ts){if(!run)return;acc+=Math.min(.1,(ts-last)/1000||.016);last=ts;let ch=false;while(acc>.11){acc-=.11;logic();ch=true}if(ch)draw();raf=requestAnimationFrame(frame)}
  function tap(x,y){const c=x/cell;if(Math.abs(c-cat.x)<18&&y/cell>gy-26){heart=20;if(cat.state==="sleep"){cat.state="sit";cat.tm=26}return}ball.x=it.yarn+2;const row=y/cell,near=(a,b)=>c>=a-2&&c<=b+2&&row>gy-13;
    if(near(it.bed,it.bed+38))return go("sleep");if(near(it.bowl,it.bowl+11))return go("eat");if(near(it.yarn-3,it.yarn+7))return go("play");if(near(it.lit,it.lit+34))return go("dig");
    if(c>it.wx-2&&c<it.wx+24&&row>it.wy-2&&row<it.wy+20)return go("stretch");
    cat.then="sit";cat.tx=Math.max(19,Math.min(cols-20,Math.round(c)));cat.state="walk";cat.dir=cat.tx>=cat.x?1:-1}
  cv.addEventListener("pointerdown",e=>{const r=cv.getBoundingClientRect();tap(e.clientX-r.left,e.clientY-r.top)});
  const calm=!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches),start=()=>{if(run||document.hidden||calm||!cv.offsetParent)return;run=true;last=performance.now();raf=requestAnimationFrame(frame)},stop=()=>{run=false;cancelAnimationFrame(raf)};
  document.addEventListener("visibilitychange",()=>document.hidden?stop():start());
  if(window.ResizeObserver)new ResizeObserver(()=>{const r=cv.getBoundingClientRect();if(r.width&&(Math.abs(r.width-W)>1||Math.abs(r.height-H)>1)){size();draw()}}).observe(cv);
  size();cat.x=it.bowl+30;next();draw();if(!opt.manual)start();
  return{step:dt=>{acc+=dt;while(acc>.11){acc-=.11;logic()}draw()},point:(x,y,tp)=>{if(tp)tap(x,y)},stop,start,_go:a=>{go(a);cat.x=cat.tx}}}

/* living header, fourth scene: a cat walks over a sheet of glass and we look up at its paws.
   Red and white like a two-colour print: bright pads where a paw presses, pale and soft where it lifts, the cat itself a red blur above.
   The cat strolls on its own, stops to knead, and comes to a finger or the pointer. Its spine bends: the hips trail the shoulders, the head turns first, the tail follows. */
function pawScene(cv,opt){
  opt=opt||{};const cx=cv.getContext("2d"),TAU=6.2832,R=(a,b)=>a+Math.random()*(b-a),L=(a,b,k)=>a+(b-a)*k,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  let W=0,H=0,dpr=1,s=30,raf=0,run=false,last=0,t=0,grain=null;
  const ptr={x:0,y:0,on:0},body={x:0,y:0,h:0,v:0,tx:0,ty:0,pause:0,knead:0,hx:0,hy:0,hh:0,ha:0},feet=[],tail=[];
  function buildGrain(){const c=document.createElement("canvas");c.width=c.height=180;const g=c.getContext("2d"),d=g.createImageData(180,180);for(let i=0;i<d.data.length;i+=4){const v=Math.random();if(v<.5){d.data[i]=255;d.data[i+1]=255;d.data[i+2]=255}else{d.data[i]=200;d.data[i+1]=0;d.data[i+2]=10}d.data[i+3]=Math.random()*46}g.putImageData(d,0,0);
    g.fillStyle="rgba(255,255,255,.16)";for(let i=0;i<7;i++)g.fillRect(Math.random()*180,0,1,180);return c}
  function aim(){for(let i=0;i<8;i++){body.tx=R(.2,.8)*W;body.ty=R(.32,.72)*H;if(Math.hypot(body.tx-body.x,body.ty-body.y)>s*3)break}}
  function size(){const r=cv.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=Math.max(200,r.width);H=Math.max(120,r.height);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);s=Math.min(H*.2,W*.105);
    if(!grain)grain=buildGrain();if(!feet.length){body.x=W*.4;body.y=H*.55;body.h=0;body.hx=body.x-s*3.3;body.hy=body.y;aim();
      [[.25,-1.0,1,0,.75],[.25,1.0,1,0,.25],[-.1,-1.04,.9,1,0],[-.1,1.04,.9,1,.5]].forEach((o,i)=>{const f={ox:o[0],oy:o[1],sz:o[2],hind:o[3],off:o[4],x:0,y:0,rot:0,up:0,sw:false,fx:0,fy:0,tx:0,ty:0,fr:0,i:i};const q=ideal(f,0);f.x=q[0];f.y=q[1];feet.push(f)});
      for(let i=0;i<5;i++)tail.push({x:body.hx-s*(.8+i*.75),y:body.hy})}}
  /* where a paw belongs: beside its shoulder or hip, pushed forward by `lead` along the way that part of the body is facing */
  function ideal(f,lead){const bx=f.hind?body.hx:body.x,by=f.hind?body.hy:body.y,a=f.hind?body.hh:body.h,c=Math.cos(a),n=Math.sin(a),ox=f.ox*s+lead;return[bx+ox*c-f.oy*s*n,by+ox*n+f.oy*s*c]}
  function step(dt){t+=dt;if(ptr.on>0){ptr.on-=dt;body.tx=ptr.x;body.ty=ptr.y;body.pause=0}
    const dx=body.tx-body.x,dy=body.ty-body.y,d=Math.hypot(dx,dy),want=Math.atan2(dy,dx),VMAX=s*1.75;
    if(body.pause>0){body.pause-=dt;body.v+=(0-body.v)*Math.min(1,dt*4);if(body.pause<=0)aim()}
    else if(d<s*1.1){if(ptr.on>0)body.v+=(0-body.v)*Math.min(1,dt*4);else body.pause=R(1.8,4.5)}
    else{ /* a cat turns by walking in an arc: the chest cannot swing round faster than the front paws carry it */
      const da=wrap(want-body.h);body.tn=(body.tn||0)+(Math.min(1,Math.abs(da)/1.3)-(body.tn||0))*Math.min(1,dt*4);
      /* a sharp turn is made tighter and slower, on shorter steps */
      const mt=body.v/(s*(3.6-1.9*body.tn))*dt;body.h+=Math.max(-mt,Math.min(mt,da));body.v+=(VMAX*(1-.45*body.tn)*Math.min(1,d/(s*3)+.3)-body.v)*Math.min(1,dt*1.6)}
    body.ha+=(wrap((body.v<s*.3?Math.sin(t*.8)*.45:Math.max(-.8,Math.min(.8,wrap(want-body.h))))-body.ha))*Math.min(1,dt*4);
    body.x+=Math.cos(body.h)*body.v*dt;body.y+=Math.sin(body.h)*body.v*dt;
    /* hips trail the shoulders at a fixed distance, so the spine bends through turns */
    {const D=s*3.3,ax=body.x-body.hx,ay=body.y-body.hy,q=Math.hypot(ax,ay)||1;body.hx=body.x-ax/q*D;body.hy=body.y-ay/q*D;body.hh=Math.atan2(ay,ax)}
    let px=body.hx,py=body.hy;tail.forEach((p,i)=>{const seg=s*.72,ax=px-p.x,ay=py-p.y,q=Math.hypot(ax,ay)||1;p.x=px-ax/q*seg;p.y=py-ay/q*seg;const sway=Math.sin(t*2-i*.7)*s*.01*(i+1);p.x+=-ay/q*sway;p.y+=ax/q*sway;px=p.x;py=p.y});
    /* the walk: one cycle per stride of ground covered. Each paw stays put on the glass, then swings forward in its turn
       (hind left, front left, hind right, front right), landing where its shoulder or hip will be half a stance later */
    const STR=s*3.5*(1-.3*(body.tn||0))*(.5+.5*Math.min(1,body.v/VMAX)),SW=.36,m=body.m=(body.m==null?1:body.m)+((body.pause>0||d<s*1.1?Math.min(1,body.v/(VMAX*.6)):1)-(body.m==null?1:body.m))*Math.min(1,dt*3),anyUp=feet.some(f=>f.sw);
    body.ph=((body.ph||0)+Math.max(body.v*dt/STR,anyUp&&body.v<VMAX*.25?dt/1.7:0))%1;
    feet.forEach(f=>{f.us=(f.us||0)+((f.up||0)-(f.us||0))*Math.min(1,dt*4)});
    feet.forEach(f=>{const fp=(body.ph+f.off)%1;
      if(fp>=1-SW&&(f.sw||(body.v>s*.25&&fp<1-SW*.45&&!(f.ex>0)&&feet.filter(g=>g.sw||g.ex>0).length<2))){if(!f.sw){f.sw=true;f.k0=fp;f.fx=f.x;f.fy=f.y;f.fr=f.rot}
        const k=Math.min(1,(fp-f.k0)/(1-f.k0)),e=k*k*(3-2*k),q=ideal(f,m*STR*((1-k)*SW+(1-SW)*.5)),a=(f.hind?body.hh:body.h)+(f.oy<0?-1:1)*(f.hind?.06:.12);
        f.tx=q[0];f.ty=q[1];f.x=L(f.fx,q[0],e);f.y=L(f.fy,q[1],e);f.rot=f.fr+wrap(a-f.fr)*e;f.up=Math.pow(Math.sin(k*Math.PI),1.15)}
      else if(f.sw){f.sw=false;f.x=f.tx;f.y=f.ty;f.up=0}
      else if(f.ex>0||(fp<1-SW-.06&&Math.hypot(ideal(f,0)[0]-f.x,ideal(f,0)[1]-f.y)>s*1.9&&feet.filter(g=>g.sw||g.ex>0||(body.ph+g.off)%1>1-SW-.1).length<2&&!feet[f.i^1].sw&&!(feet[f.i^1].ex>0))){if(!(f.ex>0)){f.ex=.0001;f.fx=f.x;f.fy=f.y;f.fr=f.rot}f.ex+=dt/.42;const k=Math.min(1,f.ex),e=k*k*(3-2*k),q=ideal(f,m*STR*(1-SW)*.4),a=(f.hind?body.hh:body.h)+(f.oy<0?-1:1)*(f.hind?.06:.12);f.x=L(f.fx,q[0],e);f.y=L(f.fy,q[1],e);f.rot=f.fr+wrap(a-f.fr)*e;f.up=Math.pow(Math.sin(k*Math.PI),1.15);if(k>=1){f.ex=0;f.up=0}}})}
  /* a shape drawn several times, each a little larger and fainter, reads as out of focus */
  function soft(fn,n,grow,al){for(let i=0;i<n;i++){cx.save();const k=1+i*grow;cx.scale(k,k);cx.globalAlpha=al;fn();cx.restore()}}
  function padShape(){cx.beginPath();cx.moveTo(-.3,.3);cx.bezierCurveTo(-.42,.1,-.3,-.1,-.13,-.06);cx.bezierCurveTo(-.06,-.14,.06,-.14,.13,-.06);cx.bezierCurveTo(.3,-.1,.42,.1,.3,.3);cx.bezierCurveTo(.2,.46,.08,.4,0,.43);cx.bezierCurveTo(-.08,.4,-.2,.46,-.3,.3);cx.closePath()}
  function toe(x,y,r){cx.save();cx.translate(x,y);cx.rotate(r);cx.beginPath();cx.moveTo(0,-.16);cx.bezierCurveTo(.1,-.15,.13,-.02,.11,.07);cx.bezierCurveTo(.09,.15,-.09,.15,-.11,.07);cx.bezierCurveTo(-.13,-.02,-.1,-.15,0,-.16);cx.closePath();cx.restore()}
  const TOES=[[-.37,-.13,-.5],[-.14,-.36,-.14],[.14,-.36,.14],[.37,-.13,.5]];
  function pads(k){ /* k: 1 pressed flat on the glass, 0 lifted */
    const fill=(c0,c1,c2,al)=>{cx.globalAlpha=al;let g=cx.createRadialGradient(0,.12,.02,0,.14,.42);g.addColorStop(0,c0);g.addColorStop(.7,c1);g.addColorStop(1,c2);cx.fillStyle=g;padShape();cx.fill();
      TOES.forEach(q=>{g=cx.createRadialGradient(q[0],q[1],.01,q[0],q[1],.16);g.addColorStop(0,c0);g.addColorStop(.7,c1);g.addColorStop(1,c2);cx.fillStyle=g;toe(q[0],q[1],q[2]);cx.fill()})};
    const a0=cx.globalAlpha;fill("#F6B6BA","#EE9AA1","#D97A84",a0);fill("#FF5A4E","#EE1B22","#B8000F",a0*k);
    /* where a pad is squeezed against the glass its middle goes pale, and it catches a little light */
    cx.globalAlpha=a0*k*.5;cx.fillStyle="#FFD2CE";cx.beginPath();cx.ellipse(0,.16,.16,.1,0,0,TAU);cx.fill();TOES.forEach(q=>{cx.beginPath();cx.ellipse(q[0],q[1]+.01,.05,.07,q[2],0,TAU);cx.fill()});
    cx.globalAlpha=a0*.55;cx.fillStyle="#FFFFFF";cx.beginPath();cx.ellipse(-.12,.06,.05,.025,-.5,0,TAU);cx.fill();TOES.forEach(q=>{cx.beginPath();cx.ellipse(q[0]-.03,q[1]-.07,.022,.014,q[2],0,TAU);cx.fill()});cx.globalAlpha=a0}
  function paw(f){const up=Math.min(1,(f.us||0)*1.2),k=1-up,z=s*f.sz*(1-up*.4);cx.save();cx.translate(f.x,f.y);cx.rotate(f.rot+Math.PI/2);cx.scale(z,z);const A=.36+.64*k;
    cx.globalAlpha=A;const sh=cx.createRadialGradient(0,0,.35,0,0,1.1);sh.addColorStop(0,"rgba(200,0,16,"+(.45*k)+")");sh.addColorStop(1,"rgba(200,0,16,0)");cx.fillStyle=sh;cx.fillRect(-1.2,-1.2,2.4,2.4);
    const foot=()=>{cx.beginPath();cx.moveTo(0,-.62);cx.bezierCurveTo(.2,-.66,.42,-.56,.52,-.34);cx.bezierCurveTo(.62,-.14,.6,.2,.5,.42);cx.bezierCurveTo(.44,.6,.4,.9,.4,1.1);cx.lineTo(-.4,1.1);cx.bezierCurveTo(-.4,.9,-.44,.6,-.5,.42);cx.bezierCurveTo(-.6,.2,-.62,-.14,-.52,-.34);cx.bezierCurveTo(-.42,-.56,-.2,-.66,0,-.62);cx.closePath()};
    const fg=cx.createLinearGradient(0,-.6,0,1.1);fg.addColorStop(0,"#FFFFFF");fg.addColorStop(.6,"#FFF6F6");fg.addColorStop(1,"rgba(255,240,240,.0)");cx.fillStyle=fg;soft(()=>{foot();cx.fill()},3+Math.round(up*6),.045+up*.09,A*(.5-up*.2));
    /* fur: many fine hairs, long between the toes and along the edge */
    cx.lineCap="round";let q=f.i*977+13;const rn=()=>{q=(q*16807)%2147483647;return q/2147483647};cx.globalAlpha=A*.55;
    for(let i=0;i<130;i++){const a=rn()*TAU,r0=.44+rn()*.12,l=.05+rn()*.11,x0=Math.cos(a)*r0*1.02,y0=Math.sin(a)*r0*1.12-.04;if(y0>.5)continue;cx.strokeStyle=rn()<.2?"rgba(255,205,208,.9)":"rgba(255,255,255,.95)";cx.lineWidth=.012+rn()*.012;cx.beginPath();cx.moveTo(x0,y0);cx.quadraticCurveTo(x0+Math.cos(a)*l*.6,y0+Math.sin(a)*l*.6+.02,x0+Math.cos(a+.25)*l,y0+Math.sin(a+.25)*l+.03);cx.stroke()}
    cx.globalAlpha=A;pads(Math.pow(k,1.6));
    cx.globalAlpha=A*.9;cx.strokeStyle="#FFFFFF";[[-.25,-.08,-.3],[0,-.2,0],[.25,-.08,.3]].forEach(t2=>{for(let i=0;i<7;i++){cx.lineWidth=.012;const ox=(i-3)*.014;cx.beginPath();cx.moveTo(t2[0]+ox,t2[1]+.07);cx.quadraticCurveTo(t2[0]+ox*1.4,t2[1],t2[0]+ox*2.2+t2[2]*.04,t2[1]-.07-rn()*.05);cx.stroke()}});
    if(f.i<2){cx.globalAlpha=A*.8;const cg=cx.createRadialGradient(.02,.78,.01,.02,.78,.1);cg.addColorStop(0,"#F6B6BA");cg.addColorStop(1,"#D97A84");cx.fillStyle=cg;cx.beginPath();cx.ellipse(.02,.78,.085,.065,0,0,TAU);cx.fill()}
    cx.restore()}
  function blob(x,y,r,n,grow,al){for(let i=0;i<n;i++){cx.globalAlpha=al;cx.beginPath();cx.arc(x,y,r*(1+i*grow),0,TAU);cx.fill()}}
  function draw(){cx.setTransform(dpr,0,0,dpr,0,0);cx.globalAlpha=1;cx.fillStyle="#F6F2F3";cx.fillRect(0,0,W,H);
    const wash=cx.createLinearGradient(0,0,W,H);wash.addColorStop(0,"rgba(255,70,80,.1)");wash.addColorStop(1,"rgba(255,70,80,.02)");cx.fillStyle=wash;cx.fillRect(0,0,W,H);
    /* the cat above the glass, out of focus: tail, hips, a bending belly, chest, neck, head with ears */
    const RED="rgb(214,8,22)",ch=Math.cos(body.hh),nh=Math.sin(body.hh),c0=Math.cos(body.h),n0=Math.sin(body.h),mx=body.hx+ch*s*1.65,my=body.hy+nh*s*1.65,sp=u=>{const a=1-u;return[a*a*body.hx+2*a*u*mx+u*u*body.x,a*a*body.hy+2*a*u*my+u*u*body.y]};
    cx.strokeStyle=RED;cx.fillStyle=RED;cx.lineCap="round";cx.lineJoin="round";
    [[.62,.1],[.5,.14],[.38,.2]].forEach(w=>{cx.globalAlpha=w[1];cx.lineWidth=s*w[0];cx.beginPath();cx.moveTo(body.hx,body.hy);tail.forEach((p,i)=>{const q=tail[i+1];if(q)cx.quadraticCurveTo(p.x,p.y,(p.x+q.x)/2,(p.y+q.y)/2);else cx.lineTo(p.x,p.y)});cx.stroke()});
    for(let i=0;i<=8;i++){const u=i/8,q=sp(u),r=s*(1.06-.16*Math.sin(u*Math.PI)+(u>.8?.04:0));blob(q[0],q[1],r,5,.07,.1)}
    const ah=body.h+body.ha,nx=body.x+c0*s*.95,ny=body.y+n0*s*.95,hx0=nx+Math.cos(ah)*s*.95,hy0=ny+Math.sin(ah)*s*.95;blob(nx,ny,s*.8,4,.07,.11);blob(hx0,hy0,s*.86,5,.06,.12);blob(hx0+Math.cos(ah)*s*.72,hy0+Math.sin(ah)*s*.72,s*.4,4,.08,.12);
    [-1,1].forEach(e=>{const ex=hx0+Math.cos(ah+e*1.15)*s*.78,ey=hy0+Math.sin(ah+e*1.15)*s*.78;for(let i=0;i<4;i++){const k=1+i*.1;cx.globalAlpha=.13;cx.beginPath();cx.moveTo(ex+Math.cos(ah+e*2.3)*s*.36*k,ey+Math.sin(ah+e*2.3)*s*.36*k);cx.lineTo(ex+Math.cos(ah+e*1.05)*s*.62*k,ey+Math.sin(ah+e*1.05)*s*.62*k);cx.lineTo(ex+Math.cos(ah-e*.3)*s*.4*k,ey+Math.sin(ah-e*.3)*s*.4*k);cx.closePath();cx.fill()}});
    cx.fillStyle="rgb(150,0,12)";for(let i=2;i<=6;i++){const q=sp(i/8);blob(q[0],q[1],s*.5,4,.12,.07)}
    /* legs: white fur from each paw up to its shoulder or hip, fading as it leaves the glass */
    feet.forEach(f=>{const bx=f.hind?body.hx:body.x,by=f.hind?body.hy:body.y,a=f.hind?body.hh:body.h,jx=bx+(-f.oy*.62*Math.sin(a))*s,jy=by+(f.oy*.62*Math.cos(a))*s,lg=cx.createLinearGradient(f.x,f.y,jx,jy);lg.addColorStop(0,"rgba(255,255,255,.96)");lg.addColorStop(.55,"rgba(255,244,244,.8)");lg.addColorStop(1,"rgba(255,225,226,.25)");cx.strokeStyle=lg;cx.lineCap="round";
      [[1.04,.3],[.9,.5],[.76,1]].forEach(w=>{cx.globalAlpha=w[1];cx.lineWidth=s*f.sz*w[0];cx.beginPath();cx.moveTo(L(f.x,jx,.12),L(f.y,jy,.12));cx.lineTo(jx,jy);cx.stroke()})});cx.globalAlpha=1;
    [2,3,0,1].forEach(i=>paw(feet[i]));
    cx.globalAlpha=1;cx.fillStyle=cx.createPattern(grain,"repeat");cx.fillRect(0,0,W,H)}
  function frame(ts){if(!run)return;const dt=Math.min(.05,(ts-last)/1000||.016);last=ts;step(dt);draw();raf=requestAnimationFrame(frame)}
  function at(e){const r=cv.getBoundingClientRect();ptr.x=e.clientX-r.left;ptr.y=e.clientY-r.top;ptr.on=2.2}
  cv.addEventListener("pointermove",at);cv.addEventListener("pointerdown",at);
  const calm=!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches),start=()=>{if(run||document.hidden||calm||!cv.offsetParent)return;run=true;last=performance.now();raf=requestAnimationFrame(frame)},stop=()=>{run=false;cancelAnimationFrame(raf)};
  document.addEventListener("visibilitychange",()=>document.hidden?stop():start());
  if(window.ResizeObserver)new ResizeObserver(()=>{const r=cv.getBoundingClientRect();if(r.width&&(Math.abs(r.width-W)>1||Math.abs(r.height-H)>1)){size();draw()}}).observe(cv);
  size();for(let i=0;i<120;i++)step(.033);draw();if(!opt.manual)start();
  return{step:dt=>{step(dt);draw()},point:(x,y)=>{ptr.x=x;ptr.y=y;ptr.on=2.2},stop,start}}

const SCENES={pond:1,cat:1,pixel:1,paws:1};
function pondOn(){let c=$("#pondCv");if(!c)return;const s0=get("core").scene,sc=SCENES[s0]?s0:"pond";c.parentNode.dataset.scene=sc;
  if(st.pond&&st.pondKind!==sc){st.pond.stop();const n=c.cloneNode(false);c.replaceWith(n);c=n;st.pond=null}
  if(!st.home){if(st.pond)st.pond.stop();return}if(!c.offsetParent)return;if(!st.pond){try{st.pond=(sc==="cat"?catScene:sc==="pixel"?pixelCat:sc==="paws"?pawScene:pond)(c,window.__pondOpt||{});st.pondKind=sc}catch(e){}}else st.pond.start()}
/* sub-tabs of Body and Work & Study; the choice is remembered on this device */
const SUB={body:"cycle",ws:"hw"};try{const o=JSON.parse(localStorage.getItem(LS+"uiSub")||"{}");if(o&&typeof o==="object"){if(typeof o.body==="string")SUB.body=o.body;if(typeof o.ws==="string")SUB.ws=o.ws}}catch(e){}
function subSeg(){
  const draw=(el,g,opts)=>{if(!el)return;el.hidden=opts.length<2;if(opts.length&&!opts.some(o=>o[0]===SUB[g]))SUB[g]=opts[0][0];el.innerHTML=opts.map(o=>'<a href="#'+(g==="ws"?"study":"body")+'" role="tab" data-act="sub" data-g="'+g+'" data-v="'+o[0]+'" class="'+(SUB[g]===o[0]?"on":"")+'" aria-selected="'+(SUB[g]===o[0])+'">'+o[1]+'</a>').join("")};
  draw($("#bodySeg"),"body",[["cycle","Cycle"],["food",get("core").foodOn?"Food":"Water"],["sleep","Sleep &amp; energy"]]);$("#v-body").dataset.sub=SUB.body;
  const m=wsMode(),o=m==="both"?[["hw","Homework"],["gr","Grades"],["work","Work"]]:m==="study"?[["hw","Homework"],["gr","Grades"]]:[];draw($("#wsSeg"),"ws",o);$("#v-study").dataset.sub=o.length?SUB.ws:"all"}
function subGo(g,v){SUB[g]=v;try{localStorage.setItem(LS+"uiSub",JSON.stringify(SUB))}catch(e){}subSeg();setTimeout(growTx,0)}
/* text boxes that grow with what is in them (food names) */
function growTx(){document.querySelectorAll("textarea.tx").forEach(t=>{if(!t.offsetParent)return;t.style.height="auto";if(t.scrollHeight>0)t.style.height=t.scrollHeight+"px"})}
document.addEventListener("input",e=>{if(e.target&&e.target.matches&&e.target.matches("textarea.tx")){if(/[\r\n]/.test(e.target.value))e.target.value=e.target.value.replace(/[\r\n]+/g," ");growTx()}},true);
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target&&e.target.matches&&e.target.matches("textarea.tx")){e.preventDefault();e.target.blur()}});
window.addEventListener("resize",()=>growTx());
function route(){
  const h=(location.hash||"").slice(1),v=VIEWS.indexOf(h)>=0?h:"home";
  /* Home and Plan > Day share one section: Home is always today and hides the hour list, Day leads with it */
  VIEWS.forEach(n=>{if(n!=="home")$("#v-"+n).classList.toggle("on",n===v||(n==="today"&&v==="home"))});
  const was=st.home;st.home=v==="home";const sec=$("#v-today");sec.classList.toggle("ishome",st.home);sec.classList.toggle("isday",!st.home);
  if(st.home&&st.date!==clamp(TODAY)){st.date=clamp(TODAY);st.week=weekStart(st.date);st.month=st.date.slice(0,7);if(mem.core)render()}
  else if(mem.core&&(v==="home"||v==="today")&&(was!==st.home||st.drawnHome!==st.home))rToday();
  const g=PLANV.indexOf(v)>=0?"plan":v==="exam"?"home":v==="hw"?"study":v;
  if(v==="exam"&&mem.core)rExam();if(v==="hw"&&mem.core)rHw();
  document.querySelectorAll("nav a").forEach(a=>{a.classList.toggle("on",a.dataset.g===g);if(a.dataset.g==="plan"&&g==="plan")a.setAttribute("href","#"+v)});
  if(typeof wsNav==="function"&&mem.core)wsNav();
  const sg=$("#planseg");sg.hidden=g!=="plan";sg.querySelectorAll("a").forEach(a=>a.classList.toggle("on",a.getAttribute("href")==="#"+v));
   if(v==="body"&&st.date!==clamp(TODAY)){st.date=clamp(TODAY);if(mem.core)rFood()}
  if(mem.core)subSeg();setTimeout(pondOn,0);setTimeout(growTx,0);
}
function go(v){if(location.hash==="#"+v)route();else location.hash=v}
function requestRender(){
  const a=document.activeElement;
  if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.type!=="checkbox"&&a.type!=="range"){pendingRender=true;return}
  render();
}
document.addEventListener("focusout",()=>{if(pendingRender)setTimeout(()=>{if(pendingRender){pendingRender=false;requestRender()}},50)});

/* ---------- render: today ---------- */
/* Top 3 is gone: anything written there moves into the to-do list as high priority, once per day */
function migTop(ds){const r=dayR(ds);if(!(r.top||[]).some(t=>t&&String(t.t||"").trim()))return;const w=dayW(ds),add=(w.top||[]).filter(t=>t&&String(t.t||"").trim()).map(t=>({id:uid6(),t:String(t.t),d:!!t.d,p:1}));
  w.todo=add.concat(Array.isArray(w.todo)?w.todo:[]);w.top=[];saveDay(ds)}
function rToday(){
  migTop(st.date);applyRepeats(st.date);
  const ds=st.date,d=parse(ds),day=dayR(ds),p=phaseOf(ds);
  const home=!!st.home;st.drawnHome=home;const more=ds===TODAY?false:(st.dayMore===undefined?true:!!st.dayMore);$("#v-today").classList.toggle("more",more);
  /* today's tasks, energy and food live on Home; in Plan the day shows only its hours. Other days still open theirs here, there is no other way to them */
  const mb=$("#dayMoreBtn");if(mb){mb.parentElement.hidden=ds===TODAY;mb.setAttribute("aria-expanded",more?"true":"false");mb.textContent=more?"Show only the hours":"Tasks and energy for this day"}
  $("#planEy").textContent=home?"Today\u2019s tasks":more?(ds===TODAY?"Today\u2019s plan":"Plan for the day"):"Day by the hour";
  if(home){const hr=new Date().getHours();$("#dayhead").innerHTML="";$("#pondText").innerHTML='<span>'+esc(DOW[d.getDay()]+", "+MONTHS[d.getMonth()]+" "+d.getDate())+'</span><h1>'+(hr<5?"Good night":hr<12?"Good morning":hr<18?"Good afternoon":"Good evening")+'</h1>'+(p?'<a href="#body" data-act="tileGo" data-g="body" data-v="cycle">'+PH[p.key].name+' · day '+p.day+'</a>':'');setTimeout(pondOn,0)}
  else $("#dayhead").innerHTML='<h1><span>'+(ds===TODAY?"Today":DOW[d.getDay()])+'</span>'+esc((ds===TODAY?DOW[d.getDay()]+", ":"")+MONTHS[d.getMonth()]+" "+d.getDate()+(d.getFullYear()!==new Date().getFullYear()?", "+d.getFullYear():""))+'</h1>'+
    (p?'<a href="#body" class="chip phchip" style="--pc:'+PH[p.key].color+';background:'+PH[p.key].color+';border-color:'+PH[p.key].color+';text-decoration:none;color:'+PH[p.key].fg+'">'+PH[p.key].name+' · day '+p.day+'</a>':'')+
    '<button class="btn round" data-act="dprev" aria-label="Previous day">‹</button>'+(ds!==clamp(TODAY)?'<button class="btn" data-act="dtoday">Today</button>':'')+'<button class="btn round" data-act="dnext" aria-label="Next day">›</button>';
  let h="";const sc=day.sched||{},gc=day.gc||{},tms=day.times||{},ends=day.ends||{},evs=eventsOn(ds);
  const evRow=e=>{const pr=String(e.time).split(" – "),nm=e.link?'<a href="'+esc(e.link)+'" target="_blank" rel="noopener noreferrer">'+esc(e.title)+'</a>':esc(e.title);
    return '<div class="hr evr"><span class="evt">'+esc(pr[0])+'</span><span class="evx">'+nm+(pr[1]?' <small>until '+esc(pr[1])+'</small>':'')+'</span></div>'};
  const mineIds={};Object.keys(gc).forEach(k=>{mineIds[String(gc[k])]=1});
  for(let i=6;i<=23;i++){const tx=String(sc[i]||"").trim().toLowerCase();if(tx)mineIds[tx+"|"+(/^\d\d:\d\d$/.test(tms[i]||"")?tms[i]:pad(i)+":00")]=1}
  const evH={};evs.forEach(e=>{if(mineIds[e.id])return;if(e.ts){const sd=new Date(e.ts);if(mineIds[String(e.title).trim().toLowerCase()+"|"+pad(sd.getHours())+":"+pad(sd.getMinutes())])return}if(!e.ts){h+=evRow(e);return}const hr=Math.max(6,Math.min(23,new Date(e.ts).getHours()));(evH[hr]=evH[hr]||[]).push(e)});
  for(let i=6;i<=23;i++){const lab=(i%12||12)+(i<12?" am":" pm");if(evH[i])h+=evH[i].map(evRow).join("");h+='<div class="hr"><input type="time" class="tm" id="t'+i+'" data-in="stime" data-h="'+i+'" value="'+esc(/^\d\d:\d\d$/.test(tms[i]||"")?tms[i]:pad(i)+":00")+'" aria-label="Start time for the '+lab+' row"><input id="h'+i+'" data-in="sched" data-h="'+i+'" value="'+esc(sc[i]||"")+'" placeholder="…" class="line" aria-label="Plan for this time">'+(GC.mcp?'<button class="cb" data-act="gcAdd" data-h="'+i+'"'+(gc[i]?' disabled aria-label="'+lab+' is in Google Calendar">✓':' aria-label="Add '+lab+' to Google Calendar">+ cal')+'</button>':'')+'</div>';if(sc[i]||okT(ends[i]))h+='<div class="hr hrend"><span></span><label class="small" for="e'+i+'">until <input type="time" class="tm" id="e'+i+'" data-in="etime" data-h="'+i+'" value="'+(okT(ends[i])?ends[i]:"")+'" aria-label="End time, optional"></label></div>'}
  $("#sched").innerHTML=h;
  h="";
  if(ds===TODAY){const co=carried();if(co.length)h+='<p class="sub">Carried over</p>'+co.slice(0,8).map(x=>'<div class="cyrow"><span>'+esc(x.t)+' <small>'+esc(DOW[parse(x.d).getDay()].slice(0,3)+" "+parse(x.d).getDate())+'</small></span><button class="cb" data-act="carryMove" data-d="'+x.d+'" data-k="'+x.k+'" data-id="'+esc(String(x.id))+'">to today</button><button class="x" data-act="carryDrop" data-d="'+x.d+'" data-k="'+x.k+'" data-id="'+esc(String(x.id))+'" aria-label="Drop this task">×</button></div>').join("")+(co.length>1?'<div class="addrow" style="margin-top:4px"><button class="btn" data-act="carryAll">Move all '+co.length+' to today</button></div>':'')}
  if(h)h+='<p class="sub">To-do</p>';
  (day.todo||[]).map((t,i)=>({t:t,i:i})).sort((a,b)=>((PRI[a.t.p]?a.t.p:4)-(PRI[b.t.p]?b.t.p:4))||(a.i-b.i)).forEach(o=>{const t=o.t,pp=PRI[t.p]?t.p:0;h+='<div class="row"><input type="checkbox" class="check" id="dc'+t.id+'" data-act="todo" data-id="'+t.id+'" aria-label="Done"'+(t.d?" checked":"")+'><input class="line'+(t.d?" done":"")+'" id="dt'+t.id+'" data-in="todo" data-id="'+t.id+'" value="'+esc(t.t)+'"><button class="pri'+(pp?" p"+pp:"")+'" data-act="todoPri" data-id="'+t.id+'" aria-label="Priority: '+(pp?PRI[pp][1]:"none")+'. Tap to change" title="Priority: '+(pp?PRI[pp][1]:"none")+'">'+(pp?PRI[pp][0]:"·")+'</button><button class="x" data-act="todoDel" data-id="'+t.id+'" aria-label="Delete task">×</button></div>'});
  h+='<form class="addrow" data-form="todo"><input class="field" id="todoNew" name="t" placeholder="+ add a task" autocomplete="off"><button class="btn">Add</button></form>';
  if(Array.isArray(get("core").meds)&&get("core").meds.length)h+='<p class="sub">Medication</p>'+medRows(ds,false);
  const due=(wsHas("study")?get("hw").items.filter(x=>x.due===ds&&!closed(x)&&!x.done).map(x=>({t:x.title,c:x.course,time:x.time})):[]).concat(wsHas("work")?wItems("dl").filter(x=>x.due===ds&&!x.done).map(x=>({t:x.title,c:x.proj,time:x.time})):[]);
  if(due.length)h+='<p class="sub">Due this day</p>'+due.map(x=>'<div class="row" style="padding:5px 0"><span class="chip due late">Due</span><a href="#study" style="color:inherit">'+esc(x.t)+(x.c?" · "+esc(x.c):"")+(okT(x.time)?' <b>'+fmtT(x.time)+'</b>':"")+'</a></div>').join("");
  $("#lists").innerHTML=h;
  rScore(ds);rComing(ds);if(home)rHome();
  const e=day.energy==null?null:Math.max(0,Math.min(100,Math.round(+day.energy)||0));
  $("#energy").innerHTML='<div class="batt"><div class="shell"><div class="fill'+(e==null||e<25?" low":"")+'" id="efill" style="width:'+(e==null?0:e)+'%"><span>'+(e==null?"":e+"%")+'</span></div><input type="range" id="erange" class="bare" aria-label="Energy, percent" data-in="energy" min="0" max="100" step="10" value="'+(e==null?50:e)+'"></div><div class="tip"></div></div>'+
    '<label class="small" for="erange" style="display:block;margin-top:12px"><b id="eword">'+eword(e)+'</b></label>'+
    '<p class="small muted" style="margin:8px 0 0">Drag across the battery to log how charged you feel. It’s saved for this day.</p>';
  const core=get("core");
  const ft=$("#focusText");if(document.activeElement!==ft)ft.value=core.focusText||"";
  const pls=core.playlists||[];
  const okThumb=u=>/^https:\/\/(i\.ytimg\.com|[\w-]+\.scdn\.co|[\w.-]+\.spotifycdn\.com)\//.test(u);
  const src=u=>/youtu\.?be/.test(u)?"YouTube":/spotify\.com/.test(u)?"Spotify":"Link";
  $("#playlists").innerHTML=(pls.length?pls.map(p=>'<div class="plrow"><a href="'+(/^https:\/\/\S+$/.test(p.url)?esc(p.url):"#")+'" target="_blank" rel="noopener noreferrer">'+(p.thumb&&okThumb(p.thumb)?'<img class="plthumb" src="'+esc(p.thumb)+'" alt="" loading="lazy">':'<span class="plplay"></span>')+'<span class="t"><b>'+esc(p.name||src(p.url)+" link")+'</b><small>'+src(p.url)+'</small></span></a><button class="x" data-act="plDel" data-id="'+p.id+'" aria-label="Remove">×</button></div>').join(""):'<div class="empty">Nothing saved yet. Paste a YouTube or Spotify link below to keep it one tap away.</div>')+
    '<form class="addrow" data-form="playlist"><input class="field" id="plUrl" name="url" placeholder="Paste a YouTube or Spotify link" inputmode="url" autocomplete="off" autocapitalize="off" style="flex:1 1 100%"><input class="field" id="plName" name="name" placeholder="Name (optional)" autocomplete="off"><button class="btn">Save</button></form><p class="small" id="plErr" style="margin:6px 0 0" hidden>Paste a full link that starts with https://</p>';
  rPresets();
}
const PRI={1:["!!!","high"],2:["!!","medium"],3:["!","low"]};
/* a task already sitting in today's list (moved on another device, say) is not offered again */
const tnorm=t=>String(t||"").trim().toLowerCase();
function carried(){const out=[],have={};(dayR(TODAY).todo||[]).forEach(t=>{if(t&&tnorm(t.t))have[tnorm(t.t)]=1});for(let i=1;i<=14;i++){const d=addDays(TODAY,-i);if(d<MIN)break;const day=dayR(d);
    (day.top||[]).forEach((t,k)=>{if(t&&String(t.t||"").trim()&&!t.d&&!have[tnorm(t.t)])out.push({d:d,k:"top",id:k,t:t.t})});
    (day.todo||[]).forEach(t=>{if(t&&String(t.t||"").trim()&&!t.d&&!have[tnorm(t.t)])out.push({d:d,k:"todo",id:t.id,t:t.t,p:t.p})})}
  return out}
function carryTake(d,k,id,move){const src=dayW(d);let it=null;
  if(k==="top"){const t=(src.top||[])[+id];if(t&&t.t){it={t:t.t};t.t="";t.d=false}}
  else{const a=src.todo||[],x=a.filter(t=>String(t.id)===String(id))[0];if(x){it={t:x.t,p:x.p};src.todo=a.filter(t=>t!==x)}}
  if(!it)return;saveDay(d);
  if(move){const td=dayW(TODAY);td.todo=td.todo||[];if(td.todo.some(t=>t&&tnorm(t.t)===tnorm(it.t)))return;const n={id:uid6(),t:it.t,d:false};if(PRI[it.p])n.p=it.p;td.todo.push(n);saveDay(TODAY)}}
function dayAreas(ds){const day=dayR(ds),core=get("core"),out=[];
  const ts=(day.top||[]).filter(t=>t&&String(t.t||"").trim()).concat((day.todo||[]).filter(t=>t&&String(t.t||"").trim()));
  if(ts.length)out.push({n:"Tasks",v:ts.filter(t=>t.d).length/ts.length,x:ts.filter(t=>t.d).length+" of "+ts.length});
  const hs=(core.habits||[]).filter(x=>x.group!=="sport"),hd=hs.filter(x=>(day.habits||{})[x.id]).length;
  if(hs.length)out.push({n:"Habits",v:hd/hs.length,x:hd+" of "+hs.length});
  const goal=Math.max(1,Math.min(30,Math.round(+core.waterGoal)||8)),w=Math.max(0,Math.round(+day.water)||0),meds=Array.isArray(core.meds)?core.meds:[],mt=meds.filter(x=>(day.meds||{})[x.id]).length;
  if(w>0||meds.length)out.push({n:"Body",v:(Math.min(1,w/goal)+mt)/(1+meds.length),x:Math.min(w,goal)+"/"+goal+" water"});
  return out}
function rScore(ds){const a=dayAreas(ds),el=$("#dayScore");
  if(!a.length){el.innerHTML='<div class="score"><div class="big">0%<small>'+(ds===TODAY?"of today":"of this day")+'</small></div><p class="small" style="margin:0;flex:1 1 220px">Add a task, a habit or a glass of water and this shows how much of the day is done.</p></div>';return}
  const tot=Math.round(a.reduce((s,x)=>s+x.v,0)/a.length*100);
  el.innerHTML='<div class="score"><div class="big">'+tot+'%<small>'+(ds===TODAY?"of today done":"of this day done")+'</small></div><div class="areas">'+a.map(x=>'<div class="ar"><span>'+x.n+'</span><div class="tr"><i style="width:'+Math.round(x.v*100)+'%"></i></div><em>'+x.x+'</em></div>').join("")+'</div></div>'}
function rHome(){
  const now=new Date(),nm=now.getHours()*60+now.getMinutes(),bl=dayBlocks(TODAY).blocks.slice().sort((x,y)=>x.a-y.a),cur=bl.filter(x=>x.a<=nm&&nm<x.b)[0],nx=bl.filter(x=>x.a>nm);
  const first=cur||nx[0],then=cur?nx[0]:nx[1];
  $("#nextUp").innerHTML=first?'<button class="nx" data-act="goDay"><b>'+(cur?"now":esc(first.lab))+'</b><span>'+esc(first.t)+'</span><small>'+(then?"then "+esc(then.lab)+" "+esc(then.t)+" · ":"")+'open Plan</small></button>':'<button class="nx" data-act="goDay"><span>'+(bl.length?"Nothing else on the schedule today.":"Nothing on the schedule today.")+'</span><small>open Plan</small></button>';
  const ex=exList().filter(x=>x&&DATE_RE.test(x.date||"")&&x.date>=TODAY&&String(x.name||"").trim()).slice().sort((a,b)=>a.date<b.date?-1:1).slice(0,4),cd=$("#cdRow"),ca=document.activeElement;cd.hidden=false;
  if(!(ca&&ca.closest&&ca.closest("#cdRow")&&ca.tagName==="INPUT"))cd.innerHTML=ex.map(x=>{const n=daysTo(x.date),pd=parse(x.date);const rd=Array.isArray(x.read)?x.read:[];return '<div class="cd"><button class="cdo" data-act="exOpen" data-id="'+esc(String(x.id))+'" aria-label="Open '+esc(x.name)+'"><b>'+(n===0?"today":n===1?"tomorrow":n+" days")+'</b><span>'+esc(x.name)+'</span><small>'+esc(DOW[pd.getDay()].slice(0,3)+", "+MONTHS[pd.getMonth()].slice(0,3)+" "+pd.getDate()+(okT(x.time)?" · "+fmtT(x.time):"")+(rd.length?" · read "+rd.filter(r=>r.d).length+"/"+rd.length:""))+'</small></button><button class="x" data-act="exDel" data-id="'+esc(String(x.id))+'" aria-label="Remove this countdown">×</button></div>'}).join("")+
    (ex.length&&!st.cdOpen?'<button class="cd cdadd cdbtn" data-act="cdOpen"><b>+ countdown</b></button>':'<form class="cd cdadd" data-form="exam"><b>'+(ex.length?"+ countdown":"Exam or trip coming up?")+'</b><input class="field" id="cdNew" name="n" placeholder="what is it" maxlength="60" autocomplete="off" aria-label="What to count down to"><div class="srow" style="margin-top:0"><input class="field" type="date" name="d" min="'+MIN+'" max="'+MAX+'" aria-label="Date"><button class="btn">Add</button></div></form>');
  {const T=[],core0=get("core"),tile=(g,v,lab,big,sub,plus)=>'<div class="tile"><button class="tgo" data-act="tileGo" data-g="'+g+'" data-v="'+v+'"><small>'+lab+'</small><b>'+big+'</b><span>'+sub+'</span></button>'+(plus||"")+'</div>';
    if(wsHas("study")){const opAll=get("hw").items.filter(x=>!closed(x)),op=opAll.filter(x=>!x.done),wait=opAll.length-op.length,nx=op.filter(x=>DATE_RE.test(x.due||"")).sort((a,b)=>a.due<b.due?-1:1)[0],n=nx?daysTo(nx.due):null;
      T.push(tile("ws","hw","Homework",op.length?op.length+" open":"all done",nx?esc((n<0?"overdue: ":n===0?"today: ":n===1?"tomorrow: ":"in "+n+" days: ")+nx.title):op.length?"no dates set":wait?wait+" done, not submitted yet":"nothing waiting"))}
    if(core0.foodOn){const its=foodItems(TODAY),la=its.slice().sort((a,b)=>a.t<b.t?-1:1).pop();T.push(tile("body","food","Food",its.length?its.length+" logged":"nothing yet",la?esc(mealOf(la)+" at "+fmtT(la.t)):"tap + to add",'<button class="plus" data-act="tileGo" data-g="body" data-v="food" data-f="1" aria-label="Add food">+</button>'))}
    {const w=Math.max(0,Math.round(+dayR(TODAY).water)||0),goal=Math.round(+core0.waterGoal)||8;T.push(tile("body","food","Water",w+" of "+goal,w>=goal?"goal reached":"glasses today",'<button class="plus" data-act="waterAdd" data-n="1" aria-label="One more glass">+</button>'))}
    {const meds=(Array.isArray(core0.meds)?core0.meds:[]).slice().sort((a,b)=>((okT(a.time)?a.time:"99")+a.name).localeCompare((okT(b.time)?b.time:"99")+b.name)),tk=dayR(TODAY).meds||{},left=meds.filter(x=>!tk[x.id]);
      if(meds.length){const nx=left[0];T.push(tile("body","cycle","Medication",!left.length?"taken":meds.length===1?"not yet":(meds.length-left.length)+" of "+meds.length,nx?esc(nx.name+(okT(nx.time)?" at "+fmtT(nx.time):"")):"all done today",nx?'<button class="plus" data-act="medTake" data-id="'+esc(String(nx.id))+'" aria-label="Mark '+esc(nx.name)+' as taken">✓</button>':""))}
      else{const p=phaseOf(TODAY);T.push(tile("body","cycle","Cycle",p?"day "+p.day:"not logged",p?esc(PH[p.key].name):"mark your period"))}}
    const ht=$("#homeTiles");if(ht)ht.innerHTML=T.join("")}
  const tm=addDays(TODAY,1),ur=[];
  const put=(x,kind)=>{if(!x.due||x.due>tm)return;ur.push({w:x.due<TODAY?0:x.due===TODAY?1:2,t:x.title,k:kind})};
  if(wsHas("study"))get("hw").items.forEach(x=>{if(!closed(x)&&!x.done)put(x,"homework")});
  if(wsHas("work"))wItems("dl").forEach(x=>{if(!x.done)put(x,"work")});
  ur.sort((a,b)=>a.w-b.w);const el=$("#dueNow");el.hidden=!ur.length;
  el.innerHTML=ur.length?[["Overdue",0],["Due today",1],["Due tomorrow",2]].map(g=>{const a=ur.filter(x=>x.w===g[1]);return a.length?'<span><b>'+g[0]+'</b> '+a.map(x=>'<a href="#study">'+esc(x.t)+'</a>').join(", ")+'</span>':""}).join(""):""}
function rComing(ds){const out=[];
  for(let i=1;i<=7;i++){const d=addDays(ds,i);if(d>MAX)break;const pd=parse(d),lab=DOW[pd.getDay()].slice(0,3)+" "+pd.getDate(),b=dayBlocks(d);
    b.all.forEach(e=>out.push({d:d,lab:lab,o:-1,t:e.title,s:"all day"}));
    exList().forEach(x=>{if(x&&x.date===d&&String(x.name||"").trim())out.push({d:d,lab:lab,o:-2,t:x.name,s:"countdown"})});
    b.blocks.slice().sort((x,y)=>x.a-y.a).forEach(x=>out.push({d:d,lab:lab,o:x.a,t:x.t,s:x.lab}));
    if(wsHas("study"))get("hw").items.forEach(x=>{if(x.due===d&&!closed(x))out.push({d:d,lab:lab,o:1500,t:x.title,s:"homework due"})});
    if(wsHas("work"))wItems("dl").forEach(x=>{if(x.due===d&&!x.done)out.push({d:d,lab:lab,o:1500,t:x.title,s:"deadline"})})}
  $("#coming").innerHTML=out.length?out.slice(0,8).map(x=>'<button class="cu" data-act="day" data-d="'+x.d+'"><b>'+esc(x.lab)+'</b><span>'+esc(x.t)+' <small>'+esc(x.s)+'</small></span></button>').join("")+(out.length>8?'<p class="small" style="margin:8px 0 0">and '+(out.length-8)+' more this week</p>':''):'<div class="empty">Nothing in the next 7 days yet. Plans, calendar events and deadlines will show up here.</div>'}
function rMeals(days){
  const a=document.activeElement;
  if(!(a&&a.dataset&&a.dataset.in==="meal"))$("#meals").innerHTML='<div class="mealrow mealhead"><span></span><span>Lunch</span><span>Dinner</span></div>'+days.map(ds=>{const d=parse(ds),m=Object.assign({},dayR(ds).meal||{}),fi=ds<=TODAY?foodItems(ds):[],ate=n=>fi.filter(x=>x&&x.x&&mealOf(x)===n).map(x=>String(x.x).trim()).filter(Boolean).join(", ").slice(0,120),el=!m.l&&ate("Lunch"),ed=!m.d&&ate("Dinner");if(el)m.l=el;if(ed)m.d=ed;return '<div class="mealrow'+(ds===TODAY?" now":"")+'"><b>'+DOW[d.getDay()].slice(0,3)+" "+d.getDate()+'</b><input class="field'+(el?" eaten":"")+'" id="ml'+ds+'" data-in="meal" data-d="'+ds+'" data-k="l" value="'+esc(m.l||"")+'" placeholder="…" aria-label="Lunch" autocomplete="off"><input class="field'+(ed?" eaten":"")+'" id="md'+ds+'" data-in="meal" data-d="'+ds+'" data-k="d" value="'+esc(m.d||"")+'" placeholder="…" aria-label="Dinner" autocomplete="off"></div>'}).join("");
  const sh=shopItems(),dn=sh.filter(x=>x.d).length;$("#shopsum").textContent=sh.length?(sh.length-dn)+" to buy":"";
  if(a&&a.dataset&&a.dataset.in==="shopText")return;
  $("#shop").innerHTML=sh.map(x=>{const id=esc(String(x.id));return '<div class="row"><input type="checkbox" class="check" id="sc'+id+'" data-act="shopDone" data-id="'+id+'" aria-label="Bought"'+(x.d?" checked":"")+'><input class="line'+(x.d?" done":"")+'" id="sx'+id+'" data-in="shopText" data-id="'+id+'" value="'+esc(x.t||"")+'"><button class="x" data-act="shopDel" data-id="'+id+'" aria-label="Remove">×</button></div>'}).join("")+
    '<form class="addrow" data-form="shop"><input class="field" id="shopNew" name="t" placeholder="+ add an item" maxlength="120" autocomplete="off"><button class="btn">Add</button></form>'+(dn?'<div class="addrow"><button class="btn" data-act="shopClear">Clear '+dn+' bought</button></div>':'')}
function shopItems(){const c=get("core");if(!Array.isArray(c.shop))c.shop=[];return c.shop}
function eword(e){return e==null?"Not logged yet":e<=20?"Running on empty":e<=40?"Low":e<=60?"Okay":e<=80?"Good":"Fully charged"}

/* ---------- render: week ---------- */
function weekDays(){const a=[];for(let i=0;i<7;i++)a.push(addDays(st.week,i));return a}
let WVIEW="focus";try{if(localStorage.getItem(LS+"uiWeek")==="hours")WVIEW="hours"}catch(e){}
const mins=t=>(+t.slice(0,2))*60+(+t.slice(3));
function repList(){const c=get("core");if(!Array.isArray(c.repeats))c.repeats=[];return c.repeats}
function exList(){const c=get("core");if(!Array.isArray(c.exams))c.exams=[];return c.exams}
/* repeating tasks are written into a day's list once, the first time that day (today or later) is opened */
function applyRepeats(ds){if(ds<TODAY)return;const reps=repList();if(!reps.length)return;const dw=parse(ds).getDay(),r0=dayR(ds),done=Array.isArray(r0.rp)?r0.rp:[];
  const due=reps.filter(r=>r&&String(r.t||"").trim()&&Array.isArray(r.days)&&r.days.indexOf(dw)>=0&&(!DATE_RE.test(r.from||"")||ds>=r.from)&&(!DATE_RE.test(r.to||"")||ds<=r.to)&&done.indexOf(String(r.id))<0);
  if(!due.length)return;const w=dayW(ds);w.todo=Array.isArray(w.todo)?w.todo:[];w.rp=done.slice();
  due.forEach(r=>{const id="r"+String(r.id)+ds.replace(/-/g,"");if(!w.todo.some(t=>t&&(t.id===id||tnorm(t.t)===tnorm(r.t))))w.todo.push({id:id,t:String(r.t).slice(0,300),d:false,r:String(r.id)});w.rp.push(String(r.id))});saveDay(ds)}
const DATE_RE=/^\d{4}-\d\d-\d\d$/;
/* an exam (or any countdown) has its own page; its grade lives in Grades, under the id "ex"+its id, so both places show the same number */
function exOne(id){return exList().filter(x=>String(x.id)===String(id))[0]||null}
function exGradeOf(x){return get("grades").items.filter(g=>g.id==="ex"+x.id)[0]||null}
function exSyncGrade(x,score,weight){const g=get("grades"),id="ex"+x.id,cur=g.items.filter(i=>i.id===id)[0],c=String(x.course||"").trim();
  if(score===null||!c){if(cur){g.items=g.items.filter(i=>i.id!==id);touch("grades")}return}
  const it=cur||{id:id};it.course=c;it.title=String(x.name||"Exam").slice(0,80);it.score=Math.max(0,Math.min(100,score));it.weight=isFinite(weight)?Math.max(0,Math.min(100,weight)):(cur?+cur.weight||0:0);
  if(!cur)g.items.push(it);touch("grades")}
function courseNames(){const s={};get("grades").items.forEach(x=>{if(x.course)s[x.course]=1});Object.keys(get("grades").courses||{}).forEach(c=>{s[c]=1});get("hw").items.forEach(x=>{if(x.course)s[x.course]=1});exList().forEach(x=>{if(x&&x.course)s[x.course]=1});return Object.keys(s).sort((a,b)=>a.localeCompare(b))}
function rExam(){
  const box=$("#exambody");if(!box)return;const x=st.exam?exOne(st.exam):null;
  if(!x){box.innerHTML="";$("#examhead").innerHTML="";if(location.hash==="#exam")go("home");return}
  const a=document.activeElement;if(a&&a.closest&&a.closest("#v-exam")&&/^(INPUT|TEXTAREA)$/.test(a.tagName)&&a.type!=="checkbox")return;
  const n=DATE_RE.test(x.date||"")?daysTo(x.date):null,gr=exGradeOf(x),cs=courseNames(),rd=Array.isArray(x.read)?x.read:[],dn=rd.filter(r=>r.d).length,id=esc(String(x.id));
  $("#examhead").innerHTML='<h1><span>'+(n===null?"No date yet":n<0?"Done · "+(-n)+" day"+(n===-1?"":"s")+" ago":n===0?"Today":n===1?"Tomorrow":"In "+n+" days")+'</span>'+esc(x.name||"Exam")+'</h1><a class="btn" href="#home" style="text-decoration:none;color:inherit">‹ Home</a>';
  box.innerHTML=
   '<div class="card c6 k4"><p class="eyebrow">The basics</p>'+
    '<label class="exl">Name<input class="field" data-in="exName" data-id="'+id+'" value="'+esc(x.name||"")+'" maxlength="60"></label>'+
    '<label class="exl">Course<select class="field" data-in="exCourse" data-id="'+id+'"><option value="">no course (a trip, a deadline…)</option>'+cs.map(c=>'<option'+(c===x.course?" selected":"")+'>'+esc(c)+'</option>').join("")+'</select></label>'+
    '<label class="exl">or a new course<input class="field" data-in="exCourseNew" data-id="'+id+'" placeholder="type a course that isn’t in the list" maxlength="60" autocomplete="off"></label>'+
    '<div class="exrow"><label class="exl">Date<input class="field" type="date" data-in="exDate" data-id="'+id+'" min="'+MIN+'" max="'+MAX+'" value="'+(DATE_RE.test(x.date||"")?x.date:"")+'"></label><label class="exl">Time<input class="field" type="time" data-in="exTime" data-id="'+id+'" value="'+(okT(x.time)?x.time:"")+'"></label></div>'+
    '<label class="exl">Where<input class="field" data-in="exWhere" data-id="'+id+'" value="'+esc(x.where||"")+'" maxlength="80" placeholder="room, building, link"></label></div>'+
   '<div class="card c6 k6"><p class="eyebrow">What’s on it</p><textarea class="field exta" data-in="exAbout" data-id="'+id+'" maxlength="2000" placeholder="topics, chapters, format, what you’re allowed to bring">'+esc(x.about||"")+'</textarea></div>'+
   '<div class="card c6 k1"><p class="eyebrow">To read and prepare <span class="sp">'+(rd.length?dn+" of "+rd.length:"")+'</span></p>'+
    rd.map(r=>{const ri=esc(String(r.id));return '<div class="row"><input type="checkbox" class="check" data-act="exReadDone" data-id="'+id+'" data-x="'+ri+'" aria-label="Done"'+(r.d?" checked":"")+'><input class="line'+(r.d?" done":"")+'" data-in="exReadText" data-id="'+id+'" data-x="'+ri+'" value="'+esc(r.t||"")+'"><button class="x" data-act="exReadDel" data-id="'+id+'" data-x="'+ri+'" aria-label="Remove">×</button></div>'}).join("")+
    '<form class="addrow" data-form="exRead" data-id="'+id+'"><input class="field" id="exReadNew" name="t" placeholder="+ a chapter, an article, a problem set" maxlength="200" autocomplete="off"><button class="btn">Add</button></form></div>'+
   '<div class="card c6 k5"><p class="eyebrow">Result</p>'+
    '<div class="exrow"><label class="exl">Grade, 0–100<input class="field" type="number" min="0" max="100" step="0.1" inputmode="decimal" data-in="exScore" data-id="'+id+'" value="'+(gr?esc(String(gr.score)):"")+'" placeholder="after the exam"></label><label class="exl">Weight in the course, %<input class="field" type="number" min="0" max="100" step="1" inputmode="numeric" data-in="exWeight" data-id="'+id+'" value="'+(gr&&gr.weight?esc(String(gr.weight)):(x.weight?esc(String(x.weight)):""))+'" placeholder="optional"></label></div>'+
    '<p class="small" style="margin:10px 0 0">'+(String(x.course||"").trim()?(gr?'Saved in Grades under <b>'+esc(x.course)+'</b>. Change it here or there, it is the same number.':'Write the grade here and it appears in Grades under <b>'+esc(x.course)+'</b>.'):'Pick a course above and the grade will be saved to Grades.')+' <a href="#study" style="color:inherit">Open Grades</a></p>'+
    '<div class="addrow" style="margin-top:14px"><button class="btn" data-act="exDel" data-id="'+id+'" data-back="1">Delete this countdown</button></div></div>'}
/* one homework item opened on its own page: notes, links to the task or the files, and steps */
function hwOne(id){return get("hw").items.filter(x=>String(x.id)===String(id))[0]||null}
const okUrl=u=>/^https?:\/\/[^\s<>"']{3,}$/i.test(String(u||""));
function rHw(){
  const box=$("#hwbody");if(!box)return;const x=st.hw?hwOne(st.hw):null;
  if(!x){box.innerHTML="";$("#hwhead").innerHTML="";if(location.hash==="#hw")go("study");return}
  const a=document.activeElement;if(a&&a.closest&&a.closest("#v-hw")&&/^(INPUT|TEXTAREA)$/.test(a.tagName)&&a.type!=="checkbox")return;
  const id=esc(String(x.id)),cl=closed(x),n=DATE_RE.test(x.due||"")?daysTo(x.due):null,ln=Array.isArray(x.links)?x.links:[],stp=Array.isArray(x.steps)?x.steps:[],dn=stp.filter(r=>r.d).length;
  $("#hwhead").innerHTML='<h1><span>'+esc((x.course||"Homework")+(cl?" · submitted":n===null?"":n<0?" · overdue "+(-n)+(n===-1?" day":" days"):n===0?" · due today":n===1?" · due tomorrow":" · due in "+n+" days"))+'</span>'+esc(x.title||"Homework")+'</h1><a class="btn" href="#study" style="text-decoration:none;color:inherit">‹ Back</a>';
  box.innerHTML=
   '<div class="card c6 k4"><p class="eyebrow">The basics</p>'+
    '<label class="exl">Assignment<input class="field" data-in="hwTitle" data-id="'+id+'" value="'+esc(x.title||"")+'" maxlength="200"></label>'+
    '<label class="exl">Course<input class="field" data-ch="hwCourse" data-id="'+id+'" value="'+esc(x.course||"")+'" list="courses" maxlength="60" autocomplete="off"></label>'+
    '<div class="exrow"><label class="exl">Due<input class="field" type="date" data-in="hwDue" data-id="'+id+'" min="'+MIN+'" value="'+(DATE_RE.test(x.due||"")?x.due:"")+'"></label><label class="exl">Time<input class="field" type="time" data-in="hwTime" data-id="'+id+'" value="'+(okT(x.time)?x.time:"")+'"></label></div>'+
    '<div class="hwchk" style="margin-top:16px"><label><input type="checkbox" class="check" data-act="hwDone" data-id="'+id+'"'+(x.done||cl?" checked":"")+'>Done</label><label><input type="checkbox" class="check" data-act="hwSub" data-id="'+id+'"'+(cl?" checked":"")+'>Submitted</label></div></div>'+
   '<div class="card c6 k6"><p class="eyebrow">Details</p><textarea class="field exta" data-in="hwNote" data-id="'+id+'" maxlength="4000" placeholder="what exactly to do, requirements, word count, how to submit">'+esc(x.note||"")+'</textarea></div>'+
   '<div class="card c6 k3"><p class="eyebrow">Links <span class="sp">'+(ln.length||"")+'</span></p>'+
    ln.map(l=>{const li=esc(String(l.id));return '<div class="lnk">'+(okUrl(l.u)?'<a href="'+esc(l.u)+'" target="_blank" rel="noopener noreferrer">'+esc(l.t||l.u.replace(/^https?:\/\//i,"").slice(0,60))+'<small>open</small></a>':'<span>'+esc(l.t||"")+'</span>')+'<button class="x" data-act="hwLinkDel" data-id="'+id+'" data-x="'+li+'" aria-label="Remove link">×</button></div>'}).join("")+
    '<form class="lnkadd" data-form="hwLink" data-id="'+id+'"><input class="field" id="hwLinkU" name="u" inputmode="url" autocapitalize="off" placeholder="paste a link: Moodle, Drive, the task file" maxlength="600" autocomplete="off"><input class="field" name="t" placeholder="what it is (optional)" maxlength="80" autocomplete="off"><button class="btn">Add link</button></form><p class="small" id="hwLinkErr" hidden style="margin:8px 0 0">That doesn’t look like a link. It should start with https://</p>'+
    '<p class="small" style="margin:10px 0 0">The planner keeps the link, not the file. Anyone opening it needs access to where the file lives.</p></div>'+
   '<div class="card c6 k1"><p class="eyebrow">Steps <span class="sp">'+(stp.length?dn+" of "+stp.length:"")+'</span></p>'+
    stp.map(r=>{const ri=esc(String(r.id));return '<div class="row"><input type="checkbox" class="check" data-act="hwStepDone" data-id="'+id+'" data-x="'+ri+'" aria-label="Done"'+(r.d?" checked":"")+'><input class="line'+(r.d?" done":"")+'" data-in="hwStepText" data-id="'+id+'" data-x="'+ri+'" value="'+esc(r.t||"")+'"><button class="x" data-act="hwStepDel" data-id="'+id+'" data-x="'+ri+'" aria-label="Remove">×</button></div>'}).join("")+
    '<form class="addrow" data-form="hwStep" data-id="'+id+'"><input class="field" id="hwStepNew" name="t" placeholder="+ a step: read, outline, write, check" maxlength="200" autocomplete="off"><button class="btn">Add</button></form>'+
    '<div class="addrow" style="margin-top:14px"><button class="btn" data-act="hwDel" data-id="'+id+'">Delete this homework</button></div></div>'}
function qCount(r){const c=r.querySelectorAll(".qcard"),lab=r.parentNode.querySelector(".qnav b");if(!lab||!c.length)return;let best=0,bd=1e9;const mid=r.scrollLeft+r.clientWidth/2;c.forEach((x,i)=>{const d=Math.abs(x.offsetLeft-r.offsetLeft+x.offsetWidth/2-mid);if(d<bd){bd=d;best=i}});lab.textContent=(best+1)+" / "+c.length}
document.addEventListener("scroll",e=>{if(e.target&&e.target.classList&&e.target.classList.contains("qrow"))qCount(e.target)},true);
/* with a book open, a picture pasted from the clipboard becomes its cover */
document.addEventListener("paste",e=>{const pid=st.art||st.book;if(!st.bookOpen||!pid)return;const fs=e.clipboardData&&e.clipboardData.files?[...e.clipboardData.files]:[],f=fs.filter(x=>/^image\//.test(x.type))[0];if(!f)return;e.preventDefault();coverPick(pid,f)});
document.addEventListener("change",e=>{const t=e.target;if(t&&t.dataset&&(t.dataset.file==="cover"||t.dataset.file==="spine")&&t.files&&t.files[0]){coverPick(t.dataset.id,t.files[0],t.dataset.file);t.value=""}});
function daysTo(ds){return Math.round((parse(ds)-parse(TODAY))/864e5)}
function dayBlocks(ds){
  const day=dayR(ds),sc=day.sched||{},gc=day.gc||{},tms=day.times||{},ends=day.ends||{},out=[],all=[],mine={};
  Object.keys(gc).forEach(k=>{mine[String(gc[k])]=1});
  for(let i=6;i<=23;i++){const tx=String(sc[i]||"").trim();if(!tx)continue;const t0=okT(tms[i])?tms[i]:pad(i)+":00",a=mins(t0);let b=okT(ends[i])?mins(ends[i]):a+60;if(b<=a)b=a+60;
    mine[tx.toLowerCase()+"|"+t0]=1;out.push({a:a,b:b,t:tx,k:"pl",lab:fmtT(t0),h:i})}
  eventsOn(ds).forEach(e=>{if(mine[e.id])return;if(!e.ts){all.push(e);return}const sd=new Date(e.ts),a=sd.getHours()*60+sd.getMinutes();
    if(mine[String(e.title).trim().toLowerCase()+"|"+pad(sd.getHours())+":"+pad(sd.getMinutes())])return;
    let b=e.te?a+Math.round((e.te-e.ts)/60000):a+60;if(b<=a)b=a+60;out.push({a:a,b:b,t:e.title,k:e.cal==="uni"?"un":"ev",lab:String(e.time).split(" – ")[0],link:e.link})});
  return{blocks:out,all:all};
}
function rWeekGrid(days){
  const H0=6,H1=24,PX=30,data=days.map(dayBlocks);
  let h='<div class="wg"><div class="in"><div class="hd"><span></span>'+days.map(ds=>{const d=parse(ds);return '<button data-act="day" data-d="'+ds+'" class="'+(ds===TODAY?"now":"")+'" aria-label="Open '+niceDate(ds)+'">'+DOW[d.getDay()].slice(0,3)+'<b>'+d.getDate()+'</b></button>'}).join("")+'</div>';
  if(data.some(x=>x.all.length))h+='<div class="ad"><span></span>'+data.map(x=>'<div>'+x.all.map(e=>'<span class="'+(e.cal==="uni"?"un":"ev")+'">'+esc(e.title)+'</span>').join("")+'</div>').join("")+'</div>';
  h+='<div class="body"><div class="gut">';for(let i=H0;i<H1;i++)h+='<div>'+(i%12||12)+(i<12?" am":" pm")+'</div>';h+='</div>';
  data.forEach((x,ix)=>{const bl=x.blocks.slice().sort((p,q)=>p.a-q.a||q.b-p.b),lanes=[];
    let grp=[],gend=-1;const close=()=>{const n=Math.max(1,lanes.length);grp.forEach(b=>{b.n=n});grp=[];lanes.length=0};
    bl.forEach(b=>{if(grp.length&&b.a>=gend){close();gend=-1}let l=0;while(lanes[l]>b.a)l++;lanes[l]=b.b;b.l=l;grp.push(b);gend=Math.max(gend,b.b)});close();
    h+='<div class="col'+(days[ix]===TODAY?" now":"")+'" data-act="wgNew" data-d="'+days[ix]+'" style="height:'+(H1-H0)*PX+'px">'+bl.map(b=>{const a=Math.max(H0*60,b.a),e=Math.min(H1*60,b.b);if(e<=a)return"";
      const sel=b.k==="pl"&&st.wedit&&st.wedit.d===days[ix]&&+st.wedit.h===b.h,stl='style="top:'+((a-H0*60)/60*PX)+'px;height:'+Math.max(16,(e-a)/60*PX-1)+'px;left:calc('+(b.l/b.n*100)+'% + 2px);right:calc('+((b.n-b.l-1)/b.n*100)+'% + 2px)" title="'+esc(b.lab+" "+b.t)+'"',inner='<b>'+esc(b.lab)+'</b>'+esc(b.t);
      const shc=(e-a)/60*PX<40?" sh":"";return b.k==="pl"?'<button class="blk pl'+shc+(sel?" sel":"")+'" data-act="wgEdit" data-d="'+days[ix]+'" data-h="'+b.h+'" '+stl+'>'+inner+'</button>'
        :b.link?'<a class="blk '+b.k+shc+'" href="'+esc(b.link)+'" target="_blank" rel="noopener noreferrer" '+stl+'>'+inner+'</a>':'<div class="blk '+b.k+shc+'" '+stl+'>'+inner+'</div>'}).join("")+'</div>'});
  return h+'</div></div></div><p class="small" style="margin:10px 0 0">Yellow is your own plan: tap a block to edit it, or tap an empty hour to add one. Pink and orange come from Google Calendar and open there.</p>';
}
function drawWG(days){
  const hrs=WVIEW==="hours";$("#wgbody").innerHTML=hrs?rWeekGrid(days):"";
  const w=st.wedit,box=$("#wedit");if(!hrs||!w){box.innerHTML="";return}
  const a=document.activeElement;if(a&&a.closest&&a.closest("#wedit")&&a.tagName==="INPUT")return;
  const day=dayR(w.d),h=w.h,t0=okT((day.times||{})[h])?day.times[h]:pad(h)+":00",en=okT((day.ends||{})[h])?day.ends[h]:"";
  box.innerHTML='<div class="wed"><b class="wd">'+esc(niceDate(w.d))+'</b><input class="field" id="wgT" data-in="wgTitle" value="'+esc((day.sched||{})[h]||"")+'" placeholder="What’s happening" maxlength="200" autocomplete="off" aria-label="Plan">'+
    '<label class="tlab" for="wgS">from<input class="field" type="time" id="wgS" data-in="wgStart" value="'+t0+'"></label><label class="tlab" for="wgE">until<input class="field" type="time" id="wgE" data-in="wgEnd" value="'+en+'"></label>'+
    '<button class="btn dark" data-act="wgDone">Done</button><button class="btn" data-act="wgDel">Delete</button></div>';
  if(st.wfocus){st.wfocus=false;const t=$("#wgT");if(t){t.focus();try{t.setSelectionRange(t.value.length,t.value.length)}catch(e){}}}
}
/* a book is finished when its last page is reached, or when it is marked so by hand; "not finished yet" overrides the page count */
const arts=()=>{const c=get("core");if(!Array.isArray(c.articles))c.articles=[];return c.articles.filter(x=>x&&typeof x==="object")};
/* an article can be waiting, being read (it has a page count and a page, or was marked "reading now") or read */
const artNow=x=>!x.d&&(!!x.r||(Math.round(+x.page)||0)>0);
const artMove=(id,to)=>{const x=arts().filter(z=>String(z.id)===String(id))[0];if(!x)return;const tot=Math.max(0,Math.round(+x.pages)||0),nw=Math.max(0,Math.min(tot||99999,Math.round(to)||0));x.page=nw;if(nw>0)x.r=true;
  if(tot&&nw>=tot){x.d=true;x.on=TODAY}else if(x.d&&tot){x.d=false;delete x.on}touch("core");requestRender()};
const ownerOf=id=>books().filter(x=>String(x.id)===String(id))[0]||arts().filter(x=>String(x.id)===String(id))[0]||null;
const bookFin=b=>b.fin===true||(b.fin!==false&&b.pages>0&&b.page>=b.pages);
const COVER_RE=/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{100,70000}$/;
const coverOf=id=>{const c=get("covers"),x=(Array.isArray(c.items)?c.items:[]).filter(i=>i&&String(i.id)===String(id))[0];return x&&COVER_RE.test(x.src||"")?x.src:""};
/* a photo of a cover is shrunk on this device to a small picture before it is kept; the original never leaves the phone */
const spineOf=id=>coverOf(String(id)+"-s");
async function coverPick(id,file,kind){
  if(!file||!/^image\//.test(file.type||""))return;
  let bmp=null;try{bmp=await createImageBitmap(file,{imageOrientation:"from-image"})}catch(e){try{bmp=await new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=no;im.src=URL.createObjectURL(file)})}catch(e2){return}}
  const sp=kind==="spine",W0=sp?72:240,H0=360,key=sp?String(id)+"-s":String(id),c=document.createElement("canvas");c.width=W0;c.height=H0;const x=c.getContext("2d"),sw=bmp.width,sh=bmp.height,k=Math.max(W0/sw,H0/sh),dw=sw*k,dh=sh*k;
  x.fillStyle="#fff";x.fillRect(0,0,W0,H0);x.drawImage(bmp,(W0-dw)/2,(H0-dh)/2,dw,dh);
  let src="";for(const q of [.78,.64,.5,.38]){src=c.toDataURL("image/jpeg",q);if(src.length<60000)break}
  if(!COVER_RE.test(src))return;
  let r=0,g=0,bl=0,n=0;try{const d=x.getImageData(0,0,W0,H0).data;for(let i=0;i<d.length;i+=64){r+=d[i];g+=d[i+1];bl+=d[i+2];n++}}catch(e){}
  const b=ownerOf(id);if(!b)return;
  if(n&&!sp){const h=v=>("0"+Math.round(v/n).toString(16)).slice(-2);b.col="#"+h(r)+h(g)+h(bl);touch("core")}
  const cv=get("covers");cv.items=(Array.isArray(cv.items)?cv.items:[]).filter(i=>i&&String(i.id)!==key);cv.items.push({id:key,src:src});touch("covers");render()}
const coverGone=id=>{const cv=get("covers"),ks=[String(id),String(id)+"-s"];if(Array.isArray(cv.items)&&cv.items.some(i=>i&&ks.indexOf(String(i.id))>=0)){cv.items=cv.items.filter(i=>i&&ks.indexOf(String(i.id))<0);touch("covers")}};
const bookMove=(id,to)=>{const b=books().filter(x=>String(x.id)===id)[0];if(!b)return;const tot=Math.max(0,Math.round(+b.pages)||0),old=Math.max(0,Math.round(+b.page)||0),nw=Math.max(0,Math.min(tot||99999,Math.round(to)));if(nw===old)return;if(tot&&nw<tot){delete b.fin;delete b.on}else if(tot&&nw>=tot&&b.fin!==false&&!b.on)b.on=TODAY;
  b.page=nw;touch("core");const d=dayW(TODAY);d.read=Math.max(0,(Math.round(+d.read)||0)+(nw-old));if(!d.read)delete d.read;saveDay(TODAY)};
const bookWhy=b=>typeof b.why==="string"&&b.why.trim()?b.why.trim():(b.kind==="study"?"For study":"For fun"),bs0=()=>{const c=get("core");return Array.isArray(c.books)?c.books.filter(x=>x&&typeof x==="object"):[]};
const books=()=>{const c=get("core");if(!Array.isArray(c.books))c.books=[];return c.books.filter(x=>x&&typeof x==="object")};
function rRead(days){
  let wk=0;days.forEach(ds=>{wk+=Math.max(0,Math.round(+dayR(ds).read)||0)});
  const whys=["For fun","For study","For work"];bs0().forEach(b=>{const w=bookWhy(b);if(w&&whys.indexOf(w)<0)whys.push(w)});
  const bs=books(),open=bs.filter(b=>!bookFin(b)),fin=bs.length-open.length;
  $("#readsum").textContent=bs.length?(wk+(wk===1?" page":" pages")+" this week"):"";
  const a=document.activeElement;if(a&&a.closest&&(a.closest("#reading")||a.closest("#bookBody"))&&((a.tagName==="INPUT"&&a.type!=="checkbox"&&a.type!=="file")||a.tagName==="SELECT"||a.tagName==="TEXTAREA"))return;
  const q0=document.querySelector("#bookBody .qrow"),qKeep=q0?{id:q0.dataset.id,x:q0.scrollLeft}:null;
  const picBtns=id=>{const hc=!!coverOf(id),hs=!!spineOf(id);return '<p class="sub" style="margin:16px 0 8px">Cover and spine</p><div class="addrow" style="margin-top:0"><label class="btn bcov">'+(hc?"Change cover":"Add a cover")+'<input type="file" accept="image/*" data-file="cover" data-id="'+id+'"></label><button class="btn" data-act="coverPaste" data-id="'+id+'">Paste cover</button>'+(hc?'<button class="btn" data-act="coverDel" data-id="'+id+'">Remove cover</button>':'')+
      '<label class="btn bcov">'+(hs?"Change spine":"Add a spine")+'<input type="file" accept="image/*" data-file="spine" data-id="'+id+'"></label>'+(hs?'<button class="btn" data-act="coverDel" data-k="spine" data-id="'+id+'">Remove spine</button>':'')+'</div><p class="small" style="margin:8px 0 0">The spine is optional. Without one it is cut from the cover.</p><p class="small pmsg" hidden style="margin:8px 0 0"></p>'};
  const qBlock=(id,qs)=>
      '<p class="sub" style="margin:16px 0 8px">Quotes'+(qs.length?' · '+qs.length:'')+'</p>'+
      '<div class="qrow" data-id="'+id+'">'+qs.map(q=>'<div class="qcard"><p>'+esc(q.t)+'</p><div class="qf"><small>'+(q.p?"p. "+esc(String(q.p)):"")+'</small><button class="x" data-act="quoteDel" data-id="'+id+'" data-x="'+esc(String(q.id))+'" aria-label="Remove this quote">×</button></div></div>').join("")+
        (qs.length?'':'<p class="small" style="margin:0">Nothing saved yet. “Add a quote” is at the top.</p>')+'</div>'+
      (qs.length>1?'<div class="qnav"><button class="btn round" data-act="quoteGo" data-n="-1" aria-label="Previous quote">‹</button><b>1 / '+qs.length+'</b><button class="btn round" data-act="quoteGo" data-n="1" aria-label="Next quote">›</button></div>':'');
  const row=b=>{const id=esc(String(b.id)),tot=Math.max(0,Math.round(+b.pages)||0),pg=Math.max(0,Math.min(tot||99999,Math.round(+b.page)||0)),done=bookFin(b),pct=tot?Math.round(pg/tot*100):0,qs=Array.isArray(b.quotes)?b.quotes.filter(q=>q&&typeof q==="object"&&q.t):[],hasC=!!coverOf(b.id);
    return '<div class="course book'+(done?" fin":"")+'"><div class="chead" style="cursor:default"><span class="cn">'+esc(b.title||"Untitled")+'</span>'+(tot?'<span class="num">'+pct+'%</span>':'')+'<button class="x" data-act="bookDel" data-id="'+id+'" aria-label="Remove this book">×</button></div>'+
      '<p class="small" style="margin:2px 0 8px">'+[b.genre?esc(b.genre):"",esc(bookWhy(b)),done?"Finished":""].filter(Boolean).join(" · ")+'</p>'+
      (tot?'<div class="bar"><i style="width:'+pct+'%"></i></div>':'')+
      '<div class="rd" style="margin-top:10px"><button class="btn round" data-act="bookAdd" data-id="'+id+'" data-n="-1" aria-label="One page back">−</button><label class="pgl" for="bp'+id+'">page <input class="field" type="number" id="bp'+id+'" data-in="bookPage" data-id="'+id+'" min="0" max="'+(tot||99999)+'" value="'+pg+'" inputmode="numeric">'+(tot?' of '+tot:'')+'</label><button class="btn round" data-act="bookAdd" data-id="'+id+'" data-n="1" aria-label="One page forward">+</button><button class="btn" data-act="bookAdd" data-id="'+id+'" data-n="10">+10</button></div>'+
      '<div class="addrow" style="margin-top:10px"><button class="btn solid" data-act="quoteOpen" data-id="'+id+'">Add a quote</button><button class="btn" data-act="bookFin" data-id="'+id+'">'+(done?"Not finished yet":"Mark as finished")+'</button><button class="btn" data-act="bookDel" data-id="'+id+'">Remove book</button></div>'+picBtns(id)+
      qBlock(id,qs)+'</div>'};
  /* the shelf: the book in hand faces out, the rest stand as spines, finished ones move to the lower shelf */
  const PAL=["#93ABD8","#F3619C","#E7BEF8","#5B4BB5","#B494F8","#FB4645","#ED7C30","#7FB7A3","#2F5D8A","#3E7C59","#F4B6D2","#8A4B6B"];
  const hsh=t=>{let h=7;for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return h},colOf=b=>/^#[0-9a-f]{6}$/i.test(b.col||"")&&coverOf(b.id)?b.col:PAL[hsh(String(b.genre||b.title||"x").toLowerCase())%PAL.length];
  const ink=c=>{const n=parseInt(c.slice(1),16),l=(0.299*(n>>16)+0.587*(n>>8&255)+0.114*(n&255));return l>150?"#1F2A5C":"#FFFFFF"};
  const isFin=bookFin,pick=bs.filter(b=>String(b.id)===String(st.book))[0]||open[0]||bs[0]||null;
  const spine=b=>{const c=colOf(b),h=hsh(String(b.title||"")),tot=Math.max(0,Math.round(+b.pages)||0),own=spineOf(b.id),im=own||coverOf(b.id);return '<button class="spine'+(isFin(b)?" fin2":"")+(im?" pic":"")+(own?" own":"")+'" data-act="bookPick" data-id="'+esc(String(b.id))+'" style="background:'+(im?(own?"":"linear-gradient(rgba(10,10,30,.38),rgba(10,10,30,.38)),")+"url("+im+") center/cover":c)+';color:'+(im?"#fff":ink(c))+';width:'+Math.max(22,Math.min(46,Math.round(20+tot/24)))+'px;height:'+(isFin(b)?78+h%20:98+h%30)+'px" aria-label="'+esc(b.title||"Untitled")+'"><span>'+esc(b.title||"Untitled")+'</span></button>'};
  const cover=b=>{const c=colOf(b),tot=Math.max(0,Math.round(+b.pages)||0),pg=Math.max(0,Math.round(+b.page)||0),pct=tot?Math.min(100,Math.round(pg/tot*100)):0;const im=coverOf(b.id);return '<button class="cover'+(im?" pic":"")+'" data-act="bookPick" data-id="'+esc(String(b.id))+'" style="background:'+c+(im?" url("+im+") center/cover":"")+';color:'+ink(c)+'" aria-label="'+esc(b.title||"Untitled")+'"><b>'+esc(b.title||"Untitled")+'</b><small>'+(tot?"page "+pg+" of "+tot:"page "+pg)+'</small><i style="height:'+(16+Math.round(pct*.9))+'px"></i></button>'};
  const finL0=()=>bs.filter(isFin),deco='<div class="shdeco"><div class="plant"><i></i><i></i><i></i></div></div>';
  /* articles get a shelf of their own: read ones stand as thin magazines (a tap opens the link), the ones waiting lie in a pile */
  const arS=arts(),arRead=arS.filter(x=>x.d),arNowL=arS.filter(artNow),arTodo=arS.filter(x=>!x.d&&!artNow(x));
  const zbtn=x=>{const c=PAL[hsh(String(x.t||"x"))%PAL.length],h=hsh(String(x.id)+"z"),lab=esc(x.t||"Untitled"),own=spineOf(x.id),im=own||coverOf(x.id);return '<button class="spine zine'+(im?" pic":"")+(own?" own":"")+'" data-act="artPick" data-id="'+esc(String(x.id))+'" style="background:'+(im?(own?"":"linear-gradient(rgba(10,10,30,.38),rgba(10,10,30,.38)),")+"url("+im+") center/cover":c)+';color:'+(im?"#fff":ink(c))+';height:'+(64+h%22)+'px" aria-label="'+lab+'"><span>'+lab+'</span></button>'};
  /* articles waiting to be read lie in a pile on the shelf, each with its title on the edge; a tap opens it. Six to a pile, then a new pile */
  const slab=x=>{const own=spineOf(x.id),im=own||coverOf(x.id),c=PAL[hsh(String(x.t||"x"))%PAL.length],lab=esc(x.t||"Untitled");return '<button class="slab'+(im?" pic":"")+'" data-act="artPick" data-id="'+esc(String(x.id))+'" style="background:'+(im?"linear-gradient(rgba(10,10,30,.45),rgba(10,10,30,.45)),url("+im+") center/cover":c)+';color:'+(im?"#fff":ink(c))+';width:'+(118+hsh(String(x.id))%34)+'px;margin-left:'+(hsh(String(x.id)+"m")%10)+'px" aria-label="'+lab+'"><span>'+lab+'</span></button>'};
  const piles=[];for(let i=0;i<arTodo.length;i+=6)piles.push(arTodo.slice(i,i+6));
  const pile=arTodo.length?'<div class="pilew"><small>'+arTodo.length+' to read</small><div class="piles">'+piles.map(g=>'<div class="pile">'+g.map(slab).join("")+'</div>').join("")+'</div></div>':'';
  const readAll=finL0().map(b=>({on:b.on||"",h:spine(b)})).concat(arRead.map(x=>({on:x.on||"",h:zbtn(x)}))).sort((p,q)=>p.on===q.on?0:p.on>q.on?-1:1);
  const shelf=bs.length||arS.length?'<div class="shelf"><div class="shrow">'+(open.length||arNowL.length?open.map((b,i)=>i===0?cover(b):spine(b)).join("")+arNowL.map(zbtn).join(""):(pile?'':'<span class="shempty">Nothing in progress</span>'))+pile+(pile?'':deco)+'</div><div class="plank"></div>'+
    (readAll.length?'<p class="shnote">'+readAll.length+' read</p><div class="shrow low">'+readAll.map(z=>z.h).join("")+'</div><div class="plank"></div>':'')+'</div>':'';
  const artO=st.art?arS.filter(x=>String(x.id)===String(st.art))[0]:null;
  const artRow=x=>{const id=esc(String(x.id)),qs=Array.isArray(x.quotes)?x.quotes.filter(q=>q&&typeof q==="object"&&q.t):[];
    return '<div class="course book"><p class="small" style="margin:0 44px 6px 0;text-transform:uppercase;letter-spacing:.12em;font-weight:700;font-size:11px">Article'+(x.d?" · read"+(DATE_RE.test(x.on||"")?" "+esc(MONTHS[+x.on.slice(5,7)-1].slice(0,3)+" "+(+x.on.slice(8))):""):artNow(x)?" · reading now":" · to read")+'</p>'+
      '<label class="exl" style="margin-top:0">Title<input class="field" data-in="artT" data-id="'+id+'" value="'+esc(x.t||"")+'" maxlength="200"></label>'+
      '<div class="exrow"><label class="exl">Pages (optional)<input class="field" type="number" min="0" max="99999" inputmode="numeric" data-in="artPages" data-id="'+id+'" value="'+(Math.round(+x.pages)||"")+'" placeholder="e.g. 40"></label>'+((Math.round(+x.pages)||0)>0?'<label class="exl">On page<input class="field" type="number" min="0" max="'+(Math.round(+x.pages)||99999)+'" inputmode="numeric" data-in="artPage" data-id="'+id+'" value="'+(Math.round(+x.page)||0)+'"></label>':'')+'</div>'+
      ((Math.round(+x.pages)||0)>0?'<div class="bar" style="margin-top:10px"><i style="width:'+Math.min(100,Math.round((Math.round(+x.page)||0)/(Math.round(+x.pages))*100))+'%"></i></div><div class="rd" style="margin-top:10px"><button class="btn round" data-act="artAdd" data-id="'+id+'" data-n="-1" aria-label="One page back">−</button><span class="pgl">'+(Math.round(+x.page)||0)+' of '+Math.round(+x.pages)+'</span><button class="btn round" data-act="artAdd" data-id="'+id+'" data-n="1" aria-label="One page forward">+</button><button class="btn" data-act="artAdd" data-id="'+id+'" data-n="5">+5</button></div>':'')+
      '<label class="exl">Link<input class="field" data-in="artU" data-id="'+id+'" value="'+esc(x.u||"")+'" inputmode="url" autocapitalize="off" maxlength="600" placeholder="https://"></label>'+
      '<div class="addrow" style="margin-top:12px">'+(okUrl(x.u)?'<a class="btn solid" href="'+esc(x.u)+'" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open the article</a>':'')+'<button class="btn solid" data-act="quoteOpen" data-id="'+id+'">Add a quote</button><button class="btn" data-act="artToggle" data-id="'+id+'">'+(x.d?"Not read yet":"Mark as read")+'</button>'+(x.d?'':'<button class="btn" data-act="artNow" data-id="'+id+'">'+(artNow(x)?"Back to the pile":"Reading now")+'</button>')+'<button class="btn" data-act="artDel" data-id="'+id+'">Remove</button></div>'+picBtns(id)+qBlock(id,qs)+'</div>'};
  const sh=$("#bookSheet"),opn=!!(st.bookOpen&&(artO||pick));if(sh){sh.hidden=!opn;document.documentElement.classList.toggle("lock",opn);{const oid=artO?artO.id:pick?pick.id:null,ci=opn&&oid!=null?coverOf(oid):"";$("#bookBody").innerHTML=opn?(ci?'<div class="bcv" style="background-image:url('+ci+')"></div>':'')+(artO?artRow(artO):row(pick)):""}if(opn)sh.querySelector(".bsin").style.setProperty("--bc",artO?PAL[hsh(String(artO.t||"x"))%PAL.length]:colOf(pick))}
  $("#reading").innerHTML=(bs.length||arS.length?shelf+(bs.length?'<p class="small" style="margin:0 0 12px">Tap a book to open it: pages, cover and quotes.</p>':''):'<div class="empty">Nothing on the shelf yet. Add a book you’re reading or an article.</div>')+
    '<div class="addrow" style="margin-top:0"><button class="btn solid" data-act="addOpen">+ Add a book or an article</button></div>'+
    '';
  const q1=document.querySelector("#bookBody .qrow");if(q1){q1.style.scrollBehavior="auto";if(st.qEnd){st.qLast=q1.dataset.id;st.qEnd=false}
    if(st.qLast===q1.dataset.id){q1.scrollLeft=q1.scrollWidth}else if(qKeep&&qKeep.id===q1.dataset.id)q1.scrollLeft=qKeep.x;qCount(q1);q1.style.scrollBehavior="";
    /* after a new quote the row stays on it until the reader moves the row themselves */
    q1.addEventListener("pointerdown",()=>{st.qLast=null},{once:true});q1.addEventListener("wheel",()=>{st.qLast=null},{once:true,passive:true})}
}
function rWater(){
  const core=get("core"),goal=Math.max(1,Math.min(30,Math.round(+core.waterGoal)||8)),n=Math.max(0,Math.min(60,Math.round(+dayR(TODAY).water)||0)),f=Math.min(1,n/goal);
  $("#watsum").textContent=n>=goal?"Goal reached":"";
  const a=document.activeElement;if(a&&a.closest&&a.closest("#water")&&a.tagName==="INPUT")return;
  const prev=typeof st.wf==="number"?st.wf:f;st.wf=f;
  const TOPL=46,BOTL=180,lvl=v=>BOTL-v*.93*(BOTL-TOPL),off=v=>"translateY("+lvl(v)+"px)",lit=x=>(Math.round(x*25)/100).toString();
  const BODY="M18 28 L31 192 A49 10 0 0 0 129 192 L142 28",wave=(amp)=>{let d="M-160 0";for(let x=-160;x<320;x+=80)d+=" q20 "+(-amp)+" 40 0 t40 0";return d+" L320 240 L-160 240 Z"};
  $("#water").innerHTML='<div class="glassrow"><button class="glassbtn" data-act="waterAdd" data-n="1" aria-label="Add a glass of water"><svg class="glass" viewBox="0 0 160 216" aria-hidden="true"><defs>'+
    '<linearGradient id="gTint" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--gt2,#4A3FC2)" stop-opacity=".8"/><stop offset=".5" style="stop-color:var(--gt,#6A5FE0)" stop-opacity=".66"/><stop offset="1" style="stop-color:var(--gt,#6A5FE0)" stop-opacity=".5"/></linearGradient>'+
    '<linearGradient id="gMilk" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".4" stop-color="#FAFFFF"/><stop offset=".72" stop-color="#D6FAF4"/><stop offset="1" stop-color="#A6EFE6"/></linearGradient>'+
    '<linearGradient id="gBand" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'+
    '<linearGradient id="gBase" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".5" style="stop-color:var(--gt,#6A5FE0)" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity=".6"/></linearGradient>'+
    '<clipPath id="gIn"><path d="M24 30 L36 180 A44 8 0 0 0 124 180 L136 30 Z"/></clipPath><clipPath id="gAll"><path d="'+BODY+' A62 12 0 0 0 18 28 Z"/></clipPath></defs>'+
    '<ellipse cx="80" cy="205" rx="56" ry="6" fill="#0C1024" opacity=".18"/>'+
    '<path d="'+BODY+' A62 12 0 0 0 18 28 Z" fill="url(#gTint)"/>'+
    '<g clip-path="url(#gAll)"><rect x="30" y="20" width="30" height="190" fill="url(#gBand)" transform="rotate(4.6 45 110)"/><rect x="62" y="20" width="14" height="190" fill="url(#gBand)" opacity=".4" transform="rotate(3 69 110)"/><rect x="108" y="20" width="18" height="190" fill="url(#gBand)" opacity=".55" transform="rotate(-4.6 117 110)"/></g>'+
    '<g clip-path="url(#gIn)" style="opacity:'+(n?1:0)+'"><g class="wt" data-wt style="transform:'+off(prev)+'"><path class="wv wv2" d="'+wave(7)+'" fill="#EFFFFC" opacity=".55"/><path class="wv wv1" d="'+wave(5)+'" fill="url(#gMilk)"/></g></g>'+
    '<path d="M32.5 180 A47.5 9 0 0 0 127.5 180 L129 192 A49 10 0 0 1 31 192 Z" fill="url(#gBase)"/><ellipse cx="80" cy="181" rx="45" ry="8" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/>'+
    '<ellipse cx="80" cy="28" rx="62" ry="12" style="fill:var(--gt2,#4A3FC2)" fill-opacity=".9"/>'+
    '<path d="'+BODY+'" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="9" stroke-linejoin="round"/><ellipse cx="80" cy="28" rx="62" ry="12" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="9"/>'+
    '<path d="'+BODY+'" fill="none" stroke="#fff" stroke-width="2.1" stroke-linejoin="round"/><ellipse cx="80" cy="28" rx="62" ry="12" fill="none" stroke="#fff" stroke-width="2.3"/>'+
    '<circle cx="33" cy="31" r="2.3" fill="#fff"/><circle cx="40.5" cy="27.5" r="1.5" fill="#fff"/><circle class="spark" cx="47" cy="112" r="1.7" fill="#fff"/></svg></button>'+
    '<div class="wside"><div class="big">'+n+' <small>of '+goal+' glasses</small></div><div class="wl">'+lit(n)+' of '+lit(goal)+' L</div>'+
    '<div class="wseg" aria-hidden="true">'+Array.from({length:Math.min(goal,16)},(_,k)=>'<i class="'+(k<n?"on":"")+'"></i>').join("")+'</div>'+
    '<div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn dark" data-act="waterAdd" data-n="1">+ glass</button><button class="btn" data-act="waterAdd" data-n="2">+ bottle 0.5 L</button>'+(n?'<button class="btn" data-act="waterAdd" data-n="-1">Undo</button>':'')+'</div></div></div>'+
    '<label class="mini2" for="waterGoal">Daily goal <input class="field" type="number" id="waterGoal" data-in="waterGoal" min="1" max="30" value="'+goal+'" inputmode="numeric"> glasses of 250 ml</label>';
  if(prev!==f)requestAnimationFrame(()=>requestAnimationFrame(()=>{document.querySelectorAll("#water [data-wt]").forEach(r=>{r.style.transform=off(f)});const g=$("#water .glass");if(g)g.classList.add("slosh")}));
}
const sleepMin=ds=>{const s=dayR(ds).sleep;if(!s||typeof s!=="object"||!okT(s.b)||!okT(s.w))return null;return(mins(s.w)-mins(s.b)+1440)%1440||null};
const hm=m=>Math.floor(m/60)+" h "+pad(m%60)+" min";
function rSleep(){
  const core=get("core"),goal=Math.max(4,Math.min(12,+core.sleepGoal||8)),s=dayR(TODAY).sleep||{},m=sleepMin(TODAY),ws=weekStart(clamp(TODAY));
  let sum=0,cnt=0,wk='<div class="ew">';
  for(let i=0;i<7;i++){const ds=addDays(ws,i),d=parse(ds),v=sleepMin(ds);if(v!=null){sum+=v;cnt++}
    wk+='<button data-act="day" data-d="'+ds+'" class="'+(v==null?"none ":"")+(ds===TODAY?"now":"")+'" aria-label="'+DOW[d.getDay()]+", "+(v==null?"not logged":hm(v))+'"><b>'+DOW[d.getDay()].slice(0,3)+'</b><span class="bat"><span class="cell"><i style="height:'+(v==null?0:Math.max(6,Math.min(100,v/(goal*60)*100)))+'%"></i></span></span><span>'+(v==null?"–":(Math.round(v/6)/10))+'</span></button>'}
  $("#slsum").textContent=cnt?"Average "+(Math.round(sum/cnt/6)/10)+" h":"";
  const out='<div class="slbig">'+(m==null?'– <small>last night</small>':hm(m)+' <small>'+(m>=goal*60?"goal reached":"goal "+goal+" h")+'</small>')+'</div><p class="sub">This week, hours</p>'+wk+'</div>';
  const a=document.activeElement;if(a&&a.closest&&a.closest("#sleep")&&a.tagName==="INPUT"&&$("#slOut")){$("#slOut").innerHTML=out;return}
  $("#sleep").innerHTML='<div class="slrow"><label for="slB">Fell asleep<input class="field" type="time" id="slB" data-in="sleepT" data-k="b" value="'+(okT(s.b)?s.b:"")+'"></label><label for="slW">Woke up<input class="field" type="time" id="slW" data-in="sleepT" data-k="w" value="'+(okT(s.w)?s.w:"")+'"></label></div>'+
    '<div id="slOut">'+out+'</div>'+
    '<label class="mini2" for="sleepGoal">Goal <input class="field" type="number" id="sleepGoal" data-in="sleepGoal" min="4" max="12" step="0.5" value="'+goal+'" inputmode="decimal"> hours a night</label>';
}
function rWeek(){
  const days=weekDays(),a=parse(days[0]),b=parse(days[6]),c=cyc();
  const wr=esc(MONTHS[a.getMonth()].slice(0,3)+" "+a.getDate()+" – "+(a.getMonth()!==b.getMonth()?MONTHS[b.getMonth()].slice(0,3)+" ":"")+b.getDate()),wb='</h1><button class="btn round" data-act="wprev" aria-label="Previous week">‹</button>'+(st.week!==weekStart(clamp(TODAY))?'<button class="btn" data-act="wtoday">This week</button>':'')+'<button class="btn round" data-act="wnext" aria-label="Next week">›</button>';
  rMeals(days);
  $("#weekhead").innerHTML='<h1><span>Week</span>'+wr+wb;$("#habhead").innerHTML='<h1><span>Habits</span>'+wr+wb;
  const hm=Array.isArray(get("core").meds)&&get("core").meds.length>0;$("#habmeds").hidden=!hm;$("#habmedsin").innerHTML=hm?medRows(TODAY,false,"h"):"";
  rBucket(a.getMonth());
  rRead(days);
  {const hrs=WVIEW==="hours";$("#weekTitle").textContent=hrs?"This week by the hour":"This week's focus";$("#weekfocus").hidden=hrs;$("#weekgrid").hidden=!hrs;
   $("#wseg").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.v===WVIEW));drawWG(days)}
  $("#weekfocus").innerHTML=days.map(ds=>{const d=parse(ds),day=dayR(ds),p=phaseOf(ds,c);
    return '<div class="day'+(ds===TODAY?" now":"")+'" style="'+(p?"border-top-color:"+PH[p.key].color+";border-left-color:"+PH[p.key].color:"")+'"><div class="top"><div><div class="dn">'+DOW[d.getDay()].slice(0,3)+'</div><button class="dd" data-act="day" data-d="'+ds+'" aria-label="Open '+niceDate(ds)+'">'+d.getDate()+'</button></div>'+
      '<input type="checkbox" class="check" id="fd'+ds+'" data-act="focusDone" data-d="'+ds+'" aria-label="Focus done"'+(day.focusDone?" checked":"")+'></div>'+
      '<textarea id="ff'+ds+'" data-in="focus" data-d="'+ds+'" class="'+(day.focusDone?"done":"")+'" placeholder="set a focus…" rows="2">'+esc(day.focus||"")+'</textarea>'+eventsOn(ds).map(e=>'<div class="wev"><b>'+esc(e.time)+'</b> '+esc(e.title)+'</div>').join("")+(p?'<div class="ph">'+PH[p.key].name+'</div>':'')+'</div>'}).join("");
  const core=get("core");
  ["daily","sport"].forEach(g=>{
    const hs=(core.habits||[]).filter(x=>x.group===g);let total=0;
    let h=hs.length?'<table class="hab"><thead><tr>'+days.map(ds=>'<th class="'+(ds===TODAY?"t":"")+'">'+DOW[parse(ds).getDay()][0]+'<b>'+parse(ds).getDate()+'</b></th>').join("")+'<th></th></tr></thead><tbody>'+
      hs.map(x=>'<tr><td class="n" colspan="7"><input class="line" id="hn'+x.id+'" data-in="habitName" data-id="'+x.id+'" value="'+esc(x.name)+'" aria-label="Habit name"></td><td class="d"><button class="x" data-act="habitDel" data-id="'+x.id+'" aria-label="Delete habit">×</button></td></tr><tr class="dots">'+days.map(ds=>{const on=!!((dayR(ds).habits||{})[x.id]);if(on)total++;return '<td><button class="dot'+(on?" on":"")+'" data-act="habit" data-id="'+x.id+'" data-d="'+ds+'" aria-pressed="'+on+'" aria-label="'+esc(x.name)+", "+niceDate(ds)+'"></button></td>'}).join("")+'<td></td></tr>').join("")+'</tbody></table>'
      :'<div class="empty">Nothing here yet. Add the first one below.</div>';
    h+='<form class="addrow" data-form="habit" data-group="'+g+'"><input class="field" id="hnew'+g+'" name="name" placeholder="'+(g==="sport"?"+ add a workout, e.g. Swimming":"+ add a habit")+'" autocomplete="off"><button class="btn">Add</button></form>';
    if(!core._t)h+='<p class="small muted" style="margin:10px 0 0">These are examples. Rename them or delete what doesn’t fit.</p>';
    $("#hab-"+g).innerHTML=h;
    $(g==="sport"?"#sportsum":"#habsum").textContent=g==="sport"?total+(total===1?" session":" sessions")+" this week":total+" of "+hs.length*7+" ticks";
  });
}

function rBucket(m){
  const se=season(m),core=get("core"),list=(core.bucket&&core.bucket[se])||[];
  $("#bucketTitle").textContent=se+" bucket list";
  $("#bucket").innerHTML=(list.length?list.map(x=>'<div class="row"><input type="checkbox" class="check" id="bk'+x.id+'" data-act="bkDone" data-id="'+x.id+'" data-s="'+se+'" aria-label="Done"'+(x.d?" checked":"")+'><span class="'+(x.d?"done":"")+'" style="flex:1;overflow-wrap:anywhere">'+esc(x.t)+'</span><button class="x" data-act="bkDel" data-id="'+x.id+'" data-s="'+se+'" aria-label="Remove">×</button></div>').join(""):'<div class="empty">What do you want from this '+se.toLowerCase()+'? Small things count.</div>')+
    '<form class="addrow" data-form="bucket" data-s="'+se+'"><input class="field" id="bkNew" name="t" placeholder="+ add a wish" autocomplete="off"><button class="btn">Add</button></form>';
}
/* ---------- render: month ---------- */
function season(m){return m===11||m<2?"Winter":m<5?"Spring":m<8?"Summer":"Autumn"}
/* what a day holds, as short lines inside its square (wide screens only; phones keep the marks) */
function calLabels(ds,hw,wd){const L=[];
  exList().forEach(x=>{if(x&&x.date===ds&&String(x.name||"").trim())L.push(["x",x.name])});
  if(wsHas("study"))hw.forEach(x=>{if(x.due===ds&&!closed(x))L.push(["h",x.title])});
  if(wsHas("work"))wd.forEach(x=>{if(x.due===ds&&!x.done)L.push(["w",x.title])});
  const b=dayBlocks(ds);b.all.forEach(e=>L.push(["e",e.title]));b.blocks.slice().sort((x,y)=>x.a-y.a).forEach(x=>L.push([x.k==="un"?"s":"e",x.t]));
  if(!L.length)return"";return '<span class="cls">'+L.slice(0,2).map(x=>'<span class="cl '+x[0]+'">'+esc(x[1])+'</span>').join("")+(L.length>2?'<span class="cl more">+'+(L.length-2)+' more</span>':'')+'</span>'}
function rMonth(){
  const y=+st.month.slice(0,4),m=+st.month.slice(5)-1,first=new Date(y,m,1),n=new Date(y,m+1,0).getDate(),c=cyc();
  $("#monthhead").innerHTML='<h1><span>'+y+'</span>'+MONTHS[m]+'</h1><button class="btn round" data-act="mprev" aria-label="Previous month"'+(st.month<=MIN.slice(0,7)?" disabled":"")+'>‹</button><button class="btn round" data-act="mnext" aria-label="Next month"'+(st.month>=MAX.slice(0,7)?" disabled":"")+'>›</button>';
  const hw=get("hw").items,wd=wItems("dl");let h=DOW.map(x=>'<div class="w">'+x[0]+'</div>').join("");
  for(let i=0;i<first.getDay();i++)h+="<span></span>";
  for(let d=1;d<=n;d++){const ds=st.month+"-"+pad(d),p=phaseOf(ds,c),day=dayR(ds);
    const evs=eventsOn(ds),hasStudy=evs.some(e=>/^(uni|university|classes|study)$/i.test(e.cal)),hasEv=evs.some(e=>!/^(uni|university|classes|study|assignments|homework)$/i.test(e.cal)),hasHw=(wsHas("study")&&hw.some(x=>x.due===ds&&!closed(x)))||evs.some(e=>/^(assignments|homework)$/i.test(e.cal)),hasWk=wsHas("work")&&wd.some(x=>x.due===ds&&!x.done),hasPlan=!!(day.focus||(day.todo&&day.todo.length)||(day.top&&day.top.some(t=>t&&t.t))||(day.sched&&Object.keys(day.sched).some(k=>day.sched[k])));
    h+='<button data-act="day" data-d="'+ds+'" class="'+(ds===TODAY?"t":"")+(p?" ph ph-"+p.key:"")+'" style="'+(p?"--pc:"+PH[p.key].color+";background:"+PH[p.key].color+";color:"+PH[p.key].fg:"")+'" aria-label="'+MONTHS[m]+" "+d+(p?", "+PH[p.key].name:"")+(hasHw?", homework due":"")+(hasStudy?", classes":"")+'">'+d+'<span class="dots">'+(hasHw?'<i></i>':"")+(hasWk?'<i class="w"></i>':"")+(hasStudy?'<i class="s"></i>':"")+(hasPlan||hasEv?'<i class="p"></i>':"")+'</span>'+calLabels(ds,hw,wd)+'</button>'}
  h='<div class="cal">'+h+'</div><div class="legend"><span><i class="k"></i>Homework due</span>'+(wsHas("work")?'<span><i class="k w"></i>Work deadline</span>':'')+'<span><i class="k s"></i>Study</span><span><i class="k p"></i>Something planned</span><span><i class="sw" style="background:none;outline:2px solid var(--mango);outline-offset:1px;border:0"></i>Today</span>'+
    (c.starts.length?Object.keys(PH).map(k=>'<span><i class="sw" style="background:'+PH[k].color+'"></i>'+PH[k].name+'</span>').join(""):'<span>Log a period in Body to colour cycle phases</span>')+'</div>';
  $("#cal").innerHTML=h;
}

/* ---------- render: study ---------- */
let OPENC={};try{const o=JSON.parse(localStorage.getItem(LS+"uiCourses")||"{}");if(o&&typeof o==="object")OPENC=o}catch(e){}
const wsMode=()=>{const m=get("core").ws;return["work","study","both","none"].indexOf(m)>=0?m:null};
const wsHas=k=>{const m=wsMode();return m===k||m==="both"||(k==="study"&&m===null)};
const wItems=k=>{const w=get("work");if(!Array.isArray(w[k]))w[k]=[];return w[k].filter(x=>x&&typeof x==="object")};
function applyTheme(){const c0=get("core").theme,t=c0==="glass"||c0==="dark"||c0==="aura"||c0==="auralight"?c0:"colour";document.documentElement.dataset.theme=t;try{localStorage.setItem(LS+"uiTheme",t)}catch(e){}
  document.querySelectorAll(".themes button[data-act=theme]").forEach(b=>b.classList.toggle("on",b.dataset.v===t));
  const sc1=get("core").scene,sc0=SCENES[sc1]?sc1:"pond";document.querySelectorAll("[data-act=scene]").forEach(b=>b.classList.toggle("on",b.dataset.v===sc0))}
const NAVIC='<svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5c-2-1.4-4.6-1.8-8-1.5v13c3.4-.3 6 .1 8 1.5 2-1.4 4.6-1.8 8-1.5V5c-3.4-.3-6 .1-8 1.5Z"/><path d="M12 6.5v13"/></svg>';
function wsNav(){
  const m=wsMode(),here=(location.hash||"")==="#study",a=$("#navWs");
  a.innerHTML=NAVIC+'<b>'+(m==="both"?'<span class="lg">Work &amp; Study</span><span class="sm">Work</span>':m==="work"?"Work":m==="study"?"Study":'<span class="lg">Work / Study</span><span class="sm">Work</span>')+'</b>';
  a.hidden=m==="none"&&!here;
}
let FIN={};
let HWSORT="course";try{if(localStorage.getItem(LS+"uiHw")==="date")HWSORT="date"}catch(e){}
/* open items under a heading per group, groups in the order of their nearest deadline */
function byGroup(a,grp,row){const gs=[],by={};a.forEach(x=>{const n=String(grp(x)||"").trim(),k=n.toLowerCase();if(!by[k])gs.push(by[k]={n:n,items:[]});by[k].items.push(x)});
  return gs.map(g=>'<section class="hwgrp"><h3>'+esc(g.n||"No course")+'<span>'+g.items.length+(g.items.length===1?" task":" tasks")+'</span></h3>'+g.items.map(row).join("")+'</section>').join("")}
/* date and time of a deadline: shown as plain fields once set, and as "+ date" / "+ time" while empty (phones draw an empty date field as nothing at all) */
function whenCtl(w,id,due,time){const D=w==="hw"?["hd","hwDue","ht","hwTime"]:["wq","wdDue","wt","wdTime"],i=esc(String(id)),hasD=DATE_RE.test(due||""),hasT=okT(time),
    di='<input type="date" class="tm dt" id="'+D[0]+i+'" data-in="'+D[1]+'" data-id="'+i+'" value="'+(hasD?due:"")+'" min="'+MIN+'" aria-label="Deadline date">',ti='<input type="time" class="tm" id="'+D[2]+i+'" data-in="'+D[3]+'" data-id="'+i+'" value="'+(hasT?time:"")+'" aria-label="Deadline time">';
  return (hasD?di:'<label class="addt">+ date'+di+'</label>')+' '+(hasD?(hasT?ti:'<label class="addt">+ time'+ti+'</label>'):"")}
function finList(k,list,isFin,row,grp){const a=list.filter(x=>!isFin(x)),b=list.filter(isFin),w=k==="hw"?"Submitted":"Done";
  return (a.length?(grp?byGroup(a,grp,row):a.map(row).join("")):'<div class="empty">Nothing open right now.</div>')+(b.length?'<button class="fintg" data-act="finTg" data-k="'+k+'" aria-expanded="'+(FIN[k]?"true":"false")+'"><span>'+w+' · '+b.length+'</span><i>'+(FIN[k]?"hide":"show")+'</i></button>'+(FIN[k]?'<div class="finbox">'+b.map(row).join("")+'</div>':''):'')}
function rWork(){
  const m=wsMode(),ask=m===null||m==="none"||!!st.wsAsk;wsNav();
  $("#wshead").innerHTML='<h1><span>'+(ask?"Deadlines, tasks, grades":m==="work"?"Deadlines, tasks, ideas":m==="study"?"Semester":"Deadlines, tasks, grades")+'</span>'+(ask?"Work / Study":m==="both"?"Work &amp; Study":m==="work"?"Work":"Study")+'</h1>';
  $("#wsAsk").hidden=!ask;$("#wsWork").hidden=ask||!(m==="work"||m==="both");$("#wsStudy").hidden=ask||!(m==="study"||m==="both");
  if(ask||!(m==="work"||m==="both"))return;
  const a=document.activeElement;if(a&&a.dataset&&/^(wtText|wdDue|wdTime)$/.test(a.dataset.in||""))return;
  const dl=wItems("dl").slice().sort((x,y)=>(!!x.done-!!y.done)||((x.due||"9")+(okT(x.time)?x.time:"99")).localeCompare((y.due||"9")+(okT(y.time)?y.time:"99")));
  const open=dl.filter(x=>!x.done),late=open.filter(x=>x.due&&x.due<TODAY).length;
  $("#wdsum").textContent=open.length+" open"+(late?" · "+late+" overdue":"");
  $("#wdl").innerHTML='<form class="addrow" data-form="wd" style="margin:0 0 8px"><input class="field" id="wdTitle" name="title" placeholder="What is due" autocomplete="off" required><input class="field" id="wdProj" name="proj" placeholder="Project" autocomplete="off"><input class="field" id="wdDue" name="due" type="date" aria-label="Deadline date" min="'+MIN+'"><label class="tlab" for="wdTime">at<input class="field" id="wdTime" name="time" type="time" aria-label="Deadline time, optional"></label><button class="btn solid">Add</button></form>'+
    (dl.length?finList("wd",dl,x=>!!x.done,x=>{let lab="No deadline",cls="";const id=esc(String(x.id));
      if(x.due){const n=diffDays(x.due,TODAY),nowT=pad(new Date().getHours())+":"+pad(new Date().getMinutes()),past=n===0&&okT(x.time)&&x.time<nowT;lab=n<0?"Overdue "+(-n)+(n===-1?" day":" days"):past?"Overdue":"Due "+inDays(n);cls=n<0||past?" late":n<=3?" soon":""}
      if(x.done){lab="Done";cls=""}
      return '<div class="hwrow"><div class="tx'+(x.done?" done":"")+'">'+(x.done?'<b>'+esc(x.title)+'</b>':'<input class="line hwt" id="wx'+id+'" data-in="wdTitle" data-id="'+id+'" value="'+esc(x.title)+'" maxlength="200" aria-label="Deadline">')+'<span class="small muted">'+(x.done?esc(x.proj||""):'<input class="tm hwc" id="wp'+id+'" data-in="wdProj" data-id="'+id+'" value="'+esc(x.proj||"")+'" placeholder="project" maxlength="60" autocomplete="off" aria-label="Project"> ')+(!x.done?whenCtl("wd",id,x.due,x.time):"")+'</span></div><span class="chip due'+cls+'">'+lab+'</span>'+(GC.mcp&&x.due&&!x.done?'<button class="cb" data-act="wdCal" data-id="'+id+'"'+(x.gc?' disabled aria-label="Already sent to Google">'+(GC.tasks?"✓ task":"✓ cal"):' aria-label="Send deadline to Google">'+(GC.tasks?"+ task":"+ cal"))+'</button>':'')+'<button class="x" data-act="wdDel" data-id="'+id+'" aria-label="Delete">×</button><div class="hwchk"><label for="wd'+id+'"><input type="checkbox" class="check" id="wd'+id+'" data-act="wdDone" data-id="'+id+'"'+(x.done?" checked":"")+'>Done</label></div></div>'})
    :'<div class="empty">No work deadlines yet. Add one and it will show up on the day it’s due and in the month view.</div>');
  const ts=wItems("tasks");
  $("#wtsum").textContent=ts.length?ts.filter(x=>x.d).length+" of "+ts.length+" done":"";
  $("#wtasks").innerHTML=(ts.length?finList("wt",ts,t=>!!t.d,t=>{const id=esc(String(t.id));return '<div class="row"><input type="checkbox" class="check" id="wc'+id+'" data-act="wtDone" data-id="'+id+'" aria-label="Done"'+(t.d?" checked":"")+'><input class="line'+(t.d?" done":"")+'" id="wx'+id+'" data-in="wtText" data-id="'+id+'" value="'+esc(t.t||"")+'"><button class="x" data-act="wtDel" data-id="'+id+'" aria-label="Delete task">×</button></div>'}):"")+
    '<form class="addrow" data-form="wtask"><input class="field" id="wtNew" name="t" placeholder="+ add a task" autocomplete="off"><button class="btn">Add</button></form>';
  const is=wItems("ideas");
  $("#wideas").innerHTML=is.map(x=>'<div class="irow"><span>'+esc(x.t||"")+'</span><button class="x" data-act="wiDel" data-id="'+esc(String(x.id))+'" aria-label="Delete idea">×</button></div>').join("")+
    '<form class="addrow" data-form="widea"><input class="field" id="wiNew" name="t" placeholder="+ jot down an idea" maxlength="300" autocomplete="off"><button class="btn">Add</button></form>';
}
function rStudy(){
  rWork();
  const hw=get("hw").items.slice().sort((a,b)=>(closed(a)-closed(b))||((a.due||"9")+(okT(a.time)?a.time:"99")).localeCompare((b.due||"9")+(okT(b.time)?b.time:"99")));
  const open=hw.filter(x=>!closed(x)),late=open.filter(x=>x.due&&x.due<TODAY).length;
  $("#hwsum").textContent=open.length+" open"+(late?" · "+late+" overdue":"");
  $("#hw").innerHTML='<form class="addrow" data-form="hw" style="margin:0 0 8px"><input class="field" id="hwTitle" name="title" placeholder="Assignment" autocomplete="off" required><input class="field" id="hwCourse" name="course" placeholder="Course" autocomplete="off"><input class="field" id="hwDue" name="due" type="date" aria-label="Deadline date" min="'+MIN+'"><label class="tlab" for="hwTime">at<input class="field" id="hwTime" name="time" type="time" aria-label="Deadline time, optional"></label><button class="btn solid">Add</button></form>'+
    (open.length>1?'<div class="chips" style="margin:0 0 6px" role="group" aria-label="Order of the list"><span class="small" style="align-self:center">Sort by</span>'+[["course","Course"],["date","Deadline"]].map(x=>'<button class="tg'+(HWSORT===x[0]?" on":"")+'" data-act="hwSort" data-v="'+x[0]+'" aria-pressed="'+(HWSORT===x[0])+'">'+x[1]+'</button>').join("")+'</div>':'')+
    (hw.length?finList("hw",hw,closed,x=>{let lab="No deadline",cls="";
      if(x.due){const n=diffDays(x.due,TODAY);const nowT=pad(new Date().getHours())+":"+pad(new Date().getMinutes()),past=n===0&&okT(x.time)&&x.time<nowT;lab=n<0?"Overdue "+(-n)+(n===-1?" day":" days"):past?"Overdue":"Due "+inDays(n);cls=n<0||past?" late":n<=3?" soon":"";if(closed(x)){lab="Submitted";cls=""}else if(x.done)lab="Done · "+lab.replace(/^Due /,"submit ")}else if(closed(x))lab="Submitted";
      const cl=closed(x);
      return '<div class="hwrow"><div class="tx'+(cl?" done":"")+'">'+(cl?'<b>'+esc(x.title)+'</b>':'<input class="line hwt" id="hx'+x.id+'" data-in="hwTitle" data-id="'+x.id+'" value="'+esc(x.title)+'" maxlength="200" aria-label="Homework">')+'<span class="small muted">'+(cl?'<span class="crs">'+esc(x.course||"")+'</span>':'<input class="tm hwc" id="hc'+x.id+'" data-ch="hwCourse" data-id="'+x.id+'" value="'+esc(x.course||"")+'" list="courses" placeholder="course" maxlength="60" autocomplete="off" aria-label="Course"> ')+(!cl?whenCtl("hw",x.id,x.due,x.time):"")+'</span></div><span class="chip due'+cls+'">'+lab+'</span><button class="cb" data-act="hwOpen" data-id="'+x.id+'" aria-label="Open details">'+((x.note?1:0)+(Array.isArray(x.links)?x.links.length:0)+(Array.isArray(x.steps)?x.steps.length:0)?"details · "+((x.note?1:0)+(Array.isArray(x.links)?x.links.length:0)+(Array.isArray(x.steps)?x.steps.length:0)):"details")+'</button>'+(GC.mcp&&x.due&&!cl?'<button class="cb" data-act="hwCal" data-id="'+x.id+'"'+(x.gc?' disabled aria-label="Already sent to Google">'+(GC.tasks?"✓ task":"✓ cal"):' aria-label="Send deadline to Google">'+(GC.tasks?"+ task":"+ cal"))+'</button>':'')+'<button class="x" data-act="hwDel" data-id="'+x.id+'" aria-label="Delete">×</button><div class="hwchk"><label for="hw'+x.id+'"><input type="checkbox" class="check" id="hw'+x.id+'" data-act="hwDone" data-id="'+x.id+'"'+(x.done||cl?" checked":"")+'>Done</label><label for="hs'+x.id+'"><input type="checkbox" class="check" id="hs'+x.id+'" data-act="hwSub" data-id="'+x.id+'"'+(cl?" checked":"")+'>Submitted</label></div></div>'},HWSORT==="course"?x=>x.course:null)
    :'<div class="empty">No homework logged. Add an assignment with its deadline and it will show up on the calendar and on the day it’s due.</div>');
  const gr=get("grades").items,by={};gr.forEach(x=>{(by[x.course]=by[x.course]||[]).push(x)});
  const avg=list=>{const w=list.every(x=>x.weight>0);let s=0,t=0;list.forEach(x=>{const k=w?+x.weight||0:1;s+=(+x.score||0)*k;t+=k});return{v:t?s/t:0,w:w,cover:w?t:null}};
  const names=Object.keys(by).sort();
  $("#grsum").textContent=names.length?"Average "+(names.reduce((s,n)=>s+avg(by[n]).v,0)/names.length).toFixed(1):"";
  $("#grades").innerHTML='<form class="addrow" data-form="grade" style="margin:0 0 4px"><input class="field" id="grCourse" name="course" placeholder="Course" autocomplete="off" required list="courses"><input class="field" id="grTitle" name="title" placeholder="Exam, quiz, paper" autocomplete="off"><input class="field" id="grScore" name="score" type="number" min="0" max="100" step="0.1" placeholder="Grade 0–100" required style="flex:1 1 90px"><input class="field" id="grWeight" name="weight" type="number" min="0" max="100" step="1" placeholder="Weight %" style="flex:1 1 90px"><button class="btn solid">Add</button></form><datalist id="courses">'+names.map(n=>'<option value="'+esc(n)+'">').join("")+'</datalist>'+
    (names.length?names.map((n,ci)=>{const a=avg(by[n]),cs=(get("grades").courses||{})[n]||{},we=Math.max(0,Math.min(100,+cs.exam||0)),tg=Math.max(1,Math.min(100,+cs.target||90)),open=!!OPENC[n],f=x=>(Math.round(x*10)/10).toString();
      let line="",notes=[];
      if(we>0){const rest=100-we,nd=(100*tg-rest*a.v)/we,best=(rest*a.v+we*100)/100,worst=rest*a.v/100;
        line=nd>100?'<b>'+tg+' is out of reach</b>, '+f(best)+' at most':nd<=0?'<b>Already at '+tg+'</b> whatever the final':'<b>Need '+f(nd)+' on the final</b> for '+tg;
        notes.push(nd>100?"Even 100 on the test finishes the course at "+f(best)+".":nd<=0?"Any result on the test keeps the course at "+f(worst)+" or higher.":"A perfect 100 would give "+f(best)+".");
        if(a.w&&a.cover+we>100)notes.push("The weights add up to more than 100%, so check them.");
        else if(a.w&&a.cover+we<100)notes.push((100-a.cover-we)+"% of the course is not graded yet; this assumes it goes like your average so far.");
        else if(!a.w)notes.push("Counts your current average as the other "+rest+"% of the course.")}
      notes.push(a.w?"Weighted average, "+a.cover+"% of the course graded so far.":"Simple average. Add a weight to every grade for a weighted one.");
      return '<div class="course'+(open?" open":"")+'"><button class="chead" data-act="grOpen" data-c="'+esc(n)+'" aria-expanded="'+open+'"><span class="cn">'+esc(n)+'</span><span class="num">'+a.v.toFixed(1)+'</span><span class="chev" aria-hidden="true"></span></button><div class="bar"><i style="width:'+Math.max(0,Math.min(100,a.v))+'%"></i></div>'+
        (line?'<p class="needline">'+line+'</p>':'')+
        (open?'<div class="cbody"><div class="need"><label for="gx'+ci+'">Final test weighs <input class="line num" id="gx'+ci+'" type="number" min="0" max="100" step="1" inputmode="decimal" data-in="grExam" data-c="'+esc(n)+'" value="'+(we?we:"")+'" placeholder="–">%</label><label for="gg'+ci+'">aim for <input class="line num" id="gg'+ci+'" type="number" min="1" max="100" step="1" inputmode="decimal" data-in="grTarget" data-c="'+esc(n)+'" value="'+tg+'"></label></div>'+
          '<p class="small cnotes">'+notes.map(esc).join(" ")+'</p>'+
      by[n].map(x=>'<div class="grow"><input class="line" id="gt'+x.id+'" data-in="grTitle" data-id="'+x.id+'" value="'+esc(x.title||"")+'" placeholder="Exam, quiz, paper" aria-label="What the grade is for"><label class="gw" for="gw'+x.id+'"><input class="line num" id="gw'+x.id+'" type="number" min="0" max="100" step="1" inputmode="decimal" data-in="grWeight" data-id="'+x.id+'" value="'+(+x.weight>0?esc(+x.weight):"")+'" placeholder="–" aria-label="Weight, percent">%</label><input class="line num s" id="gs'+x.id+'" type="number" min="0" max="100" step="0.1" inputmode="decimal" data-in="grScore" data-id="'+x.id+'" value="'+esc(+x.score||0)+'" aria-label="Grade"><button class="x" data-act="grDel" data-id="'+x.id+'" aria-label="Delete grade">×</button></div>').join("")+
          '<label class="crename small" for="gc'+ci+'">Course name <input class="line cname" id="gc'+ci+'" data-ch="grCourse" data-c="'+esc(n)+'" value="'+esc(n)+'"></label></div>':'')+'</div>'}).join("")
    :'<div class="empty" style="margin-top:8px">Add a grade to see each course’s running average.</div>');
}

/* ---------- render: body ---------- */
const FLOWS=[["none","None"],["spot","Spotting"],["light","Light"],["medium","Medium"],["heavy","Heavy"]];
const SYMS=[["cramps","Cramps"],["headache","Headache"],["back","Back pain"],["bloat","Bloating"],["breasts","Tender breasts"],["fatigue","Fatigue"],["nausea","Nausea"],["acne","Acne"],["cravings","Cravings"],["mood","Mood swings"],["low","Low mood"],["anxious","Anxious"],["sleep","Poor sleep"]];
const symName={};SYMS.forEach(x=>{symName[x[0]]=x[1]});
const hasFlow=f=>f==="spot"||f==="light"||f==="medium"||f==="heavy";
/* keeps the list of period starts in step with the days marked as period */
function periodMark(ds,was,now){
  if(was===now)return;const cy=get("cycle");cy.starts=(Array.isArray(cy.starts)?cy.starts:[]).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x));
  if(now){const sorted=cy.starts.slice().sort(),before=sorted.filter(x=>x<=ds&&diffDays(ds,x)<10).pop(),after=sorted.filter(x=>x>ds&&diffDays(x,ds)<=3)[0];
    if(before)return;if(after)cy.starts[cy.starts.indexOf(after)]=ds;else cy.starts.push(ds);touch("cycle")}
  else{const i=cy.starts.indexOf(ds);if(i<0)return;const nx=addDays(ds,1);if(hasFlow(dayR(nx).flow)&&cy.starts.indexOf(nx)<0)cy.starts[i]=nx;else cy.starts.splice(i,1);touch("cycle")}
}
const HEART='<svg class="hrt" viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5.5 16.2 1 12.4 1 7.4 1 3.9 3.7 1.2 7 1.2c2 0 3.8 1 5 2.6 1.2-1.6 3-2.6 5-2.6 3.3 0 6 2.7 6 6.2 0 5-4.5 8.8-11 13.6z"/></svg>';
function rBodyCal(c){
  const ym=st.bm,y=+ym.slice(0,4),m=+ym.slice(5)-1,first=new Date(y,m,1),n=new Date(y,m+1,0).getDate();
  let h='<div class="row" style="margin-bottom:10px"><button class="btn round" data-act="bmPrev" aria-label="Previous month">‹</button><b style="flex:1;text-align:center">'+MONTHS[m]+" "+y+'</b><button class="btn round" data-act="bmNext" aria-label="Next month"'+(ym>=TODAY.slice(0,7)?" disabled":"")+'>›</button></div>'+
    '<div class="chips" style="margin-bottom:12px" role="group" aria-label="What a tap marks"><span class="small" style="align-self:center">A tap marks</span>'+[["per","Period"],["sex","Sex"]].map(x=>'<button class="tg'+(st.bmode===x[0]?" on":"")+'" data-act="bmode" data-v="'+x[0]+'" aria-pressed="'+(st.bmode===x[0])+'">'+x[1]+'</button>').join("")+'</div><div class="cal bcal">'+DOW.map(x=>'<div class="w">'+x[0]+'</div>').join("");
  for(let i=0;i<first.getDay();i++)h+="<span></span>";
  for(let d=1;d<=n;d++){const ds=ym+"-"+pad(d),day=dayR(ds),per=hasFlow(day.flow),p=phaseOf(ds,c),fut=ds>TODAY,asm=!per&&p&&p.key==="men";
    h+='<button data-act="bday" data-d="'+ds+'" class="'+(per?"per ":asm?(fut||p.predicted?"pre ":"asm "):"")+(ds===TODAY?"t":"")+'"'+(fut?" disabled":"")+' aria-label="'+MONTHS[m]+" "+d+(per?", period":asm?", period expected":"")+(day.sex?", sex":"")+'">'+d+'<span class="dots">'+(day.sex?HEART:"")+'</span></button>'}
  $("#bodyCal").innerHTML=h+'</div><div class="legend"><span><i class="sw" style="background:var(--mango)"></i>Period, marked</span><span><i class="sw" style="background:none;border:2px solid var(--mango)"></i>Period, from your log</span><span><i class="sw" style="background:none;border:2px dashed var(--mango)"></i>Expected</span><span><i class="sw" style="background:none;border:2px solid var(--coffee)"></i>Today</span><span>'+HEART+'Sex</span></div><p class="small" style="margin:10px 0 0">Pick Period or Sex, then tap days to mark them. Tap again to clear. The first day of a new run of period days becomes a cycle start.</p>';
}
function medRows(ds,manage,pf){
  const core=get("core"),meds=(Array.isArray(core.meds)?core.meds:[]).slice().sort((a,b)=>((okT(a.time)?a.time:"99")+a.name).localeCompare((okT(b.time)?b.time:"99")+b.name)),tk=dayR(ds).meds||{},nowT=pad(new Date().getHours())+":"+pad(new Date().getMinutes());
  return meds.map(x=>{const on=!!tk[x.id],late=ds===TODAY&&okT(x.time)&&x.time<nowT&&!on,cid="md"+(pf||(manage?"b":"t"))+x.id;
    return '<div class="medrow"><input type="checkbox" class="check" id="'+cid+'" data-act="med" data-id="'+x.id+'" data-d="'+ds+'"'+(on?" checked":"")+'><label for="'+cid+'" class="'+(on?"done":"")+'"><b>'+esc(x.name)+'</b>'+(okT(x.time)?' <span class="small">'+fmtT(x.time)+'</span>':"")+'</label>'+(late?'<span class="chip due late">Not taken yet</span>':"")+(manage?'<button class="x" data-act="medDel" data-id="'+x.id+'" aria-label="Remove '+esc(x.name)+'">×</button>':"")+'</div>'}).join("");
}
function rMeds(){
  const meds=Array.isArray(get("core").meds)?get("core").meds:[],tk=dayR(TODAY).meds||{};
  $("#medsum").textContent=meds.length?meds.filter(x=>tk[x.id]).length+" of "+meds.length+" taken today":"";
  $("#meds").innerHTML=(meds.length?medRows(TODAY,true):'<div class="empty">Nothing here yet. Add what you take and when, and a daily checkbox appears here and on Today.</div>')+
    '<form class="addrow" data-form="med"><input class="field" id="medName" name="name" placeholder="Name, e.g. Vitamin D" autocomplete="off" required><label class="tlab" for="medTime">at<input class="field" id="medTime" name="time" type="time" aria-label="Time you take it, optional"></label><button class="btn solid">Add</button></form>';
}
/* ---------- food words: a built-in list in English, Russian and Hebrew; matching is by word, no AI ---------- */
const FG={P:"Protein",F:"Fish",L:"Legumes",D:"Dairy",V:"Vegetables",R:"Fruit",G:"Grains & starches",N:"Nuts & seeds",S:"Sweets",X:"Fried / fast food",C:"Coffee / tea",W:"Water",A:"Alcohol",U:"Sweet drinks",O:"Other"};
const FOODS=`Chicken;P;chicken|куриц|курин|курочк|цыпл|=кура|=куру|עוף|פרגית|פרגיות
Turkey;P;turkey|индейк|=הודו
Beef;P;beef|steak|говяд|стейк|ростбиф|בקר|סטייק|אנטריקוט
Pork;P;pork|bacon|=ham|свинин|бекон|ветчин|בייקון
Lamb;P;lamb|баранин|ягнят|=כבש|=טלה
Meat;P;meat|=мясо|=мяса|=мясом|мясн|котлет|фарш|тефтел|фрикадел|гуляш|бефстроган|בשר|קציצ
Sausage;P;sausage|hot dog|сосиск|колбас|сардельк|салями|salami|נקניק
Eggs;P;egg|omelet|omelette|scrambled|яйц|яичн|омлет|глазунь|ביצה|ביצים|ביצת|חביתה
Tofu;P;tofu|тофу|טופו|tempeh|темпе|seitan|сейтан
Kebab;P;kebab|кебаб|шашлык|קבב|שיפוד
Schnitzel;P,X;schnitzel|шницел|שניצל
Shawarma;P,G;shawarma|шаурм|шаверм|שווארמה|שוארמה
Burger;P,G,X;burger|hamburger|cheeseburger|бургер|гамбургер|чизбургер|המבורגר|בורגר
Protein shake;P;protein|протеин|אבקת חלבון|חלבון
Fish;F,P;fish|рыб|=דג|דגים
Salmon;F,P;salmon|trout|лосос|семг|форел|סלמון
Tuna;F,P;tuna|тунец|тунц|=טונה
Other fish;F,P;herring|mackerel|sardine|=cod|сельд|селедк|скумбри|сардин|треск|шпрот|סרדינ|דניס|מושט|אמנון|לברק
Seafood;F,P;shrimp|prawn|seafood|squid|mussel|кревет|морепрод|кальмар|мидии|мидий|שרימפס|פירות ים
Sushi;F,G;sushi|sashimi|суши|ролл|сашими|סושי
Poke;F,G,V;poke bowl|=poke|=поке|פוקה
Hummus;L;hummus|houmous|хумус|חומוס
Falafel;L,X;falafel|фалафел|פלאפל
Lentils;L;lentil|=dal|=dhal|чечевиц|עדשים
Beans;L;bean|фасол|=бобы|бобов|שעועית|לוביה
Chickpeas;L;chickpea|=нут|=нута|=нутом|גרגירי חומוס
Peas;L;=pea|=peas|горох|горош|אפונה
Soy;L;edamame|эдамаме|=soy|соев|סויה
Mujaddara;L,G;mujaddara|mujadara|маджадр|מגדרה
Cholent;P,L,G;cholent|hamin|чолнт|хамин|חמין|צולנט
Milk;D;milk|молок|=חלב
Yogurt;D;yogurt|yoghurt|kefir|йогурт|кефир|ряженк|айран|простокваш|יוגורט
Cottage cheese;P,D;cottage|творог|творож|сырник|קוטג
Cheese;D;cheese|feta|mozzarel|parmesan|halloumi|ricotta|=сыр|=сыра|=сыром|=сыры|сырок|брынз|фета|моцарел|пармезан|халуми|рикотт|גבינ|חלומי|צפתית|בולגרית
Syrniki;D,G;syrniki|сырник|запеканк
Cream & butter;D;butter|cream|sour cream|сливк|сметан|сливочн|שמנת|חמאה
Labneh;D;labneh|labaneh|лабане|לבנה
Ice cream;S,D;ice cream|gelato|морожен|גלידה
Malabi;S,D;malabi|малаби|מלבי
Salad;V;salad|салат|винегрет|оливье|tabbouleh|табуле|סלט|טאבולה
Vegetables;V;vegetable|veggie|veg|овощ|ירקות|=ירק
Tomato;V;tomato|помидор|томат|matbucha|матбух|עגבני|מטבוחה
Cucumber;V;cucumber|огур|מלפפון
Pepper;V;bell pepper|=pepper|=peppers|болгарский перец|=перец|=перца|перцы|גמבה|פלפל
Carrot;V;carrot|морков|=גזר
Cabbage & broccoli;V;cabbage|broccoli|cauliflower|kimchi|капуст|брокколи|кимчи|כרוב|ברוקולי|כרובית
Onion;V;onion|=лук|=лука|=луком|=בצל
Greens;V;spinach|kale|greens|lettuce|arugula|rocket|шпинат|зелень|руккол|листья салата|תרד|חסה|רוקט
Zucchini & eggplant;V;zucchini|courgette|eggplant|aubergine|кабач|цукини|баклажан|חציל|קישוא
Beet;V;beet|свекл|борщ|=סלק
Pumpkin;V;pumpkin|squash|тыкв|דלעת
Mushrooms;V;mushroom|гриб|шампиньон|פטריות|פטריה
Avocado;V;avocado|guacamole|авокадо|гуакамол|אבוקדו
Corn;V;=corn|кукуруз|תירס
Soup;V;soup|=суп|=супа|=супом|супчик|=щи|солянк|бульон|окрошк|minestrone|том ям|tom yum|מרק
Stew;V;stew|ratatouille|рагу|рататуй|голубц|תבשיל
Olives & pickles;V;olive|pickle|оливк|маслин|солен|квашен|זית|זיתים|חמוצים|כבוש
Shakshuka;P,V;shakshuka|шакшук|שקשוקה
Sabich;P,V,G;sabich|сабих|סביח
Fruit;R;fruit|фрукт|=פרי|פירות
Apple;R;apple|яблок|תפוח
Banana;R;banana|банан|בננה
Citrus;R;orange|tangerine|clementine|mandarin|grapefruit|lemon|апельсин|мандарин|грейпфрут|лимон|помело|תפוז|קלמנטינ|לימון|אשכולית|פומלה
Berries;R;berr|strawberr|blueberr|raspberr|ягод|клубник|малин|черник|голубик|смородин|=תות|תותים|אוכמניות|=פטל
Grapes;R;grape|виноград|ענבים
Stone fruit;R;=pear|=pears|peach|=plum|=plums|apricot|nectarine|cherry|cherries|груш|персик|=слива|=сливы|=сливу|абрикос|нектарин|вишн|черешн|=אגס|אפרסק|שזיף|משמש|דובדבן
Melon;R;melon|watermelon|арбуз|=дыня|=дыни|=дыню|אבטיח|=מלון
Tropical fruit;R;mango|pineapple|kiwi|pomegranate|persimmon|манго|ананас|киви|=гранат|хурм|מנגו|אננס|קיווי|רימון|אפרסמון
Dried fruit;R;dates|raisin|prune|финик|изюм|кураг|чернослив|сухофрукт|תמר|תמרים|צימוק
Smoothie;R;smoothie|смузи|שייק
Bread;G;bread|toast|=rye|хлеб|тост|батон|лаваш|лепешк|לחם|טוסט
Challah;G;challah|hallah|=хала|=халу|=халы|=халой|=хале|=חלה
Bun;G;=bun|bagel|baguette|roll|булк|булочк|бейгл|багет|בייגל|לחמני|באגט
Pita;G;=pita|=pitas|laffa|=пита|=питу|=питы|=пите|=питой|лафа|פיתה|פיתות|לאפה
Pasta;G;pasta|spaghetti|noodle|ramen|lasagn|pad thai|=wok|макарон|паст|спагет|лапш|рамен|лазань|=вок|פסטה|ספגטי|אטריות|לזניה|נודלס
Rice;G;rice|risotto|=рис|=риса|=рисом|=рисе|ризотто|=אורז
Plov;G,P;plov|pilaf|плов
Buckwheat;G;buckwheat|гречк|=греча|=гречу|כוסמת
Oatmeal;G;=oat|oatmeal|porridge|granola|muesli|овсян|геркулес|=каша|=кашу|=каши|=кашей|гранол|мюсли|שיבולת|דייסה|גרנולה|קוואקר
Cereal;G;cereal|cornflakes|хлопья|хлопь|קורנפלקס|דגני בוקר
Other grains;G;quinoa|bulgur|couscous|ptitim|киноа|булгур|кускус|птитим|перловк|пшен|полент|polenta|קינואה|בורגול|קוסקוס|פתיתים
Sandwich;G;sandwich|сэндвич|сендвич|бутерброд|כריך|סנדוויץ
Wrap;G;wrap|tortilla|burrito|taco|quesadilla|тортиль|буррито|бурито|=тако|кесадиль|טורטיה
Pizza;G,D;pizza|пицц|פיצה
Dumplings;G,P;dumpling|gyoza|dim sum|пельмен|вареник|=манты|хинкал|гедза|גיוזה|כיסונים|קובה|kubbeh|=кубэ
Pancakes;G;pancake|crepe|waffle|блин|оладь|вафл|פנקייק|בלינצס|וופל
Savoury pastry;G,X;burekas|bourekas|khachapuri|quiche|=pie|jachnun|malawach|бурекас|хачапур|пирожок|пирожк|пирог|=киш|джахнун|малауах|самс|чебурек|בורקס|גחנון|מלאווח|פשטידה
Croissant & pastries;G,S;croissant|danish|rugelach|cinnamon roll|круассан|слойк|ругелах|синнабон|плюшк|ватрушк|קרואסון|רוגלך|מאפה
Potato;G;sweet potato|potato|сладкий картоф|картош|картоф|=пюре|батат|драник|תפוח אדמה|תפוא|בטטה|פירה
Fries;G,X;fries|=фри|ציפס
Nuts;N;=nut|almond|walnut|cashew|pistachio|peanut|hazelnut|pecan|coconut|орех|орешк|миндал|кешью|фисташк|арахис|фундук|кокос|אגוז|שקד|קשיו|פיסטוק|בוטנים|קוקוס
Peanut butter;N;peanut butter|арахисовая паст|арахисовой паст|арахисовую паст|חמאת בוטנים
Seeds;N;seed|chia|sesame|семечк|=семена|=чиа|кунжут|גרעינים|שומשום|ציה
Tahini;N;tahini|tahina|тхин|тахин|טחינה
Chocolate;S;chocolate|nutella|шоколад|нутелл|שוקולד|נוטלה
Cake;S;cake|muffin|brownie|cupcake|=торт|=торта|=тортом|тортик|пирожн|=кекс|кексик|маффин|брауни|чизкейк|עוגה|עוגת|מאפין|בראוניז
Cookies;S;cookie|biscuit|печень|пряник|עוגי|ביסקוויט
Sweets;S;candy|sweets|dessert|=jam|honey|halva|конфет|сладост|=сладкое|мармелад|зефир|халв|десерт|варень|джем|=мед|=меда|=медом|батончик|ממתק|סוכרי|קינוח|ריבה|=דבש|חלבה|קרמבו
Donut;S,X;donut|doughnut|sufgani|пончик|суфгани|סופגני
Fried food;X;fried|deep-fried|жарен|во фритюр|מטוגן
Fast food;X;mcdonald|=kfc|fast food|nugget|макдон|фастфуд|наггетс|נאגטס|מקדונלדס
Salty snacks;X;chips|crisps|popcorn|bamba|bisli|чипс|сухарик|попкорн|бамба|במבה|ביסלי|פופקורן|צ׳יפס
Coffee;C;coffee|espresso|americano|кофе|эспрессо|американо|קפה|אספרסו
Latte;C,D;latte|cappuccino|flat white|латте|капучино|=раф|флэт|הפוך|קפוצינו|לאטה
Tea;C;=tea|matcha|=чай|=чая|=чаю|=чаем|матча|=תה|מאצה
Water;W;=water|=вода|=воды|=воду|=водой|=מים
Juice & soda;U;juice|soda|=cola|coke|lemonade|sprite|fanta|energy drink|red bull|=сок|=сока|=соком|=кола|=колу|=колы|газировк|лимонад|энергетик|מיץ|קולה|לימונדה
Alcohol;A;=wine|beer|cocktail|vodka|whisky|whiskey|champagne|prosecco|aperol|=вино|=вина|=вином|=пиво|=пива|коктейл|водк|виски|шампанск|просекко|апероль|=יין|בירה|קוקטייל`;
const HEB=/[א-ת]/,HPRE="והבלמשכ";
const foodNorm=t=>String(t==null?"":t).toLowerCase().replace(/ё/g,"е").replace(/[֑-ׇ]/g,"").replace(/['’`׳״"]/g,"").replace(/\s+/g," ");
const DICT=FOODS.split("\n").map(l=>{const p=l.split(";"),e={name:p[0],g:p[1].split(","),ph:[],ex:[],st:[]};p[2].split("|").forEach(x=>{x=foodNorm(x);if(x[0]==="=")e.ex.push(x.slice(1));else if(x.indexOf(" ")>=0||x.indexOf("-")>=0)e.ph.push(x);else if(x.length<=3)e.ex.push(x);else e.st.push(x)});return e});
function tokForms(tok){const f=[tok];if(HEB.test(tok)){if(tok.length>2&&HPRE.indexOf(tok[0])>=0){f.push(tok.slice(1));if(tok.length>3&&HPRE.indexOf(tok[1])>=0)f.push(tok.slice(2))}}return f}
function entryHit(e,toks){
  for(const t of toks){for(const f of tokForms(t)){
    for(const x of e.ex){if(f===x||f===x+"s"||(HEB.test(x)&&(f===x+"ים"||f===x+"ות")))return true}
    for(const x of e.st){if(f.indexOf(x)===0)return true}
  }}
  return false;
}
const FCACHE={};let FCN=0;
function myWords(){return(Array.isArray(get("core").foodWords)?get("core").foodWords:[]).filter(x=>x&&typeof x==="object"&&x.w)}
function foodScan(text){
  const mine=myWords(),key=mine.length+"|"+mine.map(x=>x.w+x.g).join(",")+"|"+text;if(FCACHE[key])return FCACHE[key];
  let t=" "+foodNorm(text)+" ";const items={},groups={};
  const add=(n,g)=>{items[n]=1;g.forEach(x=>{if(FG[x]&&x!=="O")groups[x]=1})};
  mine.forEach(m=>{const w=foodNorm(m.w);if(w&&t.indexOf(w)>=0)add(m.w,[m.g])});
  DICT.forEach(e=>{e.ph.forEach(p=>{if(t.indexOf(p)>=0){add(e.name,e.g);t=t.split(p).join(" ")}})});
  const toks=t.split(/[^a-zа-яא-ת0-9]+/).filter(Boolean);
  if(toks.length)DICT.forEach(e=>{if(!items[e.name]&&entryHit(e,toks))add(e.name,e.g)});
  if(++FCN>400){Object.keys(FCACHE).forEach(k=>{delete FCACHE[k]});FCN=0}
  return FCACHE[key]={items:Object.keys(items),groups:groups};
}
const DEFT={b:"08:00",l:"13:00",s:"16:00",d:"19:00"};
function foodItems(ds){const f=dayR(ds).food;if(!f||typeof f!=="object")return[];
  if(Array.isArray(f.items))return f.items.filter(x=>x&&typeof x==="object"&&typeof x.x==="string"&&x.x).map(x=>{const o={id:String(x.id).replace(/[^\w-]/g,""),t:okT(x.t)?x.t:"12:00",x:x.x,f:Array.isArray(x.f)?x.f:[]};if(typeof x.m==="string"&&x.m.length<20)o.m=x.m;return o}).sort((a,b)=>a.t.localeCompare(b.t));
  return["b","l","s","d"].filter(k=>f[k]).map(k=>({id:"old"+k,t:DEFT[k],x:String(f[k]),f:[]}))}
function foodItemsW(ds){const day=dayW(ds);day.food=day.food&&typeof day.food==="object"?day.food:{};
  if(!Array.isArray(day.food.items)){day.food.items=foodItems(ds).map(x=>({id:x.id,t:x.t,x:x.x,f:[]}));["b","l","d","s"].forEach(k=>{delete day.food[k]})}
  return day.food.items}
const MEALN=["Breakfast","Lunch","Dinner","Snack","Late snack"],mealOf=it=>it&&MEALN.indexOf(it.m)>=0?it.m:mealName(it&&it.t);
const mealName=t=>{const h=+String(t).slice(0,2);return h<4?"Late snack":h<11?"Breakfast":h<15?"Lunch":h<18?"Snack":"Dinner"};
const dayFoodText=ds=>foodItems(ds).map(x=>x.x).join(" . ");
const dayHasFood=ds=>foodItems(ds).length>0;
const feelName=k=>{const c=FEELS.filter(x=>x[0]===k)[0];if(c)return c[1];const m=myFeels().filter(x=>"c_"+x.id===k)[0];return m?m.name:null};
const feelSig=k=>k==="satisfied"||k==="energised"?null:feelName(k);
/* signals for the whole day: old day-level feelings plus a few symptoms from the tracker */
function daySignals(ds){
  const d=dayR(ds),o={},fl=d.food&&Array.isArray(d.food.feel)?d.food.feel:[],sy=Array.isArray(d.sym)?d.sym:[];
  fl.forEach(k=>{const n=feelSig(k);if(n)o[n]=1});
  if(sy.indexOf("bloat")>=0)o.Bloated=1;if(sy.indexOf("nausea")>=0)o.Queasy=1;if(sy.indexOf("acne")>=0)o.Acne=1;if(sy.indexOf("headache")>=0)o.Headache=1;
  return Object.keys(o);
}
function foodPatterns(){
  const days=[];for(let i=0;i<90;i++){const ds=addDays(TODAY,-i);if(dayHasFood(ds))days.push(ds)}
  const eaten={},sig={},hit={};
  days.forEach(ds=>{const all={},ds_sig={},pairs={};
    foodItems(ds).forEach(it=>{const fs=foodScan(it.x).items;fs.forEach(n=>{all[n]=1});it.f.forEach(k=>{const nm=feelSig(k);if(!nm)return;ds_sig[nm]=1;fs.forEach(n=>{pairs[nm+"\u0001"+n]=1})})});
    const s=daySignals(ds);if(daySignals(addDays(ds,1)).indexOf("Acne")>=0&&s.indexOf("Acne")<0)s.push("Acne");
    s.forEach(k=>{ds_sig[k]=1;Object.keys(all).forEach(n=>{pairs[k+"\u0001"+n]=1})});
    Object.keys(all).forEach(n=>{eaten[n]=(eaten[n]||0)+1});Object.keys(ds_sig).forEach(k=>{sig[k]=(sig[k]||0)+1});Object.keys(pairs).forEach(id=>{hit[id]=(hit[id]||0)+1})});
  const out={};
  Object.keys(sig).forEach(k=>{if(sig[k]<2)return;const base=sig[k]/days.length,rows=[];
    Object.keys(eaten).forEach(n=>{const w=hit[k+"\u0001"+n]||0;if(w>=2&&w/eaten[n]>=Math.max(.5,base+.15))rows.push({n:n,w:w,t:eaten[n]})});
    rows.sort((a,b)=>b.w/b.t-a.w/a.t||b.w-a.w);if(rows.length)out[k]={days:sig[k],rows:rows.slice(0,4)}});
  return{logged:days.length,sig:out};
}
function foodTips(ds,scan,pat){
  const g=scan.groups,tips=[],its=foodItems(ds);
  if(scan.items.length){
    if(!g.V)tips.push("No vegetables yet. A salad or some cut veg with the next meal would round the day out.");
    if(!(g.P||g.F||g.L))tips.push("Not much protein yet. Eggs, chicken, fish, tofu, lentils or hummus are easy adds.");
    if(!g.R)tips.push("No fruit yet. A piece of fruit works well as a snack.");
    if(!its.some(x=>x.t<"11:00")&&(ds<TODAY||new Date().getHours()>=12))tips.push("Nothing logged before 11. If you skipped breakfast, something small with protein can steady the morning.");
    if(!tips.length&&g.G)tips.push("Nice spread: protein, vegetables, fruit and grains are all there.");
  }
  return tips;
}
function foodSummary(ds){
  if(!dayHasFood(ds))return '<p class="small" style="margin:10px 0 0">Add what you ate, then tap how it sat. The planner shows what the day is missing and, over time, which foods keep coming with the same feeling.</p>';
  const scan=foodScan(dayFoodText(ds)),g=scan.groups,pat=foodPatterns();
  const core=[["Protein",g.P||g.F||g.L],["Vegetables",g.V],["Fruit",g.R],["Grains",g.G],["Dairy",g.D]];
  let h='<p class="sub" style="margin-top:12px">Today so far</p><div class="chips">'+core.map(x=>'<span class="fgc'+(x[1]?" on":"")+'">'+(x[1]?'':'no ')+x[0]+'</span>').join("")+'</div>';
  const seen=[];scan.items.forEach(n=>{Object.keys(pat.sig).forEach(k=>{const r=pat.sig[k].rows.filter(x=>x.n===n)[0];if(r)seen.push(esc(n)+" → "+esc(k)+", "+r.w+" of "+r.t+" times")})});
  if(seen.length)h+='<div class="tip2"><b>Noticed</b>'+seen.slice(0,2).join("<br>")+'</div>';
  const tips=foodTips(ds,scan,pat);
  if(tips.length)h+='<div class="tip2"><b>Tip for today</b>'+esc(tips[0])+'</div>';
  return h;
}
function foodMore(ds){
  let h="";const pat=foodPatterns();
  const wk=[];for(let i=0;i<7;i++){const d=addDays(ds,-i);if(dayHasFood(d))wk.push(foodScan(dayFoodText(d)).groups)}
  if(wk.length>=2){
    const cnt=k=>wk.filter(x=>k.split("").some(c=>x[c])).length,rows=[["Protein","PFL"],["Vegetables","V"],["Fruit","R"],["Fish","F"],["Legumes","L"]];
    h+='<p class="sub">Last 7 days · '+wk.length+' logged</p>'+rows.map(r=>{const n=cnt(r[1]);return '<div class="fgrow"><span>'+r[0]+'</span><span class="bar"><i style="width:'+Math.round(n/wk.length*100)+'%"></i></span><b>'+n+'/'+wk.length+'</b></div>'}).join("");
  }
  const ks=Object.keys(pat.sig);
  h+='<p class="sub">Food and how you felt</p>'+(ks.length?ks.map(k=>'<div class="fpat"><b>'+esc(k)+'</b> <span class="small">· '+pat.sig[k].days+' days</span><div class="small">Often with '+pat.sig[k].rows.map(r=>esc(r.n)+" ("+r.w+" of "+r.t+")").join(", ")+'.</div></div>').join("")
    :'<p class="small" style="margin:0">Nothing stands out yet. Once a food has come with the same feeling at least twice it will be listed here.</p>');
  const mf=myFeels();
  if(mf.length)h+='<p class="sub">Your own feelings</p><div class="chips">'+mf.map(x=>'<span class="tgw"><span class="fgc">'+esc(x.name)+'</span><button class="x" data-act="feelDel" data-id="'+x.id+'" aria-label="Remove '+esc(x.name)+' from the list">×</button></span>').join("")+'</div>';
  const mine=myWords();
  h+='<p class="sub">Teach it your own words</p>'+(mine.length?'<div class="chips" style="margin-bottom:8px">'+mine.map(m=>'<span class="tgw"><span class="fgc on">'+esc(m.w)+' · '+esc(FG[m.g]||"Other")+'</span><button class="x" data-act="wordDel" data-id="'+m.id+'" aria-label="Forget '+esc(m.w)+'">×</button></span>').join("")+'</div>':'')+
    '<form class="addrow" data-form="foodWord" style="margin-top:0"><input class="field" id="fwWord" name="w" placeholder="A dish or food, any language" maxlength="30" autocomplete="off"><select class="field" id="fwGroup" name="g" aria-label="Food group" style="flex:1 1 120px">'+Object.keys(FG).map(k=>'<option value="'+k+'">'+FG[k]+'</option>').join("")+'</select><button class="btn">Add</button></form>';
  return h;
}
const MEALS=[["b","Breakfast","e.g. yogurt, coffee"],["l","Lunch","e.g. pasta, salad"],["d","Dinner","e.g. soup, bread"],["s","Snacks","e.g. apple, cookie"]];
const FEELS=[["energised","Energised"],["satisfied","Satisfied"],["hungry","Still hungry"],["heavy","Heavy"],["bloated","Bloated"],["sleepy","Sleepy"],["queasy","Queasy"]];
const myFeels=()=>(Array.isArray(get("core").feels)?get("core").feels:[]).filter(x=>x&&typeof x==="object"&&x.name);
/* entries of the same meal sit in one card, ordered by the first one\u2019s time */
function foodGroups(its){const gs=[],by={};its.forEach(it=>{const n=mealOf(it);if(!by[n])gs.push(by[n]={n:n,items:[]});by[n].items.push(it)});return gs}
const gIds=el=>String(el.dataset.g||el.dataset.id||"").split(",").filter(Boolean);
function rFood(){setTimeout(growTx,0);
  const on=!!get("core").foodOn;
  $("#foodCard").hidden=!on;if(!on)return;
  const a=document.activeElement;if(a&&a.dataset&&/^food/.test(a.dataset.in||"")&&a.closest("#food"))return;
  const ds=st.date,its=foodItems(ds),f=dayR(ds).food||{},mo=!!(document.querySelector("#foodMore")||{}).open;
  const all=FEELS.map(x=>[x[0],x[1]]).concat(myFeels().map(x=>["c_"+x.id,x.name]));
  const fd=parse(ds);
  $("#food").innerHTML='<div class="fday"><b>'+(ds===TODAY?"Today":esc(DOW[fd.getDay()]+", "+MONTHS[fd.getMonth()].slice(0,3)+" "+fd.getDate()))+'</b>'+(ds!==TODAY?'<button class="btn" data-act="foodDay" data-n="0">Today</button>':'')+'<button class="btn round" data-act="foodDay" data-n="-1" aria-label="Previous day">‹</button><button class="btn round" data-act="foodDay" data-n="1" aria-label="Next day"'+(ds>=TODAY?" disabled":"")+'>›</button></div><form class="addrow" data-form="foodAdd" style="margin-top:0"><input class="field" id="foodNew" name="x" placeholder="What did you eat?" maxlength="300" autocomplete="off"><button class="btn">Add</button></form>'+
    (its.length?'<div style="margin-top:12px">'+foodGroups(its).map(g=>{const it=g.items[0],ids=g.items.map(x=>x.id).join(","),multi=g.items.length>1,op=st.fopen===it.id,has=k=>g.items.some(x=>x.f.indexOf(k)>=0),sel=all.map(x=>x[0]).filter(k=>has(k)&&feelName(k));
      return '<div class="fe'+(multi?" grp":"")+'"><div class="top"><input type="time" class="tm" id="ft'+it.id+'" data-in="foodT" data-id="'+it.id+'" data-g="'+ids+'" value="'+it.t+'" aria-label="Time"><select class="ml" data-ch="foodM" data-id="'+it.id+'" data-g="'+ids+'" aria-label="Which meal">'+MEALN.map(n=>'<option'+(g.n===n?" selected":"")+'>'+n+'</option>').join("")+'</select>'+(multi?'':'<button class="x" data-act="foodDel" data-id="'+it.id+'" aria-label="Delete">×</button>')+'</div>'+
        g.items.map(x=>multi?'<div class="gi"><textarea class="line tx" rows="1" id="fx'+x.id+'" data-in="foodX" data-id="'+x.id+'" aria-label="What you ate">'+esc(x.x)+'</textarea><label class="mvw">move<select class="mv" data-ch="foodM" data-id="'+x.id+'" aria-label="Move this one to another meal">'+MEALN.map(n=>'<option'+(g.n===n?" selected":"")+'>'+n+'</option>').join("")+'</select></label><button class="x" data-act="foodDel" data-id="'+x.id+'" aria-label="Delete">×</button></div>':'<textarea class="line tx" rows="1" id="fx'+x.id+'" data-in="foodX" data-id="'+x.id+'" aria-label="What you ate">'+esc(x.x)+'</textarea>').join("")+
        '<div class="fl">'+(op?all.map(x=>{const o=has(x[0]);return '<button class="tg'+(o?" on":"")+'" data-act="ifeel" data-id="'+it.id+'" data-g="'+ids+'" data-k="'+x[0]+'" aria-pressed="'+o+'">'+esc(x[1])+'</button>'}).join("")+'<button class="ask" data-act="feelOpen" data-id="'+it.id+'">close</button>'
          :sel.map(k=>'<button class="tg on" data-act="ifeel" data-id="'+it.id+'" data-g="'+ids+'" data-k="'+k+'" aria-pressed="true">'+esc(feelName(k))+'</button>').join("")+'<button class="ask" data-act="feelOpen" data-id="'+it.id+'">'+(sel.length?"+ feeling":"how did it sit?")+'</button>')+'</div>'+
        (op?'<form class="addrow" data-form="feel" style="margin-top:8px"><input class="field" id="feelNew" name="name" placeholder="+ add your own feeling" maxlength="30" autocomplete="off"><button class="btn">Add</button></form>':'')+'</div>'}).join("")+'</div>':'')+
    foodSummary(ds)+
    '<details class="more" id="foodMore"'+(mo?" open":"")+'><summary>Patterns and note<span class="chev"></span></summary>'+
    '<label class="meal" for="fdnote" style="margin-top:8px"><span>Note</span><input class="field" id="fdnote" data-in="food" data-k="note" value="'+esc(f.note||"")+'" placeholder="Anything worth remembering" autocomplete="off"></label>'+
    foodMore(ds)+
    '</details>';
}
function rSymptoms(c){
  const ds=st.sym,d=parse(ds),day=dayR(ds),p=phaseOf(ds,c),sy=Array.isArray(day.sym)?day.sym:[];
  $("#symptoms").innerHTML='<div class="row" style="margin-bottom:6px"><button class="btn round" data-act="symPrev" aria-label="Previous day">‹</button><b style="flex:1;text-align:center">'+(ds===TODAY?"Today · ":"")+DOW[d.getDay()].slice(0,3)+", "+niceDate(ds)+'</b><button class="btn round" data-act="symNext" aria-label="Next day"'+(ds>=TODAY?" disabled":"")+'>›</button></div>'+
    (p?'<p class="small" style="margin:0;text-align:center">'+PH[p.key].name+' phase · day '+p.day+'</p>':'')+
    '<p class="sub">Flow</p><div class="chips">'+FLOWS.map(f=>'<button class="tg'+(day.flow===f[0]?" on":"")+'" data-act="flow" data-v="'+f[0]+'" aria-pressed="'+(day.flow===f[0])+'">'+f[1]+'</button>').join("")+'</div>'+
    '<p class="sub">Symptoms</p><div class="chips">'+SYMS.map(x=>{const on=sy.indexOf(x[0])>=0;return '<button class="tg'+(on?" on":"")+'" data-act="sym" data-k="'+x[0]+'" aria-pressed="'+on+'">'+x[1]+'</button>'}).join("")+'</div>'+
    '<p class="small" style="margin:12px 0 0">Tap to log for this day. Use the arrows to fill in earlier days.</p>';
}
function rHistory(c){
  const el=$("#history");$("#histsum").textContent="";
  if(!c.starts.length){el.innerHTML='<div class="empty">Each cycle will be listed here once you log a period start: how long it lasted, how long the period was and which symptoms came with it.</div>';return}
  const lens=[];for(let i=0;i<c.starts.length-1;i++){const n=diffDays(c.starts[i+1],c.starts[i]);if(n>=15&&n<=60)lens.push(n)}
  let h="";
  if(lens.length){const avg=Math.round(lens.reduce((a,b)=>a+b,0)/lens.length);$("#histsum").textContent=lens.length+(lens.length===1?" cycle":" cycles");
    h+='<div class="stats"><div><b>'+avg+'</b><span>average days</span></div><div><b>'+Math.min.apply(null,lens)+'</b><span>shortest</span></div><div><b>'+Math.max.apply(null,lens)+'</b><span>longest</span></div></div>'+
      '<p class="small" style="margin:0 0 4px">'+(c.autoLen?'Predictions use '+c.len+' days, the average of your last '+c.nLen+' cycles.':'Predictions use the Cycle length setting ('+c.len+' days) until two full cycles are logged.')+'</p>'}
  const rows=c.starts.slice().reverse().slice(0,12);
  h+=rows.map((s,i)=>{
    const next=i>0?rows[i-1]:null,len=next?diffDays(next,s):null,span=Math.min(len||diffDays(TODAY,s)+1,60);
    let pl=0;for(let k=0;k<14;k++){if(hasFlow(dayR(addDays(s,k)).flow))pl++;else break}
    const cnt={};for(let k=0;k<span;k++){const sy=dayR(addDays(s,k)).sym;if(Array.isArray(sy))sy.forEach(x=>{if(symName[x])cnt[x]=(cnt[x]||0)+1})}
    const top=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]).slice(0,4).map(x=>symName[x]+(cnt[x]>1?" ×"+cnt[x]:"")),shown=pl||c.pl,w=Math.min(100,(len||span)/45*100);
    return '<div class="cyc"><div class="top"><b>'+niceDate(s)+", "+s.slice(0,4)+'</b><span class="chip">'+(len?len+"-day cycle":"Current · day "+(diffDays(TODAY,s)+1))+'</span></div>'+
      '<div class="cbar" style="width:'+w+'%"><i style="width:'+Math.min(100,shown/(len||span)*100)+'%"></i><em style="flex:1"></em></div>'+
      '<div class="small">'+(pl?"Period "+pl+(pl===1?" day":" days"):"Period length not logged, showing your usual "+c.pl+" days")+(top.length?" · "+top.join(", "):"")+'</div></div>'}).join("");
  if(c.starts.length>12)h+='<p class="small" style="margin:10px 0 0">Showing the latest 12 of '+c.starts.length+' cycles.</p>';
  el.innerHTML=h;
}
function rBody(){
  const c=cyc(),p=phaseOf(TODAY,c),raw=get("cycle");
  if(!p){$("#cycleNow").innerHTML='<p class="small" style="margin:0">Mark a period day in the calendar below and your phase and next dates will show here.</p>'}
  else{
    const a=ahead(TODAY,c),P=PH[p.key],ovu=c.len-14;
    const seg=[["men",c.pl],["fol",Math.max(0,ovu-2-c.pl)],["ovu",3],["lut",c.len-ovu-1]];
    $("#cycleNow").innerHTML='<div class="nowline"><i style="background:'+P.color+'"></i><b>'+P.season+'</b><span>'+P.name+' · day '+p.day+' of '+p.len+(p.predicted?" · predicted":"")+'</span></div>'+
      '<div class="strip">'+seg.map(s=>'<i'+(s[0]===p.key?' class="cur"':'')+' style="width:'+(s[1]/c.len*100)+'%;border-right:1px solid var(--coffee)"></i>').join("")+'</div>'+
      '<p class="small" style="margin:8px 0 0">'+P.now.split(". ")[0].replace(/\.$/,"")+'.</p>'+
      '<p class="small" style="margin:4px 0 0">'+(a.next?'<b>'+PH[a.next.key].name+'</b> '+inDays(a.next.inDays)+'.':'')+(a.period?' Next period around <b>'+niceDate(a.period.date)+'</b>, '+inDays(a.period.inDays)+'.':'')+' <span style="white-space:nowrap">An estimate.</span></p>';
  }
  rBodyCal(c);rMeds();rSymptoms(c);rHistory(c);rFood();rWater();rSleep();
  {const ws=weekStart(clamp(TODAY));let sum=0,cnt=0,h='<div class="ew">';
    for(let i=0;i<7;i++){const ds=addDays(ws,i),d=parse(ds),raw=dayR(ds).energy,e=raw==null?null:Math.max(0,Math.min(100,Math.round(+raw)||0));
      if(e!=null){sum+=e;cnt++}
      h+='<button data-act="day" data-d="'+ds+'" class="'+(e==null?"none ":"")+(ds===TODAY?"now":"")+'" aria-label="'+DOW[d.getDay()]+", "+(e==null?"not logged":e+" percent")+'. Open this day"><b>'+DOW[d.getDay()].slice(0,3)+'</b><span class="bat"><span class="tip"></span><span class="cell"><i style="height:'+(e==null?0:Math.max(e,6))+'%"></i></span></span><span>'+(e==null?"–":e+"%")+'</span></button>'}
    $("#energyWeek").innerHTML=h+'</div><p class="small" style="margin:12px 0 0">'+(cnt?"Tap a day to open it and change its level.":"Nothing logged this week yet. Set today’s level with the Energy battery on Today, or tap a day here.")+'</p>';
    $("#ewsum").textContent=cnt?"Average "+Math.round(sum/cnt)+"%":"";}
  const act=document.activeElement&&document.activeElement.id;
  if(act==="cyLen"||act==="cyPlen")return;
  $("#cycleLog").innerHTML='<form class="addrow" data-form="cycle" style="margin:0 0 12px"><input class="field" id="cyDate" name="d" type="date" max="'+TODAY+'" value="'+TODAY+'" aria-label="First day of period" required><button class="btn solid">Log start</button></form>'+
    '<div class="set"><label for="cyLen">Cycle length, days<input class="field" id="cyLen" data-in="cyLen" type="number" min="20" max="45" value="'+esc(raw.len==null?28:raw.len)+'"></label><label for="cyPlen">Period length, days<input class="field" id="cyPlen" data-in="cyPlen" type="number" min="2" max="10" value="'+esc(raw.plen==null?5:raw.plen)+'"></label></div>'+
    '<p class="small" style="margin:10px 0 0">'+(c.autoLen||c.autoPl?'Predictions now follow your own history: '+c.len+'-day cycle'+(c.autoLen?"":" (setting)")+', '+c.pl+'-day period'+(c.autoPl?"":" (setting)")+'. These two fields are only the fallback.':'These are used for predictions until two full cycles are logged. After that the planner uses your own averages.')+'</p>'+
    '<p class="sub" style="margin-top:16px">Logged starts</p>'+(c.starts.length?c.starts.slice().reverse().map((s,i,arr)=>{const prev=arr[i+1];return '<div class="row" style="padding:6px 0;border-bottom:1px dashed var(--line)"><b>'+niceDate(s)+", "+s.slice(0,4)+'</b><span class="small muted" style="margin-left:auto">'+(prev?diffDays(s,prev)+"-day cycle":"")+'</span>'+(hasFlow(dayR(s).flow)?'<span class="small" style="padding:0 8px">from calendar</span>':'<button class="x" data-act="cyDel" data-d="'+s+'" aria-label="Remove">×</button>')+'</div>'}).join(""):'<div class="empty">Nothing logged yet.</div>')+
    '<p class="small muted" style="margin:12px 0 0">Kept on this device. If you connect Google, the synced copy in your Drive is encrypted with your sync password, so Google can’t read it. On the device itself it isn’t encrypted.</p>';
}
function setRange(r){if(r.classList.contains("bare"))return;const p=Math.round((r.value-r.min)/((r.max-r.min)||1)*100);r.style.setProperty("--p",p+"%");
  let w=r.parentNode;if(!w.classList.contains("rng")){w=document.createElement("span");w.className="rng";const t=document.createElement("span");t.className="pct";t.setAttribute("aria-hidden","true");r.parentNode.insertBefore(w,r);w.appendChild(t);w.appendChild(r)}
  w.style.setProperty("--p",p+"%");w.firstChild.textContent=p+"%"}
function fixRanges(){document.querySelectorAll("input[type=range]").forEach(setRange)}
document.addEventListener("input",e=>{const r=e.target;if(r&&r.type==="range")setRange(r)});
function rSetMore(){
  const a=document.activeElement,busy=id=>a&&a.closest&&a.closest(id)&&/^(INPUT|TEXTAREA)$/.test(a.tagName)&&a.type!=="checkbox";
  if(!busy("#setEx"))$("#setEx").innerHTML=exList().map(x=>{const id=esc(String(x.id));return '<div class="srow"><input class="field" data-in="exName" data-id="'+id+'" value="'+esc(x.name||"")+'" aria-label="What it counts down to"><input class="field dt" type="date" data-in="exDate" data-id="'+id+'" min="'+MIN+'" max="'+MAX+'" value="'+(DATE_RE.test(x.date||"")?x.date:"")+'" aria-label="Date"><button class="x" data-act="exDel" data-id="'+id+'" aria-label="Remove">×</button></div>'}).join("")+
    '<form class="srow" data-form="exam"><input class="field" id="exNew" name="n" placeholder="exam, trip, deadline…" maxlength="60" autocomplete="off"><input class="field dt" type="date" name="d" min="'+MIN+'" max="'+MAX+'" aria-label="Date"><button class="btn">Add</button></form><p class="small" style="margin:6px 0 0">Shown on Home as “12 days” until the date passes.</p>';
  if(!busy("#setRep"))$("#setRep").innerHTML=repList().map(r=>{const id=esc(String(r.id)),ds=Array.isArray(r.days)?r.days:[];return '<div class="sblock"><div class="srow"><input class="field" data-in="repText" data-id="'+id+'" value="'+esc(r.t||"")+'" aria-label="Task"><button class="x" data-act="repDel" data-id="'+id+'" aria-label="Remove">×</button></div><div class="wdays" role="group" aria-label="Days it repeats on">'+DOW.map((n,i)=>'<button class="tg'+(ds.indexOf(i)>=0?" on":"")+'" data-act="repDay" data-id="'+id+'" data-v="'+i+'" aria-pressed="'+(ds.indexOf(i)>=0)+'" aria-label="'+n+'">'+n[0]+'</button>').join("")+'</div><div class="srow sm"><label class="small">from <input class="field dt" type="date" data-in="repFrom" data-id="'+id+'" value="'+(DATE_RE.test(r.from||"")?r.from:"")+'"></label><label class="small">to <input class="field dt" type="date" data-in="repTo" data-id="'+id+'" value="'+(DATE_RE.test(r.to||"")?r.to:"")+'"></label></div></div>'}).join("")+
    '<form class="srow" data-form="repeat"><input class="field" id="repNew" name="t" placeholder="e.g. anki" maxlength="120" autocomplete="off"><button class="btn">Add</button></form><p class="small" style="margin:6px 0 0">New ones start on weekdays; tap the letters to change the days. Dates are optional. The task appears in the to-do list of each matching day.</p>';
}
function rSet(){rSetMore();const f=$("#setFood");if(f)f.setAttribute("aria-checked",get("core").foodOn?"true":"false");const m=wsMode();document.querySelectorAll("#setWs button").forEach(b=>b.classList.toggle("on",b.dataset.v===m))}
function render(){remSoon();hwcSoon();applyTheme();subSeg();setTimeout(growTx,0);rSet();rExam();rHw();rToday();rWeek();rMonth();rStudy();rBody();rCal();ensureCal();fixRanges()}

/* ---------- link titles: asks YouTube / Spotify for the title and cover ---------- */
const titleTried={};
const ytId=u=>{const m=/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/.exec(u);return m?m[1]:""};
async function fetchTitle(id,url){
  if(titleTried[id])return;titleTried[id]=1;
  const item=()=>(get("core").playlists||[]).filter(x=>x.id===id)[0];
  const yt=ytId(url),canon=yt?"https://www.youtube.com/watch?v="+yt:url,q=encodeURIComponent(canon);
  if(yt){const p=item();if(p&&!p.thumb){p.thumb="https://i.ytimg.com/vi/"+yt+"/hqdefault.jpg";touch("core");requestRender()}}
  const tries=[];
  if(/youtu/.test(url))tries.push(()=>fetch("https://www.youtube.com/oembed?format=json&url="+q).then(r=>r.json()));
  if(/spotify\.com/.test(url))tries.push(()=>fetch("https://open.spotify.com/oembed?url="+q).then(r=>r.json()));
  for(const t of tries){
    try{const j=await t();
      if(j&&typeof j.title==="string"&&j.title){const p=item();if(!p)return;
        if(!p.name)p.name=j.title.slice(0,140);if(!p.thumb&&typeof j.thumbnail_url==="string"&&/^https:\/\/(i\.ytimg\.com|[\w-]+\.scdn\.co|[\w.-]+\.spotifycdn\.com)\//.test(j.thumbnail_url))p.thumb=j.thumbnail_url;
        touch("core");requestRender();return}}catch(e){}
  }
}
/* ---------- focus timer ---------- */
const T={left:25*60,end:0,run:false,int:0};let actx=null;
function audio(){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state==="suspended")actx.resume()}catch(e){}return actx}
function rPresets(){const cur=get("core").timerMin||25;$("#presets").innerHTML=[5,15,25,45,60,90].map(m=>'<button data-act="tset" data-m="'+m+'" class="'+(m===cur?"on":"")+'">'+m+'<small>min</small></button>').join("");if(!T.run&&!T.paused){T.left=cur*60;tDraw()}}
function tDraw(){const s=Math.max(0,Math.round(T.left));$("#tdisp").textContent=pad(Math.floor(s/60))+":"+pad(s%60);$("#tgo").textContent=T.run?"Pause":T.paused?"Resume":"Start"}
function tTick(){T.left=(T.end-Date.now())/1000;if(T.left<=0){clearInterval(T.int);T.run=false;T.paused=false;T.left=0;tDraw();$("#tdisp").textContent="Done";beep();return}tDraw()}
function beep(){const a=actx;if(!a)return;try{[0,.35,.7].forEach(t=>{const o=a.createOscillator(),g=a.createGain();o.frequency.value=660;o.connect(g);g.connect(a.destination);g.gain.setValueAtTime(.0001,a.currentTime+t);g.gain.exponentialRampToValueAtTime(.25,a.currentTime+t+.03);g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+t+.28);o.start(a.currentTime+t);o.stop(a.currentTime+t+.3)})}catch(e){}}

/* ---------- breathing ---------- */
const B={on:false,tm:0};
function breathe(){
  const orb=$("#orb"),ow=$("#orbw"),btn=$("#bgo"),txt=$("#btext");
  if(B.on){clearTimeout(B.tm);B.on=false;ow.style.setProperty("--d",".6s");ow.style.setProperty("--s",".62");orb.textContent="breathe";btn.textContent="Begin 5 breaths";return}
  B.on=true;btn.textContent="Stop";
  const steps=[["in",4,1],["hold",2,1],["out",6,.62]];let i=0,round=1;
  (function next(){
    if(round>5){B.on=false;orb.textContent="done";btn.textContent="Again";txt.textContent="Notice your shoulders and jaw. A little softer than a minute ago?";return}
    const s=steps[i];ow.style.setProperty("--d",s[1]+"s");ow.style.setProperty("--s",s[2]);orb.textContent=s[0];txt.textContent="Breath "+round+" of 5";
    B.tm=setTimeout(()=>{i++;if(i===3){i=0;round++}next()},s[1]*1000);
  })();
}

/* ---------- noise ---------- */
const N={src:null,gain:null,kind:null};
function noise(kind){
  const a=audio();if(!a)return;
  if(N.src){try{N.src.stop()}catch(e){}N.src=null}
  document.querySelectorAll('[data-act="noise"]').forEach(b=>b.classList.remove("on"));
  if(N.kind===kind){N.kind=null;return}
  const len=a.sampleRate*4,buf=a.createBuffer(1,len,a.sampleRate),d=buf.getChannelData(0);let last=0,b0=0,b1=0,b2=0;
  for(let i=0;i<len;i++){const w=Math.random()*2-1;
    if(kind==="brown"){last=(last+.02*w)/1.02;d[i]=last*3.5}
    else if(kind==="pink"){b0=.99765*b0+w*.099046;b1=.963*b1+w*.2965164;b2=.57*b2+w*1.0526913;d[i]=(b0+b1+b2+w*.1848)*.18}
    else d[i]=w*.35}
  N.gain=N.gain||a.createGain();N.gain.gain.value=$("#nvol").value/100;N.gain.connect(a.destination);
  N.src=a.createBufferSource();N.src.buffer=buf;N.src.loop=true;N.src.connect(N.gain);N.src.start();N.kind=kind;
  document.querySelector('[data-act="noise"][data-n="'+kind+'"]').classList.add("on");
}
$("#nvol").addEventListener("input",e=>{if(N.gain)N.gain.gain.value=e.target.value/100});

/* ---------- little celebrations ---------- */
const FXC=["#F3619C","#E7BEF8","#93ABD8","#EDE986","#B494F8","#F8EDAD"];
function burst(x,y,n){
  if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const box=$("#fx");
  for(let i=0;i<n;i++){const p=document.createElement("i"),ang=-Math.PI/2+(Math.random()-.5)*2.4,dist=22+Math.random()*(n>10?52:34);
    p.style.left=x+"px";p.style.top=y+"px";p.style.background=FXC[i%FXC.length];p.style.animationDelay=Math.round(Math.random()*160)+"ms";
    p.style.setProperty("--dx",Math.cos(ang)*dist+"px");p.style.setProperty("--dy",Math.sin(ang)*dist+"px");
    box.appendChild(p);setTimeout(()=>p.remove(),1800)}
}
/* ---------- events ---------- */
document.addEventListener("click",e=>{
  const el=e.target.closest("[data-act]");if(!el)return;
  const a=el.dataset.act,id=el.dataset.id,core=get("core");let day;
  if((el.matches("input.check")&&el.checked)||(a==="habit"&&!el.classList.contains("on"))){const r=el.getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,a==="hwSub"||a==="bkDone"?14:a==="habit"?5:8)}
  switch(a){
    case"dprev":st.date=clamp(addDays(st.date,-1));break;
    case"dnext":st.date=clamp(addDays(st.date,1));break;
    case"dtoday":st.date=clamp(TODAY);break;
    case"wprev":if(addDays(st.week,-1)>=MIN)st.week=addDays(st.week,-7);break;
    case"wnext":if(addDays(st.week,7)<=MAX)st.week=addDays(st.week,7);break;
    case"wtoday":st.week=weekStart(clamp(TODAY));break;
    case"mprev":case"mnext":{const d=parse(st.month+"-01");d.setMonth(d.getMonth()+(a==="mnext"?1:-1));const m=ymd(d).slice(0,7);if(m>=MIN.slice(0,7)&&m<=MAX.slice(0,7))st.month=m;break}
    case"day":st.date=clamp(el.dataset.d);st.week=weekStart(st.date);st.month=st.date.slice(0,7);render();go("today");window.scrollTo(0,0);return;
    case"top":{day=dayW(st.date);day.top=day.top||[];const i=+el.dataset.i;day.top[i]=day.top[i]||{t:"",d:false};day.top[i].d=el.checked;for(let k=0;k<3;k++)day.top[k]=day.top[k]||{t:"",d:false};saveDay(st.date);break}
    case"todo":day=dayW(st.date);(day.todo||[]).forEach(t=>{if(t.id===id)t.d=el.checked});saveDay(st.date);break;
    case"cdOpen":st.cdOpen=true;rToday();{const n=$("#cdNew");if(n)n.focus()}return;
    case"goDay":go("today");window.scrollTo(0,0);return;
    case"dayMore":st.dayMore=!$("#v-today").classList.contains("more");rToday();return;
    case"todoPri":day=dayW(st.date);(day.todo||[]).forEach(t=>{if(t.id===id){const n={0:1,1:2,2:3,3:0}[PRI[t.p]?t.p:0];if(n)t.p=n;else delete t.p}});saveDay(st.date);break;
    case"carryMove":carryTake(el.dataset.d,el.dataset.k,id,true);break;
    case"carryDrop":carryTake(el.dataset.d,el.dataset.k,id,false);break;
    case"carryAll":carried().forEach(x=>carryTake(x.d,x.k,x.id,true));break;
    case"exDel":{const x=exOne(id);if(x)exSyncGrade(x,null);core.exams=exList().filter(x=>String(x.id)!==id);touch("core");if(el.dataset.back){st.exam=null;go("home")}break}
    case"sub":e.preventDefault();subGo(el.dataset.g,el.dataset.v);return;
    case"tileGo":{e.preventDefault&&e.preventDefault();subGo(el.dataset.g,el.dataset.v);go(el.dataset.g==="ws"?"study":"body");window.scrollTo(0,0);if(el.dataset.f)setTimeout(()=>{const i=$("#foodNew");if(i)i.focus()},60);return}
    case"foodDay":{const nd=clamp(addDays(st.date,+el.dataset.n||0));st.date=el.dataset.n==="0"||nd>TODAY?clamp(TODAY):nd;rFood();return}
    case"artDone":{arts().forEach(x=>{if(String(x.id)===id){x.d=el.checked;if(el.checked)x.on=TODAY;else delete x.on}});touch("core");break}
    case"artDel":coverGone(id);if(String(st.art)===id){st.art=null;st.bookOpen=false}core.articles=arts().filter(x=>String(x.id)!==id);touch("core");break;
    case"bookFin":{const b=books().filter(x=>String(x.id)===id)[0];if(b){if(bookFin(b)){if(b.pages>0&&b.page>=b.pages)b.fin=false;else delete b.fin;delete b.on}else{b.fin=true;b.on=TODAY}st.book=id;touch("core")}break}
    case"coverPaste":{(async()=>{let f=null,why="";try{const items=await navigator.clipboard.read();for(const it of items){const t=it.types.filter(x=>/^image\//.test(x))[0];if(t){f=new File([await it.getType(t)],"cover",{type:t});break}}if(!f)why="There is no picture in the clipboard. Copy an image first."}catch(err){why="The browser didn’t give access to the clipboard. With the book open, press Ctrl+V or ⌘V instead."}
      if(f)coverPick(id,f);else{const n=document.querySelector("#bookBody .pmsg");if(n){n.textContent=why;n.hidden=false}}})();return}
    case"coverDel":{const sp=el.dataset.k==="spine",key=sp?id+"-s":id,cv=get("covers");cv.items=(Array.isArray(cv.items)?cv.items:[]).filter(i=>i&&String(i.id)!==key);touch("covers");const b=ownerOf(id);if(b&&!sp){delete b.col;touch("core")}break}
    case"addOpen":{const pp=$("#addPop"),fm=pp.querySelector("form");fm.reset();pp.hidden=false;setTimeout(()=>{const t=$("#addTitle");if(t)t.focus()},40);return}
    case"addClose":if(e.target!==el)return;$("#addPop").hidden=true;return;
    case"addKind":{const fm=el.closest("form");fm.dataset.kind=el.dataset.v==="article"?"article":"book";fm.querySelectorAll(".kseg button").forEach(x=>x.classList.toggle("on",x===el));return}
    case"quoteOpen":{const pp=$("#quotePop"),fm=pp.querySelector("form");fm.dataset.id=id;fm.reset();pp.hidden=false;setTimeout(()=>{const t=$("#quoteText");if(t)t.focus()},40);return}
    case"quoteClose":if(e.target!==el)return;$("#quotePop").hidden=true;return;
    case"quoteDel":{const b=ownerOf(id);if(b){b.quotes=(b.quotes||[]).filter(q=>q&&String(q.id)!==el.dataset.x);touch("core")}break}
    case"quoteGo":{st.qLast=null;const r=el.parentNode.parentNode.querySelector(".qrow"),c=r&&r.querySelector(".qcard");if(r&&c)r.scrollBy({left:(+el.dataset.n||1)*(c.offsetWidth+10),behavior:"smooth"});return}
    case"bookPick":st.book=id;st.art=null;st.bookOpen=true;rRead(weekDays());return;
    case"artPick":st.art=id;st.bookOpen=true;rRead(weekDays());return;
    case"artToggle":{arts().forEach(x=>{if(String(x.id)===id){x.d=!x.d;if(x.d)x.on=TODAY;else{delete x.on;if((Math.round(+x.pages)||0)>0&&(Math.round(+x.page)||0)>=Math.round(+x.pages))x.page=Math.round(+x.pages)-1}}});touch("core");break}
    case"artNow":{arts().forEach(x=>{if(String(x.id)===id){if(artNow(x)){delete x.r;x.page=0}else x.r=true}});touch("core");break}
    case"artAdd":{const x=arts().filter(z=>String(z.id)===id)[0];if(x)artMove(id,(Math.round(+x.page)||0)+(+el.dataset.n||0));break}
    case"bookClose":if(e.target!==el)return;st.bookOpen=false;st.art=null;if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();rRead(weekDays());return;
    case"hwOpen":st.hw=id;rHw();go("hw");window.scrollTo(0,0);return;
    case"hwLinkDel":{const x=hwOne(id);if(x){x.links=(x.links||[]).filter(l=>String(l.id)!==el.dataset.x);touch("hw")}break}
    case"hwStepDone":{const x=hwOne(id);if(x){(x.steps||[]).forEach(r=>{if(String(r.id)===el.dataset.x)r.d=el.checked});touch("hw")}break}
    case"hwStepDel":{const x=hwOne(id);if(x){x.steps=(x.steps||[]).filter(r=>String(r.id)!==el.dataset.x);touch("hw")}break}
    case"exOpen":st.exam=id;st.cdOpen=false;rExam();go("exam");window.scrollTo(0,0);return;
    case"exReadDone":{const x=exOne(id);if(x){(x.read||[]).forEach(r=>{if(String(r.id)===el.dataset.x)r.d=el.checked});touch("core")}break}
    case"exReadDel":{const x=exOne(id);if(x){x.read=(x.read||[]).filter(r=>String(r.id)!==el.dataset.x);touch("core")}break}
    case"repDel":core.repeats=repList().filter(x=>String(x.id)!==id);touch("core");break;
    case"repDay":{const r=repList().filter(x=>String(x.id)===id)[0],n=+el.dataset.v;if(r){r.days=Array.isArray(r.days)?r.days:[];const i=r.days.indexOf(n);if(i>=0)r.days.splice(i,1);else r.days.push(n);r.days.sort();touch("core")}break}
    case"shopDone":shopItems().forEach(x=>{if(String(x.id)===id)x.d=el.checked});touch("core");break;
    case"shopDel":core.shop=shopItems().filter(x=>String(x.id)!==id);touch("core");break;
    case"shopClear":core.shop=shopItems().filter(x=>!x.d);touch("core");break;
    case"todoDel":day=dayW(st.date);day.todo=(day.todo||[]).filter(t=>t.id!==id);saveDay(st.date);break;
    case"focusDone":dayW(el.dataset.d).focusDone=el.checked;saveDay(el.dataset.d);break;
    case"habit":{day=dayW(el.dataset.d);day.habits=day.habits||{};if(day.habits[id])delete day.habits[id];else day.habits[id]=true;saveDay(el.dataset.d);break}
    case"habitDel":core.habits=core.habits.filter(h=>h.id!==id);touch("core");break;
    case"hwDone":get("hw").items.forEach(x=>{if(x.id===id){x.done=el.checked;if(!el.checked||x.sub===undefined)x.sub=false}});touch("hw");break;
    case"hwSub":get("hw").items.forEach(x=>{if(x.id===id){x.sub=el.checked;if(el.checked)x.done=true}});touch("hw");break;
    case"hwDel":{const h=get("hw");h.items=h.items.filter(x=>x.id!==id);touch("hw");break}
    case"finTg":{const k=el.dataset.k;FIN[k]=!FIN[k];rStudy();return}
    case"grOpen":{const c=el.dataset.c;if(OPENC[c])delete OPENC[c];else OPENC[c]=1;try{localStorage.setItem(LS+"uiCourses",JSON.stringify(OPENC))}catch(e){}rStudy();return}
    case"grDel":{const g=get("grades");g.items=g.items.filter(x=>x.id!==id);touch("grades");break}
    case"cyDel":{const c=get("cycle");c.starts=(c.starts||[]).filter(x=>x!==el.dataset.d);touch("cycle");break}
    case"bkDone":(core.bucket[el.dataset.s]||[]).forEach(x=>{if(x.id===id)x.d=el.checked});touch("core");break;
    case"bkDel":core.bucket[el.dataset.s]=(core.bucket[el.dataset.s]||[]).filter(x=>x.id!==id);touch("core");break;
    case"plDel":core.playlists=(core.playlists||[]).filter(x=>x.id!==id);touch("core");break;
    case"tset":if(T.run)clearInterval(T.int);T.run=false;T.paused=false;core.timerMin=+el.dataset.m;touch("core");rPresets();return;
    case"tgo":audio();if(T.run){clearInterval(T.int);T.run=false;T.paused=true}else{if(T.left<=0)T.left=(core.timerMin||25)*60;T.end=Date.now()+T.left*1000;T.run=true;T.paused=false;T.int=setInterval(tTick,250)}tDraw();return;
    case"treset":clearInterval(T.int);T.run=false;T.paused=false;T.left=(core.timerMin||25)*60;tDraw();return;
    case"foodTg":core.foodOn=!core.foodOn;touch("core");break;
    case"foodOn":core.foodOn=true;touch("core");break;
    case"foodOff":core.foodOn=false;touch("core");break;
    case"feelDel":core.feels=myFeels().filter(x=>x.id!==id);touch("core");break;
    case"wordDel":core.foodWords=myWords().filter(x=>x.id!==id);touch("core");break;
    case"foodPrev":st.food=addDays(st.food,-1);break;
    case"foodNext":if(st.food<TODAY)st.food=addDays(st.food,1);break;
    case"wsSet":{const v=el.dataset.v;if(["work","study","both","none"].indexOf(v)<0)return;core.ws=v;touch("core");st.wsAsk=false;if(v==="none"&&location.hash==="#study")go("home");break}
    case"wsAsk":st.wsAsk=true;go("study");break;
    case"wsBack":st.wsAsk=false;break;
    case"wdDone":wItems("dl").forEach(x=>{if(String(x.id)===id)x.done=el.checked});touch("work");break;
    case"wdDel":{const w=get("work");w.dl=wItems("dl").filter(x=>String(x.id)!==id);touch("work");break}
    case"wtDone":wItems("tasks").forEach(x=>{if(String(x.id)===id)x.d=el.checked});touch("work");break;
    case"wtDel":{const w=get("work");w.tasks=wItems("tasks").filter(x=>String(x.id)!==id);touch("work");break}
    case"wiDel":{const w=get("work");w.ideas=wItems("ideas").filter(x=>String(x.id)!==id);touch("work");break}
    case"setOpen":$("#setPanel").hidden=false;return;
    case"setBack":if(e.target===el)$("#setPanel").hidden=true;return;
    case"setClose":$("#setPanel").hidden=true;return;
    case"scene":core.scene=SCENES[el.dataset.v]?el.dataset.v:"pond";touch("core");applyTheme();pondOn();return;
    case"theme":core.theme=["glass","dark","aura","auralight"].indexOf(el.dataset.v)>=0?el.dataset.v:"colour";touch("core");applyTheme();return;
    case"wgEdit":{const ae=document.activeElement;if(ae&&ae.blur)ae.blur();st.wedit={d:el.dataset.d,h:+el.dataset.h};st.wfocus=true;break}
    case"wgNew":{if(e.target!==el)return;const ae=document.activeElement;if(ae&&ae.blur)ae.blur();const r=el.getBoundingClientRect();let h=Math.max(6,Math.min(23,6+Math.floor((e.clientY-r.top)/30)));
      const sc=dayR(el.dataset.d).sched||{};if(sc[h]){for(let k=h;k<=23;k++){if(!sc[k]){h=k;break}}}
      st.wedit={d:el.dataset.d,h:h};st.wfocus=true;break}
    case"wgDone":st.wedit=null;break;
    case"wgDel":{const w=st.wedit;if(w){day=dayW(w.d);["sched","times","ends","gc"].forEach(k=>{if(day[k])delete day[k][w.h]});saveDay(w.d)}st.wedit=null;break}
    case"hwSort":HWSORT=el.dataset.v==="date"?"date":"course";try{localStorage.setItem(LS+"uiHw",HWSORT)}catch(e){}rStudy();return;
    case"wview":WVIEW=el.dataset.v==="hours"?"hours":"focus";try{localStorage.setItem(LS+"uiWeek",WVIEW)}catch(e){}break;
    case"waterAdd":{day=dayW(TODAY);day.water=Math.max(0,Math.min(60,(Math.round(+day.water)||0)+(+el.dataset.n||0)));if(!day.water)delete day.water;saveDay(TODAY);break}
    case"bookAdd":{const b=books().filter(x=>String(x.id)===id)[0];if(b)bookMove(id,(Math.round(+b.page)||0)+(+el.dataset.n||0));break}
    case"bookDel":{st.bookOpen=false;core.books=books().filter(x=>String(x.id)!==id);touch("core");coverGone(id);break}
    case"feelOpen":{const ae=document.activeElement;if(ae&&ae.closest&&ae.closest("#food"))ae.blur()}st.fopen=st.fopen===id?null:id;break;
    case"ifeel":{{const ae=document.activeElement;if(ae&&ae.closest&&ae.closest("#food"))ae.blur()}const k=el.dataset.k,ids=gIds(el),gi=foodItemsW(st.date).filter(x=>ids.indexOf(String(x.id))>=0);if(!gi.length||!feelName(k))break;const had=gi.some(x=>Array.isArray(x.f)&&x.f.indexOf(k)>=0);gi.forEach(x=>{x.f=(Array.isArray(x.f)?x.f:[]).filter(y=>y!==k);if(!had)x.f.push(k)});saveDay(st.date);break}
    case"foodDel":{{const ae=document.activeElement;if(ae&&ae.closest&&ae.closest("#food"))ae.blur()}const arr=foodItemsW(st.date),i=arr.findIndex(x=>String(x.id)===id);if(i>=0)arr.splice(i,1);saveDay(st.date);break}
    case"symPrev":st.sym=addDays(st.sym,-1);break;
    case"symNext":if(st.sym<TODAY)st.sym=addDays(st.sym,1);break;
    case"flow":{day=dayW(st.sym);const was=hasFlow(day.flow);if(day.flow===el.dataset.v)delete day.flow;else day.flow=el.dataset.v;saveDay(st.sym);periodMark(st.sym,was,hasFlow(day.flow));break}
    case"bmode":st.bmode=el.dataset.v==="sex"?"sex":"per";break;
    case"bmPrev":case"bmNext":{const d=parse(st.bm+"-01");d.setMonth(d.getMonth()+(a==="bmNext"?1:-1));const m=ymd(d).slice(0,7);if(m<=TODAY.slice(0,7))st.bm=m;break}
    case"bday":{const ds=el.dataset.d;if(!/^\d{4}-\d\d-\d\d$/.test(ds)||ds>TODAY)return;day=dayW(ds);
      if(st.bmode==="sex"){if(day.sex)delete day.sex;else day.sex=true;saveDay(ds)}
      else{const was=hasFlow(day.flow);if(was)delete day.flow;else day.flow="medium";saveDay(ds);periodMark(ds,was,!was)}
      break}
    case"med":{const ds=el.dataset.d;day=dayW(ds);day.meds=day.meds&&typeof day.meds==="object"?day.meds:{};if(el.checked)day.meds[id]=true;else delete day.meds[id];saveDay(ds);break}
    case"medTake":{const dd=dayW(TODAY);dd.meds=dd.meds&&typeof dd.meds==="object"?dd.meds:{};dd.meds[id]=true;saveDay(TODAY);break}
    case"medDel":core.meds=(core.meds||[]).filter(x=>x.id!==id);touch("core");break;
    case"sym":{day=dayW(st.sym);const a=Array.isArray(day.sym)?day.sym:[],k=el.dataset.k,i=a.indexOf(k);if(i>=0)a.splice(i,1);else if(symName[k])a.push(k);day.sym=a;saveDay(st.sym);break}
    case"bgo":breathe();return;
    case"gConnect":gConnect();return;
    case"gcPick":GC.pick=!GC.pick;rCal();return;
    case"gcRetry":GC.cals=null;startCal();return;
    case"gcRefresh":if(GC.mcp){GC.mcp.invalidate(SERVER,"list_events").catch(()=>{}).then(()=>{GC.gen++;GC.fresh={};GC.failed={};ensureCal()})}return;
    case"gcAdd":{const h=+el.dataset.h,ds=st.date,txt=String((dayR(ds).sched||{})[h]||"").trim();
      if(!txt){toast("Write something for that hour first.");return}
      const tv=(dayR(ds).times||{})[h],t0=/^\d\d:\d\d$/.test(tv||"")?tv:pad(h)+":00",m1=(+t0.slice(0,2))*60+(+t0.slice(3))+60,e1=m1>=1440?addDays(ds,1)+"T"+pad(Math.floor((m1-1440)/60))+":"+pad(m1%60)+":00":ds+"T"+pad(Math.floor(m1/60))+":"+pad(m1%60)+":00";
      const en=(dayR(ds).ends||{})[h],e2=okT(en)&&en>t0?ds+"T"+en+":00":e1;
      gcCreate("s"+ds+h,{summary:txt,startTime:ds+"T"+t0+":00",endTime:e2},gid=>{const d=dayW(ds);(d.gc=d.gc||{})[h]=gid;saveDay(ds)});return}
    case"wdCal":{const x=wItems("dl").filter(y=>String(y.id)===id)[0];if(!x||!x.due)return;
      const name=x.title+(x.proj?" · "+x.proj:""),done=gid=>{x.gc=gid;touch("work")};
      if(GC.tasks){if(GC.preTask&&!GC.preTask())return;gcCreate("w"+id,{title:name+(okT(x.time)?" (due "+fmtT(x.time)+")":""),due:x.due},done,"create_task");return}
      if(okT(x.time)){const m1=(+x.time.slice(0,2))*60+(+x.time.slice(3))+30,e1=m1>=1440?addDays(x.due,1)+"T"+pad(Math.floor((m1-1440)/60))+":"+pad(m1%60)+":00":x.due+"T"+pad(Math.floor(m1/60))+":"+pad(m1%60)+":00";
        gcCreate("w"+id,{summary:name,startTime:x.due+"T"+x.time+":00",endTime:e1},done)}
      else gcCreate("w"+id,{summary:name,allDay:true,startTime:x.due+"T00:00:00",endTime:addDays(x.due,1)+"T00:00:00"},done);
      return}
    case"hwCal":{const x=get("hw").items.filter(y=>y.id===id)[0];if(!x||!x.due)return;
      const name=x.title+(x.course?" · "+x.course:""),done=gid=>{x.gc=gid;touch("hw")};
      if(GC.tasks){if(GC.preTask&&!GC.preTask())return;gcCreate("h"+id,{title:name+(okT(x.time)?" (due "+fmtT(x.time)+")":""),due:x.due},done,"create_task");return}
      if(okT(x.time)){const m1=(+x.time.slice(0,2))*60+(+x.time.slice(3))+30,e1=m1>=1440?addDays(x.due,1)+"T"+pad(Math.floor((m1-1440)/60))+":"+pad(m1%60)+":00":x.due+"T"+pad(Math.floor(m1/60))+":"+pad(m1%60)+":00";
        gcCreate("h"+id,{summary:name,startTime:x.due+"T"+x.time+":00",endTime:e1},done)}
      else gcCreate("h"+id,{summary:name,allDay:true,startTime:x.due+"T00:00:00",endTime:addDays(x.due,1)+"T00:00:00"},done);
      return}
    case"noise":noise(el.dataset.n);return;
    default:return;
  }
  render();
  if(a==="bday"&&st.bmode==="per"&&!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)){
    const pb=document.querySelector('[data-act="bday"][data-d="'+el.dataset.d+'"]');
    if(pb&&pb.classList.contains("per")){pb.classList.add("scrib");pb.insertAdjacentHTML("afterbegin",'<svg class="scr" viewBox="0 0 40 40" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M-3 3.3 L43 -2.0 L-3 11.1 L43 4.1 L-3 17.2 L43 10.1 L-3 23.2 L43 17.9 L-3 29.2 L43 24.0 L-3 35.3 L43 30.0 L-3 43.1 L43 36.0 L-3 49.1 L43 42.1"/></svg>');
      setTimeout(()=>{pb.classList.remove("scrib");const sv=pb.querySelector(".scr");if(sv)sv.remove()},1500)}
  }
  if(a==="bday"&&st.bmode==="sex"){const hb=document.querySelector('[data-act="bday"][data-d="'+el.dataset.d+'"] .hrt');if(hb){hb.classList.add("pop");hb.addEventListener("animationend",()=>hb.classList.remove("pop"),{once:true})}}
});
document.addEventListener("input",e=>{
  const el=e.target,k=el.dataset&&el.dataset.in;if(!k)return;const v=el.value;let day;
  switch(k){
    case"sched":day=dayW(st.date);day.sched=day.sched||{};if(v)day.sched[el.dataset.h]=v;else delete day.sched[el.dataset.h];saveDay(st.date);break;
    case"stime":{day=dayW(st.date);day.times=day.times||{};const h=el.dataset.h;if(/^\d\d:\d\d$/.test(v)&&v!==pad(+h)+":00")day.times[h]=v;else delete day.times[h];saveDay(st.date);break}
    case"etime":{day=dayW(st.date);day.ends=day.ends||{};if(okT(v))day.ends[el.dataset.h]=v;else delete day.ends[el.dataset.h];saveDay(st.date);break}
    case"top":{day=dayW(st.date);day.top=day.top||[];for(let i=0;i<3;i++)day.top[i]=day.top[i]||{t:"",d:false};day.top[+el.dataset.i].t=v;saveDay(st.date);break}
    case"todo":day=dayW(st.date);(day.todo||[]).forEach(t=>{if(t.id===el.dataset.id)t.t=v});saveDay(st.date);break;
    case"focus":dayW(el.dataset.d).focus=v;saveDay(el.dataset.d);break;
    case"habitName":get("core").habits.forEach(h=>{if(h.id===el.dataset.id)h.name=v});touch("core");break;
    case"focusText":get("core").focusText=v;touch("core");break;
    case"grExam":case"grTarget":{const g=get("grades"),c=el.dataset.c,n=parseFloat(v);if(!c)break;g.courses=g.courses&&typeof g.courses==="object"&&!Array.isArray(g.courses)?g.courses:{};const o=g.courses[c]&&typeof g.courses[c]==="object"?g.courses[c]:(g.courses[c]={});
      if(k==="grExam")o.exam=isFinite(n)?Math.max(0,Math.min(100,n)):0;else o.target=isFinite(n)?Math.max(1,Math.min(100,n)):90;touch("grades");break}
    case"grTitle":get("grades").items.forEach(x=>{if(x.id===el.dataset.id)x.title=v.slice(0,80)});touch("grades");break;
    case"grScore":{const n=parseFloat(v);if(!isFinite(n))break;get("grades").items.forEach(x=>{if(x.id===el.dataset.id)x.score=Math.max(0,Math.min(100,n))});touch("grades");break}
    case"grWeight":{const n=parseFloat(v);get("grades").items.forEach(x=>{if(x.id===el.dataset.id)x.weight=isFinite(n)?Math.max(0,Math.min(100,n)):0});touch("grades");break}
    case"food":{if(el.dataset.k!=="note")break;day=dayW(st.date);day.food=day.food&&typeof day.food==="object"?day.food:{};if(v)day.food.note=v.slice(0,300);else delete day.food.note;saveDay(st.date);break}
    case"foodX":{const it=foodItemsW(st.date).filter(x=>String(x.id)===el.dataset.id)[0];if(it&&v){it.x=v.slice(0,300);saveDay(st.date)}break}
    case"foodT":{const ids=gIds(el),gi=foodItemsW(st.date).filter(x=>ids.indexOf(String(x.id))>=0);if(gi.length&&okT(v)){const keep=gi.length>1?mealOf(gi[0]):"";gi.forEach(x=>{x.t=v;if(keep){if(keep===mealName(v))delete x.m;else x.m=keep}});saveDay(st.date)}break}
    case"hwDue":if(/^\d{4}-\d\d-\d\d$/.test(v)||v===""){get("hw").items.forEach(x=>{if(x.id===el.dataset.id){x.due=v;if(!v)x.time="";delete x.gc}});touch("hw")}break;
    case"artPages":{arts().forEach(x=>{if(String(x.id)===el.dataset.id){const n=Math.max(0,Math.min(99999,Math.round(+v)||0));if(n)x.pages=n;else{delete x.pages;delete x.page}}});touch("core");requestRender();break}
    case"artPage":{if(v!==""&&isFinite(+v))artMove(el.dataset.id,+v);break}
    case"artT":{arts().forEach(x=>{if(String(x.id)===el.dataset.id&&v)x.t=v.slice(0,200)});touch("core");requestRender();break}
    case"artU":{arts().forEach(x=>{if(String(x.id)===el.dataset.id){let u=v;if(u&&!/^https?:\/\//i.test(u)&&/^[\w-]+(\.[\w-]+)+/.test(u))u="https://"+u;if(!u)delete x.u;else if(okUrl(u))x.u=u.slice(0,600)}});touch("core");requestRender();break}
    case"hwNote":{const x=hwOne(el.dataset.id);if(x){x.note=String(el.value).slice(0,4000);touch("hw")}break}
    case"hwStepText":{const x=hwOne(el.dataset.id);if(x){(x.steps||[]).forEach(r=>{if(String(r.id)===el.dataset.x)r.t=v.slice(0,200)});touch("hw")}break}
    case"hwTitle":if(v){get("hw").items.forEach(x=>{if(x.id===el.dataset.id)x.title=v.slice(0,200)});touch("hw")}break;
    case"wdDue":if(/^\d{4}-\d\d-\d\d$/.test(v)||v===""){wItems("dl").forEach(x=>{if(String(x.id)===el.dataset.id){x.due=v;if(!v)x.time="";delete x.gc}});touch("work")}break;
    case"wdTitle":if(v){wItems("dl").forEach(x=>{if(String(x.id)===el.dataset.id)x.title=v.slice(0,200)});touch("work")}break;
    case"wdProj":wItems("dl").forEach(x=>{if(String(x.id)===el.dataset.id)x.proj=v.slice(0,60)});touch("work");break;
    case"wgTitle":{const w=st.wedit;if(!w)break;day=dayW(w.d);day.sched=day.sched||{};if(v.trim())day.sched[w.h]=v.slice(0,200);else delete day.sched[w.h];saveDay(w.d);drawWG(weekDays());break}
    case"wgStart":{const w=st.wedit;if(!w)break;day=dayW(w.d);day.times=day.times||{};if(okT(v)&&v!==pad(w.h)+":00")day.times[w.h]=v;else delete day.times[w.h];saveDay(w.d);drawWG(weekDays());break}
    case"wgEnd":{const w=st.wedit;if(!w)break;day=dayW(w.d);day.ends=day.ends||{};if(okT(v))day.ends[w.h]=v;else delete day.ends[w.h];saveDay(w.d);drawWG(weekDays());break}
    case"waterGoal":{const n=Math.round(+v);if(n>=1&&n<=30){get("core").waterGoal=n;touch("core")}break}
    case"bookPage":{if(v!==""&&isFinite(+v))bookMove(el.dataset.id,+v);break}
    case"sleepGoal":{const n=+v;if(n>=4&&n<=12){get("core").sleepGoal=Math.round(n*2)/2;touch("core")}break}
    case"sleepT":{const k=el.dataset.k==="w"?"w":"b";day=dayW(TODAY);day.sleep=day.sleep&&typeof day.sleep==="object"?day.sleep:{};if(okT(v))day.sleep[k]=v;else delete day.sleep[k];if(!day.sleep.b&&!day.sleep.w)delete day.sleep;saveDay(TODAY);rSleep();break}
    case"wdTime":wItems("dl").forEach(x=>{if(String(x.id)===el.dataset.id)x.time=okT(v)?v:""});touch("work");break;
    case"meal":{const d=el.dataset.d,kk=el.dataset.k==="d"?"d":"l";day=dayW(d);day.meal=day.meal&&typeof day.meal==="object"?day.meal:{};if(v)day.meal[kk]=v.slice(0,120);else delete day.meal[kk];saveDay(d);break}
    case"exName":{const x=exOne(el.dataset.id);if(x){x.name=v.slice(0,60);touch("core");const g=exGradeOf(x);if(g){g.title=x.name;touch("grades")}}break}
    case"exCourse":case"exCourseNew":{const x=exOne(el.dataset.id);if(!x)break;if(el.dataset.in==="exCourseNew"&&!v)break;const g=exGradeOf(x);x.course=v.slice(0,60);touch("core");if(g){if(x.course){g.course=x.course;touch("grades")}else exSyncGrade(x,null)}if(el.dataset.in==="exCourse"){el.blur();requestRender()}break}
    case"exTime":{const x=exOne(el.dataset.id);if(x){x.time=okT(v)?v:"";touch("core")}break}
    case"exWhere":{const x=exOne(el.dataset.id);if(x){x.where=v.slice(0,80);touch("core")}break}
    case"exAbout":{const x=exOne(el.dataset.id);if(x){x.about=String(el.value).slice(0,2000);touch("core")}break}
    case"exReadText":{const x=exOne(el.dataset.id);if(x){(x.read||[]).forEach(r=>{if(String(r.id)===el.dataset.x)r.t=v.slice(0,200)});touch("core")}break}
    case"exScore":case"exWeight":{const x=exOne(el.dataset.id);if(!x)break;const sc=document.querySelector('#v-exam [data-in=exScore]'),we=document.querySelector('#v-exam [data-in=exWeight]'),s=sc?parseFloat(sc.value):NaN,w=we?parseFloat(we.value):NaN;x.weight=isFinite(w)?Math.max(0,Math.min(100,w)):0;touch("core");exSyncGrade(x,isFinite(s)?s:null,isFinite(w)?w:0);break}
    case"exDate":exList().forEach(x=>{if(String(x.id)===el.dataset.id)x.date=DATE_RE.test(v)?v:""});touch("core");break;
    case"repText":repList().forEach(x=>{if(String(x.id)===el.dataset.id)x.t=v.slice(0,120)});touch("core");break;
    case"repFrom":repList().forEach(x=>{if(String(x.id)===el.dataset.id)x.from=DATE_RE.test(v)?v:""});touch("core");break;
    case"repTo":repList().forEach(x=>{if(String(x.id)===el.dataset.id)x.to=DATE_RE.test(v)?v:""});touch("core");break;
    case"shopText":shopItems().forEach(x=>{if(String(x.id)===el.dataset.id)x.t=v.slice(0,120)});touch("core");break;
    case"wtText":wItems("tasks").forEach(x=>{if(String(x.id)===el.dataset.id)x.t=v.slice(0,300)});touch("work");break;
    case"hwTime":get("hw").items.forEach(x=>{if(x.id===el.dataset.id)x.time=okT(v)?v:""});touch("hw");break;
    case"energy":{const n=+v;dayW(st.date).energy=n;saveDay(st.date);const f=$("#efill");f.style.width=n+"%";f.classList.toggle("low",n<25);f.innerHTML="<span>"+n+"%</span>";$("#eword").textContent=eword(n);break}
    case"cyLen":get("cycle").len=v===""?28:+v;touch("cycle");rBody();rMonth();break;
    case"cyPlen":get("cycle").plen=v===""?5:+v;touch("cycle");rBody();rMonth();break;
  }
});
document.addEventListener("submit",e=>{
  const f=e.target.closest("[data-form]");if(!f)return;e.preventDefault();
  const val=n=>(f.elements[n]?f.elements[n].value:"").trim(),core=get("core");let refocus=null;
  switch(f.dataset.form){
    case"hwLink":{const x=hwOne(f.dataset.id);let u=val("u").trim();if(u&&!/^https?:\/\//i.test(u)&&/^[\w-]+(\.[\w-]+)+/.test(u))u="https://"+u;const er=$("#hwLinkErr");if(!x||!okUrl(u)){if(er)er.hidden=false;return}x.links=Array.isArray(x.links)?x.links:[];x.links.push({id:uid6(),u:u.slice(0,600),t:val("t").slice(0,80)});touch("hw");if(document.activeElement)document.activeElement.blur();break}
    case"hwStep":{const x=hwOne(f.dataset.id),t=val("t").slice(0,200);if(!x||!t)return;x.steps=Array.isArray(x.steps)?x.steps:[];x.steps.push({id:uid6(),t:t,d:false});touch("hw");if(document.activeElement)document.activeElement.blur();refocus="#hwStepNew";break}
    case"article":{const t=val("t").slice(0,200);let u=val("u");if(u&&!/^https?:\/\//i.test(u)&&/^[\w-]+(\.[\w-]+)+/.test(u))u="https://"+u;if(!t&&!okUrl(u))return;const rdNow=!!(e.submitter&&e.submitter.dataset&&e.submitter.dataset.read);core.articles=arts();const it={id:uid6(),t:t||u.replace(/^https?:\/\//i,"").slice(0,80),d:rdNow};if(okUrl(u))it.u=u.slice(0,600);if(rdNow)it.on=TODAY;core.articles.push(it);touch("core");if(document.activeElement)document.activeElement.blur();break}
    case"readAdd":{const t=val("title").slice(0,200);
      if(f.dataset.kind==="article"){let u=val("u");if(u&&!/^https?:\/\//i.test(u)&&/^[\w-]+(\.[\w-]+)+/.test(u))u="https://"+u;if(!t&&!okUrl(u))return;const rdNow=!!(f.elements.done&&f.elements.done.checked);core.articles=arts();const it={id:uid6(),t:t||u.replace(/^https?:\/\//i,"").slice(0,80),d:rdNow};if(okUrl(u))it.u=u.slice(0,600);if(rdNow)it.on=TODAY;const ap=Math.max(0,Math.min(99999,Math.round(+val("apages"))||0));if(ap)it.pages=ap;core.articles.push(it)}
      else{if(!t)return;const pg=Math.max(0,Math.min(99999,Math.round(+val("pages"))||0));core.books=books();core.books.push({id:uid6(),title:t.slice(0,120),genre:val("genre").slice(0,40),why:(val("why")||"For fun").slice(0,40),pages:pg,page:0})}
      if(document.activeElement)document.activeElement.blur();$("#addPop").hidden=true;f.reset();touch("core");break}
    case"quote":{const b=ownerOf(f.dataset.id),t=val("q").replace(/\s+/g," ").slice(0,700);if(!b||!t)return;b.quotes=Array.isArray(b.quotes)?b.quotes:[];b.quotes.push({id:uid6(),t:t,p:val("p").replace(/[^0-9a-zA-Z]/g,"").slice(0,6)});st.qEnd=true;if(document.activeElement)document.activeElement.blur();$("#quotePop").hidden=true;f.reset();touch("core");break}
    case"exRead":{const x=exOne(f.dataset.id),t=val("t").slice(0,200);if(!x||!t)return;x.read=Array.isArray(x.read)?x.read:[];x.read.push({id:uid6(),t:t,d:false});touch("core");if(document.activeElement)document.activeElement.blur();refocus="#exReadNew";break}
    case"exam":{const n=val("n").slice(0,60),d=val("d");if(!n||!DATE_RE.test(d))return;st.cdOpen=false;const nid=uid6();if(f.closest("#cdRow"))st.examNew=nid;exList().push({id:nid,name:n,date:d});touch("core");if(document.activeElement)document.activeElement.blur();refocus="#exNew";break}
    case"repeat":{const t=val("t").slice(0,120);if(!t)return;repList().push({id:uid6(),t:t,days:[1,2,3,4,5],from:"",to:""});touch("core");if(document.activeElement)document.activeElement.blur();refocus="#repNew";break}
    case"shop":{if(!val("t"))return;shopItems().push({id:uid6(),t:val("t").slice(0,120),d:false});touch("core");refocus="#shopNew";break}
    case"gclient":{const v=val("id");if(!/\.apps\.googleusercontent\.com$/.test(v)){toast("That doesn’t look like a client ID. It ends with .apps.googleusercontent.com");return}lsSet(LS+"gclient",v);break}
    case"todo":{if(!val("t"))return;const day=dayW(st.date);(day.todo=day.todo||[]).push({id:uid6(),t:val("t"),d:false});saveDay(st.date);refocus="#todoNew";break}
    case"habit":if(!val("name"))return;core.habits.push({id:uid6(),name:val("name"),group:f.dataset.group});touch("core");break;
    case"med":if(!val("name"))return;core.meds=Array.isArray(core.meds)?core.meds:[];core.meds.push({id:uid6(),name:val("name").slice(0,80),time:okT(val("time"))?val("time"):""});touch("core");break;
    case"feel":{const n=val("name").slice(0,30);if(!n)return;core.feels=myFeels();if(!core.feels.some(x=>x.name.toLowerCase()===n.toLowerCase()))core.feels.push({id:uid6(),name:n});touch("core");refocus="#feelNew";break}
    case"wd":{if(!val("title"))return;const w=get("work");w.dl=wItems("dl");const due=/^\d{4}-\d\d-\d\d$/.test(val("due"))?val("due"):"";w.dl.push({id:uid6(),title:val("title").slice(0,200),proj:val("proj").slice(0,80),due:due,time:due&&okT(val("time"))?val("time"):"",done:false});touch("work");break}
    case"wtask":{const t=val("t").slice(0,300);if(!t)return;const w=get("work");w.tasks=wItems("tasks");w.tasks.push({id:uid6(),t:t,d:false});touch("work");refocus="#wtNew";break}
    case"widea":{const t=val("t").slice(0,300);if(!t)return;const w=get("work");w.ideas=wItems("ideas");w.ideas.push({id:uid6(),t:t});touch("work");refocus="#wiNew";break}
    case"book":{const t=val("title").slice(0,120);if(!t)return;const pg=Math.max(0,Math.min(99999,Math.round(+val("pages"))||0));core.books=books();core.books.push({id:uid6(),title:t,genre:val("genre").slice(0,40),why:(val("why")||"For fun").slice(0,40),pages:pg,page:0});touch("core");break}
    case"foodAdd":{const x=val("x").slice(0,300);if(!x)return;const n=new Date(),t=st.date===TODAY?pad(n.getHours())+":"+pad(n.getMinutes()):"12:00";foodItemsW(st.date).push({id:uid6(),t:t,x:x,f:[]});saveDay(st.date);refocus="#foodNew";break}
    case"foodWord":{const w=val("w").slice(0,30),g=val("g");if(!w||!FG[g])return;core.foodWords=myWords();if(!core.foodWords.some(x=>x.w.toLowerCase()===w.toLowerCase()))core.foodWords.push({id:uid6(),w:w,g:g});touch("core");break}
    case"hw":if(!val("title"))return;get("hw").items.push({id:uid6(),title:val("title"),course:val("course"),due:val("due"),time:val("due")&&okT(val("time"))?val("time"):"",done:false,sub:false});touch("hw");break;
    case"grade":{const s=parseFloat(val("score"));if(!val("course")||!isFinite(s))return;get("grades").items.push({id:uid6(),course:val("course"),title:val("title"),score:s,weight:parseFloat(val("weight"))||0});touch("grades");break}
    case"cycle":{const d=val("d"),c=get("cycle");if(!/^\d{4}-\d\d-\d\d$/.test(d)||d>TODAY)return;c.starts=c.starts||[];if(c.starts.indexOf(d)<0)c.starts.push(d);touch("cycle");break}
    case"bucket":{if(!val("t"))return;const s=f.dataset.s;core.bucket=core.bucket||{};(core.bucket[s]=core.bucket[s]||[]).push({id:uid6(),t:val("t"),d:false});touch("core");refocus="#bkNew";break}
    case"playlist":{const u=val("url");if(!/^https:\/\/\S+$/.test(u)){$("#plErr").hidden=false;return}const it={id:uid6(),name:val("name"),url:u};(core.playlists=core.playlists||[]).push(it);touch("core");fetchTitle(it.id,u);break}
  }
  pendingRender=false;render();
  if(st.examNew){st.exam=st.examNew;st.examNew=null;rExam();go("exam");window.scrollTo(0,0);return}
  if(refocus){const r=$(refocus);if(r)r.focus()}
});

/* once "+ date" or "+ time" has a value and the picker is closed, redraw so it turns into a normal field */
document.addEventListener("focusout",e=>{if(e.target&&e.target.closest&&e.target.closest(".addt")&&e.target.value){pendingRender=false;setTimeout(render,0)}});
document.addEventListener("change",e=>{
  if(e.target&&e.target.dataset&&e.target.dataset.ch==="hwCourse"){const v=String(e.target.value||"").trim().slice(0,60);get("hw").items.forEach(x=>{if(x.id===e.target.dataset.id)x.course=v});touch("hw");e.target.blur();pendingRender=false;requestRender();return}
  if(e.target&&e.target.dataset&&e.target.dataset.ch==="foodM"){const ids=gIds(e.target),gi=foodItemsW(st.date).filter(x=>ids.indexOf(String(x.id))>=0);if(gi.length&&MEALN.indexOf(e.target.value)>=0){gi.forEach(it=>{if(e.target.value===mealName(it.t))delete it.m;else it.m=e.target.value});saveDay(st.date)}e.target.blur();pendingRender=false;requestRender();return}
  const t=e.target;if(t&&t.dataset&&t.dataset.ch==="grCourse"){const nw=t.value.trim().slice(0,60),old=t.dataset.c;if(nw&&nw!==old){const g=get("grades");g.items.forEach(x=>{if(x.course===old)x.course=nw});if(g.courses&&g.courses[old]&&!g.courses[nw]){g.courses[nw]=g.courses[old];delete g.courses[old]}if(OPENC[old]){delete OPENC[old];OPENC[nw]=1;try{localStorage.setItem(LS+"uiCourses",JSON.stringify(OPENC))}catch(e){}}touch("grades")}setTimeout(()=>{pendingRender=false;requestRender()},80);return}
  if(t&&t.dataset&&/^(gr(Title|Score|Weight|Exam|Target)|(hw|wd)(Due|Time)|sleepT|waterGoal|bookPage|sleepGoal)$/.test(t.dataset.in||"")){setTimeout(()=>{pendingRender=false;requestRender()},80);return}
  if(e.target&&e.target.dataset&&(/^food/.test(e.target.dataset.in||"")||e.target.dataset.in==="sched"))setTimeout(()=>{pendingRender=false;requestRender()},80)});
/* trackpad pinch (arrives as ctrl+wheel, or gesture events in Safari) zooms the page a few percent and makes it slide around */
window.addEventListener("wheel",e=>{if(e.ctrlKey)e.preventDefault()},{passive:false});
["gesturestart","gesturechange"].forEach(n=>document.addEventListener(n,e=>e.preventDefault()));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#setPanel").hidden)$("#setPanel").hidden=true});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#addPop").hidden){$("#addPop").hidden=true;return}if(e.key==="Escape"&&!$("#quotePop").hidden){$("#quotePop").hidden=true;return}if(e.key==="Escape"&&st.bookOpen){st.bookOpen=false;st.art=null;if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();rRead(weekDays())}});
gReturn();gSilent();
window.addEventListener("hashchange",route);
["core","hw","grades","cycle","work","covers"].forEach(get);
route();render();pwaCalInit();driveInit();remInit();hwcInit();
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
(get("core").playlists||[]).forEach(p=>{if(!p.thumb||!p.name)fetchTitle(p.id,p.url)});

})();
