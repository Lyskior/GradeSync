import fs from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { sync } from './sync.mjs';

const url = 'https://zppemtoywcxakjoeantt.supabase.co';
const key = 'sb_publishable_CKEWk_BtJpZy316fepmt9A_lXEAJxmE';

async function request(route, body, token) {
  const response = await fetch(url + route, {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token, Prefer: 'return=minimal' } : {})
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw Error('Supabase request failed (' + response.status + '). Check credentials and database policies.');
  if (!token) return response.json();
}

async function main() {
  if (process.env.RENDER === 'true' || !process.stdin.isTTY) throw Error('Run this command interactively on your own computer, not on Render.');
  console.log('Open PowerSchool and sign in to YOUR OWN school account if requested.');
  await sync();
  const courses = JSON.parse(await fs.readFile(new URL('./data/grades.json', import.meta.url), 'utf8'));
  if (!Array.isArray(courses) || !courses.length || courses.some(c => !c.course || !Array.isArray(c.categories) || !Array.isArray(c.assessments))) throw Error('Invalid grade snapshot; nothing uploaded.');
  let muted = false;
  const output = new Writable({write(chunk, encoding, callback) {
    if (!muted) process.stdout.write(chunk, encoding);
    callback();
  }});
  const rl = createInterface({input:process.stdin,output,terminal:true});
  rl.on('SIGINT', () => {rl.close();process.exit(130);});
  try {
    const email = (await rl.question('GradeSync account email: ')).trim();
    const answer = (await rl.question('Confirm that the extracted PowerSchool grades belong to you and that ' + email + ' is YOUR GradeSync account. Type YES to upload: ')).trim();
    if (answer !== 'YES') {console.log('Upload cancelled.');return;}
    process.stdout.write('GradeSync password (not your school password): ');
    muted = true;
    let password;
    try {password = await rl.question('');}
    finally {muted = false;process.stdout.write('\n');}
    let auth;
    try {auth = await request('/auth/v1/token?grant_type=password', {email,password});}
    finally {password = undefined;}
    if (!auth.access_token || !auth.user?.id) throw Error('Sign-in did not return a valid session.');
    await request('/rest/v1/grade_snapshots', {user_id:auth.user.id,courses}, auth.access_token);
    console.log('Uploaded ' + courses.length + ' courses to your private GradeSync account. Open or refresh gradesync.onrender.com.');
  } finally {rl.close();}
}

main().catch(e => {console.error(e.message);process.exitCode=1;});
