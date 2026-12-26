'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {checkRef,checkHistory,execute} = require('./release.cjs');
const {fromTag} = require('./version.cjs');
const {verifyIdentity,certificate,appId,signCI} = require('./sign.cjs');
const {selectRelease} = require('../apk/updates.js');
const tag = 'apk-v1.0.5', sha = '9'.repeat(40);
const env = {GITHUB_REPOSITORY:'insomnia8848/elstool',GITHUB_EVENT_NAME:'push',GITHUB_REF_TYPE:'tag',
  GITHUB_REF:'refs/tags/'+tag,GITHUB_REF_NAME:tag,GITHUB_SHA:sha};
const config = fromTag(tag);
const asset = {name:'Elstool.apk',size:4,state:'uploaded',browser_download_url:config.releases+'/download/'+tag+'/Elstool.apk'};
const published = {tag_name:tag,draft:false,prerelease:false,assets:[asset]};
function valid(...args){
  if(args[0]==='rev-parse') return sha;
  assert.deepEqual(args,['merge-base','--is-ancestor',sha,'refs/remotes/origin/mobile']);
  return '';
}

test('only tag pushes; the one-off workflow is absent',()=>{
  const dir=path.resolve(__dirname,'../.github/workflows');
  const yaml=fs.readFileSync(path.join(dir,'mobile-release.yml'),'utf8');
  assert(!fs.existsSync(path.join(dir,'mobile-1.0.4.yml')));
  assert.match(yaml,/on:\s+push:\s+tags:/);
  assert(yaml.includes("'apk-v[0-9]+.[0-9]+.[0-9]+'"));
  assert(!/branches:|workflow_dispatch:|apk-v1\.0\.4|--clobber/.test(yaml));
  assert(yaml.includes('github.event.created && !github.event.deleted && !github.event.forced'));
  assert(yaml.indexOf('release.cjs check') < yaml.indexOf('secrets.ANDROID_KEYSTORE_BASE64'));
  assert(yaml.indexOf('android/sign.cjs') < yaml.indexOf('release.cjs publish'));
});

test('strict tag, monotonic integer versionCode and update detection',()=>{
  for(const bad of ['v1.1.0','apk-v01.1.2','apk-v1.2','apk-v1.0.5-alpha','apk-v1.0.5+1','apk-v1.1000.1','apk-v0.0.0','apk-v1.0.5\n','apk-v1.2.3.4'])
    assert.throws(()=>fromTag(bad),bad);
  const old = fromTag('apk-v1.0.4');
  assert.equal(old.versionCode,1000004);
  assert.equal(config.versionCode,1000005);
  assert.equal(config.versionName,'1.0.5');
  assert(fromTag('apk-v1.10.0').versionCode>fromTag('apk-v1.9.999').versionCode);
  assert(fromTag('apk-v2.0.0').versionCode>fromTag('apk-v1.999.999').versionCode);
  assert.equal(selectRelease(old,[published]).release.download,asset.browser_download_url);
  assert.equal(selectRelease(config,[published]).status,'current');
});

test('reject branch pushes, forks, mismatched commits and commits outside mobile',()=>{
  assert.deepEqual(checkRef(env,valid),config);
  for(const change of [{GITHUB_REF_TYPE:'branch'},{GITHUB_REF:'refs/heads/mobile'},
    {GITHUB_REPOSITORY:'other/project'},{GITHUB_EVENT_NAME:'pull_request'}])
    assert.throws(()=>checkRef({...env,...change},valid));
  assert.throws(()=>checkRef(env,(...a)=>a[1]==='--verify'?'a'.repeat(40):sha));
  assert.throws(()=>checkRef(env,(...a)=>{if(a[0]==='merge-base')throw Error('unreachable');return sha}),/unreachable/);
});

test('history protects 1.0.4, drafts, duplicate and lower versions',()=>{
  assert.throws(()=>checkHistory(fromTag('apk-v1.0.4'),[{tag_name:'apk-v1.0.4'}]));
  for(const r of [published,{...published,draft:true},{...published,prerelease:true},{tag_name:'apk-v1.1.0'}])
    assert.throws(()=>checkHistory(config,[r]));
  checkHistory(config,[{tag_name:'web-v20.1.0'},{tag_name:'apk-v1.1.0',prerelease:true}]);
});

test('no key generation; reject incorrect signing identity, version and package',()=>{
  const info="package: name='"+appId+"' versionCode='1000005' versionName='1.0.5'";
  const report='Signer #1 certificate SHA-256 digest: '+certificate+'\n'+
    [2,3].map(n=>'Verified using v'+n+' scheme (APK Signature Scheme v'+n+'): true').join('\n');
  verifyIdentity(config,info,report);
  for(const wrong of [info.replace(appId,'other.app'),info.replace('1000005','1000004'),info.replace('1.0.5','1.0.4')])
    assert.throws(()=>verifyIdentity(config,wrong,report));
  assert.throws(()=>verifyIdentity(config,info,report.replace(certificate,'00')));
  assert.throws(()=>verifyIdentity(config,info,report.replace('true','false')));
  if(!process.env.ANDROID_KEYSTORE_BASE64) assert.throws(()=>signCI(tag,'unused'),/Missing ANDROID/);
});

test('mock publish: paginated check, verified existing tag, fixed file and refusal on rerun',()=>{
  const bytes=Buffer.from('test'), releases=[[{tag_name:'apk-v1.0.4'}],[]];
  let writes=0;
  function fake(...args){
    if(args[0]==='api' && args.includes('--paginate'))return JSON.stringify(releases);
    if(args[0]==='release'){
      assert.deepEqual(args.slice(0,4),['release','create',tag,path.join('releases',tag,'Elstool.apk')]);
      assert(args.includes('--verify-tag') && !args.includes('--clobber'));
      writes++;
      releases[1].push(published);
      return '';
    }
    assert.equal(args[1],'repos/'+env.GITHUB_REPOSITORY+'/releases/tags/'+tag);
    return JSON.stringify({...published,assets:[{...asset,digest:'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex')}]});
  }
  execute('check',env,valid,fake);assert.equal(writes,0);
  execute('publish',env,valid,fake,()=>bytes);
  assert.throws(()=>execute('publish',env,valid,fake,()=>bytes),/already exists/);
  assert.equal(writes,1);
});
