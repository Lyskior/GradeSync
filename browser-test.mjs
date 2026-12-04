import http from 'node:http';
import { chromium } from 'playwright';
import { timingSafeEqual, randomUUID } from 'node:crypto';
const port=Number(process.env.PORT||10000);
const key=process.env.BROWSER_TEST_KEY;
if(!key||key.length<24)throw Error('Set a random BROWSER_TEST_KEY of at least 24 characters');
let session=null,busy=false,last=0;
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GradeSync interactive synthetic test</title><style>body{font:16px system-ui;background:#eaece6;color:#203b35;max-width:780px;margin:40px auto;padding:20px}button,input{font:inherit;padding:10px;margin:4px}pre{white-space:pre-wrap;background:#fff;padding:16px}img{width:100%;border:1px solid #aebcaf}button{cursor:pointer}</style><h1>Interactive browser test</h1><p>Fictional portal only. Do not enter any real school credentials. Synthetic sessions block external websites. The separate portal check only opens the public school page.</p><label>Test access key <input id="key" type="password" autocomplete="off"></label><button id="start">Start session</button><button id="portal">Check public PowerSchool portal</button><div id="controls" hidden><img id="screen" alt="Screenshot of fictional cloud portal"><p>Choose a fictional student and then open sample grades.</p><button data-action="student">Select Sample Student</button><button data-action="enter">Open sample grades</button><button data-action="finish">Extract and close</button><button data-action="cancel">Cancel</button></div><pre id="result">Ready</pre><script>
let id=null, working=false;const $=s=>document.getElementById(s);
async function run(action){if(working)return;working=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{const headers={Authorization:'Bearer '+$('key').value,'X-Test-Session':id||''};const r=await fetch('/'+action,{method:'POST',headers});const data=await r.json();if(!r.ok)throw Error(data.error);if(data.id)id=data.id;if(data.screen){$('screen').src='data:image/png;base64,'+data.screen;$('controls').hidden=false;}if(data.closed){id=null;$('controls').hidden=true;$('screen').removeAttribute('src');}const {screen,...rest}=data;$('result').textContent=JSON.stringify(rest,null,2);}catch(e){$('result').textContent=e.message;}finally{working=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
$('start').onclick=()=>run('start');$('portal').onclick=()=>run('portal');document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>run(b.dataset.action));
</script>`;
const mock=`<!doctype html><style>body{font:22px system-ui;padding:30px;color:#203b35;background:#f8f7f2}button{font:inherit;padding:12px;margin:12px}td{padding:12px;border:1px solid #ccc}</style><h1>Fictional student portal</h1><p>No real accounts or grades.</p><button id="student" onclick="this.disabled=true;document.getElementById('enter').disabled=false;document.getElementById('status').textContent='Sample Student selected'">Sample Student</button><p id="status">Select a fictional student</p><button id="enter" disabled onclick="document.getElementById('grades').hidden=false">Open sample grades</button><div id="grades" hidden><table><tr><td>Sample course</td><td>A</td></tr></table></div>`;
async function close(){const s=session;session=null;if(s){clearTimeout(s.timer);await s.browser.close().catch(()=>{});}}
const server=http.createServer(async(req,res)=>{
 const send=(status,data,type='application/json')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});res.end(type==='application/json'?JSON.stringify(data):data)};
 if(req.method==='GET'&&req.url==='/health')return send(200,{ok:true});
 if(req.method==='GET'&&req.url==='/')return send(200,html,'text/html; charset=utf-8');
 if(req.method!=='POST'||!['/start','/student','/enter','/finish','/cancel','/portal'].includes(req.url))return send(404,{error:'Not found'});
 const actual=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+key);
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(401,{error:'Invalid test key'});
 if(busy)return send(429,{error:'Another operation is running'});
 busy=true;let launching;
 try{
  if(req.url==='/portal'){
   if(session||Date.now()-last<10000)return send(429,{error:'Close the current session or wait ten seconds'});
   last=Date.now();const started=Date.now();
   launching=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],timeout:30000});
   const context=await launching.newContext({serviceWorkers:'block'});
   // Only the public school host; never follow authentication redirects to other origins.
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    return u.origin==='https://kis.powerschool.com'&&route.request().method()==='GET'?route.continue():route.abort();
   });
   const page=await context.newPage();
   let response=null,loaded=false;
   try{response=await page.goto('https://kis.powerschool.com/public/',{waitUntil:'domcontentloaded',timeout:20000});loaded=true;}catch{}
   const title=loaded?await page.title():'';
   const origin=(()=>{try{return new URL(page.url()).origin}catch{return null}})();
   const status=response?.status()??null;
   await launching.close();launching=null;
   return send(200,{closed:true,publicPortalLoaded:loaded&&origin==='https://kis.powerschool.com'&&status>=200&&status<400,httpStatus:status,title,elapsedMs:Date.now()-started,note:'Public page only. External authentication redirects blocked; no credentials or private records accessed.'});
  }
  if(req.url==='/start'){
   if(session||Date.now()-last<10000)return send(429,{error:'One session at a time; wait for it to expire or close'});
   last=Date.now();const started=Date.now();
   launching=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],timeout:30000});
   const context=await launching.newContext({viewport:{width:700,height:460},serviceWorkers:'block'});
   await context.route('**/*',route=>route.abort());
   const page=await context.newPage();page.setDefaultTimeout(8000);
   await page.setContent(mock);
   session={id:randomUUID(),browser:launching,page,started,timer:setTimeout(()=>{void close()},120000)};
   launching=null;
  }else{
   if(!session||req.headers['x-test-session']!==session.id)return send(409,{error:'Session expired or not found; start a new one'});
   if(req.url==='/cancel'){await close();return send(200,{closed:true,cancelled:true});}
   if(req.url==='/student')await session.page.locator('#student').click();
   if(req.url==='/enter')await session.page.locator('#enter').click();
   if(req.url==='/finish'){
    if(!await session.page.locator('#grades').isVisible())return send(409,{error:'Open sample grades first'});
    const grades=await session.page.locator('#grades td').allTextContents();
    const elapsedMs=Date.now()-session.started;await close();
    return send(200,{closed:true,passed:grades.join('|')==='Sample course|A',syntheticGrades:grades,elapsedMs});
   }
  }
  const s=session;const screen=(await s.page.screenshot({timeout:8000})).toString('base64');
  return send(200,{id:s.id,screen,note:'Synthetic session expires after two minutes. No external requests or real credentials.'});
 }catch(e){console.error('Synthetic test error:',e.message);if(launching)await launching.close().catch(()=>{});await close();return send(500,{error:'Test operation failed; inspect Render logs and restart the session'});}
 finally{busy=false;}
});
server.listen(port,'0.0.0.0',()=>console.log('Interactive synthetic browser test listening on '+port));
