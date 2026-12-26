'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {fromTag} = require('./version.cjs');
const {versionCode, selectRelease} = require('../apk/updates.js');

const repo='insomnia8848/elstool';
const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024}).trim();
const git=(...args)=>run('git',...args);
const gh=(...args)=>run('gh',...args);
function checkRef(env,gitRun=git){
  if (env.GITHUB_REPOSITORY!==repo || env.GITHUB_EVENT_NAME!=='push' ||
      env.GITHUB_REF_TYPE!=='tag' || env.GITHUB_REF!=='refs/tags/'+env.GITHUB_REF_NAME)
    throw Error('Only GitHub tag pushes to '+repo+' are accepted');
  const config=fromTag(env.GITHUB_REF_NAME);
  if (config.repository!==repo) throw Error('Repository mismatch');
  if (!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)) throw Error('Invalid commit');
  const head=gitRun('rev-parse','HEAD');
  for(const ref of [env.GITHUB_REF,env.GITHUB_SHA]){
    if(gitRun('rev-parse','--verify',ref+'^{commit}')!==head) throw Error('Tagged commit does not match checkout');
  }
  // Both lightweight and annotated tags must resolve to a commit on mobile.
  gitRun('merge-base','--is-ancestor',head,'refs/remotes/origin/mobile');
  return config;
}

function checkHistory(config,releases){
  if(!Array.isArray(releases)) throw Error('Could not check release history');
  for(const r of releases){
    if(r.tag_name===config.tag) throw Error('Release or draft already exists: '+config.tag);
    if(r.draft || r.prerelease || !r.tag_name?.startsWith('apk-v'))continue;
    if(versionCode(r.tag_name.slice(5))>=config.versionCode)
      throw Error('Version must be newer than '+r.tag_name);
  }
}

function execute(mode,env=process.env,gitRun=git,cli=gh,read=fs.readFileSync){
  if (!['check','publish'].includes(mode))throw Error('Expected check or publish');
  const config=checkRef(env,gitRun);
  const api='repos/'+repo+'/releases';
  const releases=JSON.parse(cli('api',api+'?per_page=100','--paginate','--slurp')).flat();
  checkHistory(config,releases);
  console.log('Checked mobile commit and release history:',config.tag,config.versionCode);
  if(mode==='check')return;
  const file=path.join('releases',config.tag,config.asset);
  const bytes=read(file);
  const sha=crypto.createHash('sha256').update(bytes).digest('hex');
  // Create only. Never edit an existing release, replace assets or create a missing tag.
  cli('release','create',config.tag,file,'--repo',repo,'--verify-tag',
      '--title','Elstool '+config.versionName,'--notes','Elstool '+config.versionName+' · Android\n\nSHA-256: '+sha);
  const published=JSON.parse(cli('api',api+'/tags/'+config.tag));
  const update=selectRelease({...config,versionCode:0},[published]);
  const asset=published.assets?.find(a=>a.name===config.asset);
  if (published.tag_name!==config.tag || update.status!=='available' ||
      asset.size!==bytes.length || asset.digest!=='sha256:'+sha) throw Error('Published asset verification failed');
  const summary=config.tag+' · versionCode '+config.versionCode+'\n\n['+config.asset+']('+update.release.download+')\n\nSHA-256: '+sha;
  console.log(summary);
  if(env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY,summary+'\n');
}
if(require.main===module) execute(process.argv[2]);
module.exports={checkRef,checkHistory,execute};
