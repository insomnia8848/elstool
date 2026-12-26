'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { fromTag } = require('./version.cjs');

// Public identity of the installed release. Never substitute a generated key.
const certificate = 'd72edc80b66a652717fb1c773fa54ef7c63292629705108cf5f4b60ebef7679d';
const appId = 'io.github.insomnia8848.elstool';
const root = path.resolve(__dirname, '..');
const run = (cmd, ...args) => execFileSync(cmd,args,{encoding:'utf8',windowsHide:true});

function tools() {
  const base = process.env.ELSTOOL_SDK || path.resolve(root,'../.android-tools');
  const jdk = process.env.ELSTOOL_JDK || path.join(base,fs.readdirSync(base).find(f=>f.startsWith('jdk-17')));
  const sdk = process.env.ELSTOOL_ANDROID_HOME;
  return {
    bt: sdk ? path.join(sdk,'build-tools','35.0.0') : path.join(base,'android-15'),
    platform: sdk ? path.join(sdk,'platforms','android-35','android.jar') : path.join(base,'android-35','android.jar'),
    bin: name => path.join(jdk,'bin',name+'.exe')
  };
}

function verifyIdentity(config, badging, report) {
  const info = badging.split(/\r?\n/).find(line=>line.startsWith('package:')) || '';
  for (const [key,value] of Object.entries({name:appId,versionName:config.versionName,versionCode:config.versionCode})) {
    if (!info.includes(" "+key+"='"+value+"'")) throw Error('Wrong Android '+key);
  }
  const signatures = [...report.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]+)/gmi)];
  if (signatures.length !== 1 || signatures[0][1].toLowerCase() !== certificate)
    throw Error('Unexpected signing certificate');
  for(const v of [2,3]) if (!report.includes('Verified using v'+v+' scheme (APK Signature Scheme v'+v+'): true'))
    throw Error('Missing APK signature v'+v);
}

function sign(config, aligned, key, password) {
  const {bt,bin}=tools();
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elstool-verify-'));
  const apk=path.join(dir,config.asset);
  const signer=path.join(bt,'lib','apksigner.jar');
  try {
    run(bin('java'),'-jar',signer,'sign','--ks',key,'--ks-pass',password,'--ks-key-alias','elstool',
        '--v4-signing-enabled','false','--out',apk,aligned);
    const report=run(bin('java'),'-jar',signer,'verify','--verbose','--print-certs',apk);
    const manifest=run(path.join(bt,'aapt2.exe'),'dump','badging',apk);
    verifyIdentity(config,manifest,report);
    run(path.join(bt,'zipalign.exe'),'-c','4',apk);
    const entries=run(bin('jar'),'tf',apk).split(/\r?\n/);
    const resources=path.join(root,'dist-apk');
    const required=fs.readdirSync(resources,{recursive:true}).filter(p=>fs.statSync(path.join(resources,p)).isFile())
      .map(p=>'assets/'+p.split(path.sep).join('/'));
    for(const f of ['classes.dex','AndroidManifest.xml','assets/apk/updates.js',...required]) {
      if(!entries.includes(f)) throw Error('Missing APK entry '+f);
    }
    execFileSync(bin('jar'),['xf',apk,'assets/apk/version.json','assets/index.html'],{cwd:dir});
    const embedded=JSON.parse(fs.readFileSync(path.join(dir,'assets/apk/version.json'),'utf8'));
    for(const k of ['tag','versionName','versionCode','asset','repository'])
      if(embedded[k]!==config[k])throw Error('Embedded metadata mismatch: '+k);
    const html=fs.readFileSync(path.join(dir,'assets/index.html'),'utf8');
    if(!html.includes('data-version="'+config.versionName+'"') || !html.includes('data-repository="'+config.repository+'"'))
      throw Error('Update panel version mismatch');
    const output=path.join(root,'releases',config.tag,config.asset);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.copyFileSync(apk,output);
    console.log('Verified v2/v3, alignment, assets, version and signing certificate:',certificate);
    console.log(appId,config.versionName,config.versionCode,output);
    return output;
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

function signCI(tag,aligned) {
  const config=fromTag(tag);
  const {ANDROID_KEYSTORE_BASE64,ANDROID_KEYSTORE_PASSWORD}=process.env;
  if (!ANDROID_KEYSTORE_BASE64 || !ANDROID_KEYSTORE_PASSWORD)
    throw Error('Missing ANDROID_KEYSTORE_BASE64 or ANDROID_KEYSTORE_PASSWORD. Configure the original release key.');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elstool-key-'));
  const key=path.join(dir,'elstool.p12');
  try {
    fs.writeFileSync(key,Buffer.from(ANDROID_KEYSTORE_BASE64,'base64'),{mode:0o600,flag:'wx'});
    delete process.env.ANDROID_KEYSTORE_BASE64;
    return sign(config,aligned,key,'env:ANDROID_KEYSTORE_PASSWORD');
  } finally {
    delete process.env.ANDROID_KEYSTORE_PASSWORD;
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
if (require.main === module) signCI(process.argv[2],path.resolve(process.argv[3]));
module.exports={sign,signCI,tools,verifyIdentity,certificate,appId};
