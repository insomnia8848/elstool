'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {metadata, versionCode, selectRelease, check} = require('./updates.js');
const config = metadata({repository:'insomnia8848/elstool',versionName:'1.9.9'});
function fixture(version) {
  const tag_name = 'apk-v' + version;
  const url = config.releases + '/download/' + tag_name + '/Elstool.apk';
  return {draft:false, prerelease:false, tag_name, body:'调整界面',
    assets:[{name:'Elstool.apk',state:'uploaded',size:2048,browser_download_url:url}]};
}
test('只比较正式 APK，按数字处理 1.9.9 → 1.10.0', () => {
  assert(versionCode('1.10.0') > versionCode('1.9.99'));
  assert.throws(()=>metadata({repository:'x/y', versionName:'1.2.3-beta'}));
  const r = selectRelease(config, [
    {...fixture('8.0.0'),draft:true}, {...fixture('7.0.0'),prerelease:true},
    {...fixture('6.0.0'),tag_name:'v6.0.0'}, fixture('3.0.0-beta'), fixture('1.10.0'), fixture('1.9.9')
  ]);
  assert.equal(r.status,'available');
  assert.equal(r.release.download,config.releases + '/download/apk-v1.10.0/Elstool.apk');
  assert.equal(selectRelease(config,[]).status,'empty');
  assert.equal(selectRelease(config,[fixture('1.9.9')]).status,'current');
  assert.equal(selectRelease(config,[fixture('1.9.8')]).status,'ahead');
});
test('不信任错误链接、空附件和上传中的版本', () => {
  for (const props of [{browser_download_url:'https://example.org/file.apk'}, {size:0}, {state:'new'}, {name:'other.apk'}]) {
    const r = fixture('2.0.0');
    Object.assign(r.assets[0],props);
    const result = selectRelease(config,[r]);
    assert.equal(result.status,'pending');
    assert.equal(result.release,undefined);
  }
});
test('请求不带凭据，区分访问受限、网络错误和超时',async()=>{
  const got=await check(config,async(url,opts)=>{
    assert.equal(url,'https://api.github.com/repos/insomnia8848/elstool/releases?per_page=100');
    assert.equal(opts.credentials,'omit');
    return {ok:true,json:async()=>[fixture('1.10.0')]};
  });
  assert.equal(got.status,'available');
  for(const [status,label] of [[403,'limited'],[429,'limited'],[404,'missing'],[502,'service']]) {
    assert.equal((await check(config,async()=>({status}))).status,label);
  }
  assert.equal((await check(config,async()=>{ throw Error('offline'); })).status,'network');
  const slow=(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))));
  assert.equal((await check(config,slow,5)).status,'timeout');
});

const source = file => readFileSync(path.resolve(__dirname,'..',file),'utf8');
test('更新按钮只发送版本和校验资料，后台下载不弹安装，拒绝授权可继续',async()=>{
  const api = require('./updates.js');
  const release = fixture('1.10.0');
  release.assets[0].digest = 'sha256:'+'a'.repeat(64);
  const result = selectRelease(config,[release]);
  const nodes = new Map(), calls = [];
  function element(id) {
    if (!nodes.has(id)) nodes.set(id,{
      dataset:{}, addEventListener(event,fn){this[event+'Handler']=fn;},
      showModal(){this.open=true;}, close(){this.open=false;this.closeHandler();},
      querySelector(){return element('notes-text');}
    });
    return nodes.get(id);
  }
  const document = {currentScript:{dataset:{repository:config.repository,version:config.versionName}},
    visibilityState:'visible',getElementById:element,addEventListener(){}};
  const window = {ElstoolReleases:{...api,check:async()=>result},addEventListener(){},
    prompt(key,data){assert.equal(key,'elstool:update'); calls.push(JSON.parse(data)); return 'accepted';}};
  vm.runInNewContext(source('apk/panel.js'),{document,window,performance,clearTimeout,setTimeout:()=>0,
    location:{href:'https://appassets.androidplatform.net/assets/index.html'}});
  await new Promise(resolve=>setImmediate(resolve));
  const {receive,show} = window.ElstoolUpdates;
  const click = id => element('update-'+id).clickHandler();
  assert.equal(element('app-versions').open,true);
  click('download');
  assert.deepEqual(calls.at(-1),{action:'start',name:'1.10.0',size:2048,digest:release.assets[0].digest});
  receive({status:'downloading',name:'1.10.0',done:1024,size:2048});
  assert.equal(element('update-progress').value,50);
  element('app-versions').close();
  receive({status:'ready',name:'1.10.0'});
  assert.equal(calls.at(-1).action,'start');
  show();
  click('download');
  assert.deepEqual(calls.at(-1),{action:'install',name:'1.10.0'});
  receive({status:'permission',message:'拒绝'});
  receive({status:'ready',name:'1.10.0'});
  assert.equal(element('update-message').textContent,'拒绝');
  assert.equal(calls.filter(c=>c.action==='install').length,1);
  click('download');
  assert.equal(calls.filter(c=>c.action==='install').length,2);
  receive({status:'error',message:'重试'});
  click('download');
  receive({status:'ready',name:'1.10.0'});
  assert.equal(calls.at(-1).action,'install');
  assert.doesNotMatch(source('apk/panel.html'),/<a\s/);
});
function block(s,a,b) {
  const i=s.indexOf(a), j=s.indexOf(b,i);
  assert(i>=0 && j>i,a);
  return s.slice(i,j);
}
const next = vm.runInNewContext(block(source('hub/lobby.js'),'const RESET_HOUR','function updateClock') + 'nextReset');
const weeklyPages = ['weekly/index.html'];
if (existsSync(path.resolve(__dirname, '../mobile/weekly/index.html'))) weeklyPages.push('mobile/weekly/index.html');
if (existsSync(path.resolve(__dirname, '../dist-apk/weekly/index.html'))) weeklyPages.push('dist-apk/weekly/index.html');
for (const file of weeklyPages) {
  test(file + ' 与首页同在北京时间周三 10:00 翻周，兼容旧快照',()=>{
    const html=source(file);
    const t=Date.parse('2026-12-23T10:00:00+08:00'), week=604800000;
    const logic=[
      html.match(/const WEEK_CYCLE = .*?;/)[0],
      block(html,'const WEEKLY_HISTORY_MAX','function snapshotCurrentWeek'),
      block(html,'function getCycleStart(', '/* ---------- 格式化上次重置时间'),
      block(html,'function recordWeeklyOnReset()', '\n}').trim() + '\n}',
      '({getCycleStart,recordWeeklyOnReset,makeCycleKey})'
    ].join('\n');
    const history=[{cycleStartISO:'2026-12-16T01:00:00Z',cycleKey:'2026-12-16',done:4}];
    const sandbox={appData:{weeklyRecords:history},snapshotCurrentWeek:()=>({done:5}),saveData:()=>{}};
    const ctx=vm.createContext(sandbox);
    const api=vm.runInContext(logic,ctx);
    for (const delta of [-3600000,-1,0,1,week+1,week*2+100]){
      const begin=t+Math.floor(delta/week)*week;
      assert.equal(+api.getCycleStart(t+delta),begin);
      assert.equal(next(t+delta),begin+week);
    }
    vm.runInContext('Date.now=()=>'+t,ctx);
    api.recordWeeklyOnReset();
    assert.equal(history.length,2);
    assert.equal(history[0].cycleStartISO,'2026-12-23T02:00:00.000Z');
    assert.equal(history[1].done,4);
    assert.equal(history[0].cycleKey,'2026-12-23');
  });
}
