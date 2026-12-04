import http from 'node:http';
import { chromium } from 'playwright';
import { timingSafeEqual } from 'node:crypto';
const port=Number(process.env.PORT||10000);
const key=process.env.BROWSER_TEST_KEY;
if(!key || key.length<24) throw Error('Set BROWSER_TEST_KEY to a random value of at least 24 characters');
let busy=false,last=0;
const html='<!doctype html><meta charset="utf-8"><title>GradeSync synthetic browser test</title><style>body{font:16px system-ui;background:#eaece6;color:#203b35;max-width:640px;margin:60px auto;padding:20px}button,input{font:inherit;padding:10px}pre{white-space:pre-wrap;background:#fff;padding:16px}</style><h1>Browser compatibility test</h1><p>Fictional data only. No school login or real grades are accepted.</p><form><label>Test access key <input type="password" id="key" required></label> <button>Run test</button></form><pre id="result">Ready</pre><script>document.querySelector("form").onsubmit=async e=>{e.preventDefault();const b=document.querySelector("button");b.disabled=true;document.querySelector("pre").textContent="Testing…";try{const r=await fetch("/test",{method:"POST",headers:{Authorization:"Bearer "+document.querySelector("input").value}});document.querySelector("pre").textContent=JSON.stringify(await r.json(),null,2)}catch(e){document.querySelector("pre").textContent=e.message}finally{b.disabled=false}}</script>';
const mock='<title>Fictional portal</title><button id="enter" onclick="document.querySelector(\'#grades\').hidden=false">Open sample grades</button><div id="grades" hidden><table><tr><td>Sample course</td><td>A</td></tr></table></div>';
const server=http.createServer(async(req,res)=>{
 const send=(status,data,type='application/json')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});res.end(type==='application/json'?JSON.stringify(data):data)};
 if(req.method==='GET'&&req.url==='/health')return send(200,{ok:true});
 if(req.method==='GET'&&req.url==='/')return send(200,html,'text/html; charset=utf-8');
 if(req.method!=='POST'||req.url!=='/test')return send(404,{error:'Not found'});
 const actual=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+key);
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(401,{error:'Invalid test key'});
 if(busy||Date.now()-last<30000)return send(429,{error:'One test at a time; retry after 30 seconds'});
 busy=true;last=Date.now();let browser;const start=Date.now();
 try{
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],timeout:30000});
 const context=await browser.newContext();
 // Prevent all external requests. This is a synthetic test only.
 await context.route('**/*',route=>route.abort());
 const page=await context.newPage();page.setDefaultTimeout(10000);
 await page.setContent(mock);
 await page.locator('#enter').click();
 await page.locator('#grades').waitFor({state:'visible'});
 const grades=await page.locator('#grades td').allTextContents();
 if(grades.join('|')!=='Sample course|A')throw Error('Synthetic extraction mismatch');
 await context.close();
 send(200,{passed:true,syntheticGrades:grades,elapsedMs:Date.now()-start,nodeRssMB:Math.round(process.memoryUsage().rss/1048576),note:'Node memory only; Chromium memory is not included. No real authentication or remote user interaction tested.'});
 }catch(e){console.error('Synthetic test failed:',e.message);send(500,{passed:false,error:'Browser test failed; inspect Render logs'})}
 finally{if(browser)await browser.close().catch(()=>{});busy=false;}
});
server.listen(port,'0.0.0.0',()=>console.log('Synthetic browser test listening on '+port));
