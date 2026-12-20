import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
const PROJECT='taskflow-dashboard-36518';
const UID='B3OH7ScWKjWPGrOtkJ2eGF7WfGy2';
const origin='https://sqs-taskflow.vercel.app';
const redirect=origin+'/api/calendar?action=callback';
const SCOPE='https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly openid email';
const b64=x=>Buffer.from(x).toString('base64url');
const hash=x=>createHash('sha256').update(x).digest('hex');
const random=()=>b64(randomBytes(32));
function err(status,message){return Object.assign(new Error(message),{status});}
function config(){
  const sa=JSON.parse(process.env.TF_FIREBASE_SERVICE_ACCOUNT||'{}');
  const key=Buffer.from(process.env.TF_CALENDAR_ENCRYPTION_KEY||'','base64');
  if(sa.project_id!==PROJECT||!sa.private_key||!process.env.TF_GOOGLE_CLIENT_ID||!process.env.TF_GOOGLE_CLIENT_SECRET||key.length!==32)throw err(503,'Calendar server setup is incomplete.');
  const app=getApps()[0]||initializeApp({credential:cert(sa),projectId:PROJECT});
  return {db:getFirestore(app),auth:getAuth(app),key};
}
function seal(value,key){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return [b64(iv),b64(c.update(JSON.stringify(value))),b64(c.final()),b64(c.getAuthTag())].join('.');}
function unseal(value,key){const [iv,a,b,tag]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);return JSON.parse(Buffer.concat([d.update(a),d.update(b),d.final()]).toString());}
async function google(url,token,options={}){
  const response=await fetch(url,{...options,headers:{...(options.headers||{}),Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw err(response.status===401?409:response.status,'Google Calendar request failed ('+response.status+').');
  return data;
}
async function token(params){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({...params,client_id:process.env.TF_GOOGLE_CLIENT_ID,client_secret:process.env.TF_GOOGLE_CLIENT_SECRET}),signal:AbortSignal.timeout(12000)});
  const d=await r.json();if(!r.ok||!d.access_token)throw err(409,'Google Calendar authorization expired or failed. Reconnect.');
  return d;
}
const base='https://www.googleapis.com/calendar/v3/';
async function pages(url,access,max=20){
  const output=[];let next='';
  for(let i=0;i<max;i++){
    const u=new URL(url);if(next)u.searchParams.set('pageToken',next);
    const data=await google(u,access);output.push(...(data.items||[]));next=data.nextPageToken;
    if(!next)return output;
  }throw err(413,'Calendar range too large. No partial results displayed.');
}
function calendarPath(id){return base+'calendars/'+encodeURIComponent(id)+'/events';}
function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
function nextDay(value){return new Date(Date.parse(value)+86400000).toISOString().slice(0,10);}
function safeLink(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.google.com'&&u.pathname.startsWith('/calendar/')||u.protocol==='https:'&&u.hostname==='calendar.google.com'?u.href:'';}catch{return '';}}
function eventPayload(t){const date=t.dueDate||t.startDate;if(!validDate(date)||!t.title||String(t.title).length>1000)throw err(400,'Task needs a valid date and title.');
  return {summary:(t.done?'✓ ':'')+t.title,start:{date},end:{date:nextDay(date)},description:'Managed by TaskFlow. Open TaskFlow to edit or complete this task.',extendedProperties:{private:{taskflowOwner:UID,taskflowTask:String(t.id)}}};}
function eventId(id){return 'tf'+hash(UID+':'+String(id)).slice(0,48);}
function localEventPayload(e){
  const date=e.date,endDate=e.endDate||date;
  if(!validDate(date)||!validDate(endDate)||endDate<date||typeof e.title!=='string'||!e.title.trim()||e.title.length>1000)throw err(400,'Event needs a valid title and date range.');
  const payload={summary:e.title.trim(),description:'Managed by TaskFlow. Edit in TaskFlow and choose Save & update Google.',extendedProperties:{private:{taskflowOwner:UID,taskflowLocalEvent:String(e.id)}}};
  if(e.allDay===true){payload.start={date};payload.end={date:nextDay(endDate)};}
  else{
    const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if(!time.test(e.time||'')||!time.test(e.endTime||'')||`${endDate}T${e.endTime}`<=`${date}T${e.time}`)throw err(400,'Timed event needs a valid start and a later end.');
    payload.start={dateTime:date+'T'+e.time+':00+08:00',timeZone:'Asia/Singapore'};
    payload.end={dateTime:endDate+'T'+e.endTime+':00+08:00',timeZone:'Asia/Singapore'};
  }
  return payload;
}
function localEventId(id){return 'te'+hash(UID+':event:'+String(id)).slice(0,48);}
export {eventPayload,eventId,localEventPayload,localEventId,validDate,nextDay,safeLink};
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const action=typeof req.query?.action==='string'?req.query.action:'';
  const callback=action==='callback';
  try{
    if(callback?req.method!=='GET':req.method!=='POST')throw err(405,'Method not allowed.');
    const {db,auth,key}=config(),ref=db.collection('taskflowCalendarPrivate').doc(UID);
    if(callback){
      const state=String(req.query.state||'');
      if(!/^[a-zA-Z0-9_-]{43}$/.test(state))throw err(400,'Invalid authorization state.');
      const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-tfcal='));
      if(!cookie||cookie.slice('__Host-tfcal='.length)!==state)throw err(400,'Authorization browser mismatch.');
      const pending=ref.collection('oauth').doc(hash(state));
      const p=await db.runTransaction(async tx=>{const s=await tx.get(pending);if(!s.exists||s.data().expires<Date.now())throw err(400,'Authorization expired.');tx.delete(pending);return s.data();});
      if(req.query.error||typeof req.query.code!=='string')throw err(400,'Google authorization cancelled.');
      const d=await token({code:req.query.code,grant_type:'authorization_code',redirect_uri:redirect,code_verifier:p.verifier});
      const u=await google('https://openidconnect.googleapis.com/v1/userinfo',d.access_token);
      if(u.email_verified!==true||String(u.email).toLowerCase()!==p.email)throw err(403,'Use the same Google account as TaskFlow.');
      if(!d.refresh_token)throw err(409,'No offline permission received. Reconnect.');
      if(!String(d.scope||'').includes('https://www.googleapis.com/auth/calendar.events')||!String(d.scope||'').includes('https://www.googleapis.com/auth/calendar.calendarlist.readonly'))throw err(403,'Calendar permissions were not granted.');
      await ref.set({credential:seal({refresh:d.refresh_token,access:d.access_token,expiry:Date.now()+Number(d.expires_in||3600)*1000},key),email:u.email,updated:Date.now()},{merge:true});
      res.setHeader('Set-Cookie','__Host-tfcal=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
      return res.redirect(303,origin+'/?calendar=connected');
    }
    if(req.headers.origin!==origin)throw err(403,'Invalid origin.');
    const jwt=String(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];
    if(!jwt)throw err(401,'Sign in to TaskFlow.');
    let user;try{user=await auth.verifyIdToken(jwt,true);}catch{throw err(401,'Sign in again.');}
    if(user.uid!==UID||user.email_verified!==true||user.firebase?.sign_in_provider!=='google.com')throw err(403,'Not authorized.');
    const body=typeof req.body==='object'&&req.body?req.body:{};
    if(action==='connect'){
      const state=random(),verifier=random();
      await ref.collection('oauth').doc(hash(state)).set({verifier,expires:Date.now()+600000,email:String(user.email).toLowerCase()});
      const p=new URLSearchParams({client_id:process.env.TF_GOOGLE_CLIENT_ID,redirect_uri:redirect,response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent select_account',login_hint:user.email,state,code_challenge:b64(createHash('sha256').update(verifier).digest()),code_challenge_method:'S256'});
      res.setHeader('Set-Cookie','__Host-tfcal='+state+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600');
      return res.json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+p});
    }
    const record=(await ref.get()).data()||{};
    if(action==='status')return res.json({connected:!!record.credential,email:record.email||'',taskCalendar:record.taskCalendar||''});
    if(!record.credential)throw err(409,'Connect Google Calendar first.');
    let credentials=unseal(record.credential,key);
    if(credentials.expiry<Date.now()+60000){
      const fresh=await token({grant_type:'refresh_token',refresh_token:credentials.refresh});
      credentials={refresh:fresh.refresh_token||credentials.refresh,access:fresh.access_token,expiry:Date.now()+Number(fresh.expires_in||3600)*1000};
      await ref.update({credential:seal(credentials,key)});
    }
    const access=credentials.access;
    if(action==='disconnect'){
      const revoke=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token:credentials.refresh}),signal:AbortSignal.timeout(12000)});
      if(!revoke.ok&&revoke.status!==400)throw err(502,'Google revocation failed. Retry.');
      await ref.delete();return res.json({connected:false});
    }
    const calendars=async()=>pages(base+'users/me/calendarList?maxResults=250',access);
    if(action==='calendars'){
      const list=await calendars();return res.json({calendars:list.map(c=>({id:c.id,title:c.summary,role:c.accessRole,selected:!!c.selected,primary:!!c.primary}))});
    }
    if(action==='select'){
      const list=await calendars(),c=list.find(c=>c.id===body.id&&c.summary==='TaskFlow Tasks'&&!c.primary&&c.accessRole==='owner');
      if(!c)throw err(400,'Create a separate calendar named TaskFlow Tasks in Google Calendar first.');
      if(record.taskCalendar&&record.taskCalendar!==c.id)throw err(409,'A different task calendar is already linked. Contact support before changing it.');
      await ref.set({taskCalendar:c.id},{merge:true});return res.json({taskCalendar:c.id});
    }
    if(action==='events'){
      const list=(await calendars()).filter(c=>c.selected||c.primary||c.id===record.taskCalendar);
      if(list.length>20)throw err(413,'Select at most 20 calendars in Google Calendar.');
      const min=new Date(Date.now()-30*86400000).toISOString(),max=new Date(Date.now()+120*86400000).toISOString();
      const events=(await Promise.all(list.map(async c=>{
        const q=new URLSearchParams({timeMin:min,timeMax:max,singleEvents:'true',maxResults:'250',timeZone:'Asia/Singapore'});
        return (await pages(calendarPath(c.id)+'?'+q,access)).filter(e=>e.status!=='cancelled'&&e.extendedProperties?.private?.taskflowOwner!==UID).map(e=>({id:'gc19'+hash(c.id+':'+e.id).slice(0,40),gcalId:e.id,title:e.summary||'Busy',start:e.start,end:e.end,location:e.location||'',calLabel:c.summary,calUrl:safeLink(e.htmlLink),color:/^#[0-9a-f]{6}$/i.test(c.backgroundColor||'')?c.backgroundColor:'#4285f4'}));
      }))).flat();
      return res.json({events,min,max});
    }
    if(action==='publish'||action==='publishEvent'){
      if(!record.taskCalendar)throw err(409,'Choose TaskFlow Tasks calendar first.');
      const local=action==='publishEvent';
      const t=local?body.event:body.task;
      if(!t||!/^[-.a-zA-Z0-9_]{1,100}$/.test(String(t.id??'')))throw err(400,'Invalid item.');
      const ownerKey=local?'taskflowLocalEvent':'taskflowTask';
      const payload=local?localEventPayload(t):eventPayload(t),id=local?localEventId(t.id):eventId(t.id),path=calendarPath(record.taskCalendar);
      let current;try{current=await google(path+'/'+id,access);}catch(e){if(e.status!==404)throw e;}
      let e;
      if(current){
        if(current.extendedProperties?.private?.taskflowOwner!==UID||current.extendedProperties.private[ownerKey]!==String(t.id))throw err(409,'Calendar entry is not owned by TaskFlow.');
        if(current.status==='cancelled')throw err(409,'Calendar entry was deleted. Restore it in Google Calendar before updating.');
        e=await google(path+'/'+id,access,{method:'PATCH',headers:{'If-Match':current.etag},body:JSON.stringify(payload)});
      }else{
        try{e=await google(path,access,{method:'POST',body:JSON.stringify({...payload,id})});}catch(e){if(e.status===409)throw err(409,'Another device published this item. Refresh and retry.');throw e;}
      }
      return res.json({eventId:e.id,link:safeLink(e.htmlLink)});
    }
    throw err(404,'Unknown calendar action.');
  }catch(e){
    const status=Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:500;
    if(callback)return res.redirect(303,origin+'/?calendar=failed');
    return res.status(status).json({error:status===500?'Calendar service failed. Check server configuration.':e.message});
  }
}
