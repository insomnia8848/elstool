// Windows + Node.js. Keep the release key outside the website repository.
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const tools=process.env.ELSTOOL_SDK || path.resolve(root,'../.android-tools');
const jdk=process.env.ELSTOOL_JDK || path.join(tools,fs.readdirSync(tools).find(f=>f.startsWith('jdk-17')));
const bt=path.join(tools,'android-15');
const platform=path.join(tools,'android-35','android.jar');
const bin=name=>path.join(jdk,'bin',name+'.exe');
const run=(cmd,...args)=>execFileSync(cmd,args,{stdio:'inherit',windowsHide:true});
const work=fs.mkdtempSync(path.join(tools,'build-'));
process.chdir(work);
run(process.execPath,path.join(root,'build.cjs'),'--apk');
const assets=path.join(work,'assets');
fs.cpSync(path.join(root,'dist-apk'),assets,{recursive:true});
const config=JSON.parse(fs.readFileSync(path.join(assets,'apk/version.json'),'utf8'));
if(config.repository!=='insomnia8848/elstool')throw Error('Update the native network allowlist before changing repository');
for(const id of ['weekly','team_break']){
  const f=path.join(assets,id,'index.html');
  const html=fs.readFileSync(f,'utf8');
  const start=html.indexOf('const url = URL.createObjectURL(blob);');
  const end=html.indexOf('\n}',start);
  if(start<0||end<start||end-start>900)throw Error('Check export adapter '+id);
  const args=id==='weekly'?'name,text:json':"name:(state.version||'破防计算器配置')+'.json',text:JSON.stringify(d,null,2)";
  fs.writeFileSync(f,html.slice(0,start)+"window.prompt('elstool:save',JSON.stringify({"+args+"}));"+html.slice(end));
}
fs.mkdirSync('classes');
run(bin('javac'),'-encoding','UTF-8','-source','8','-target','8','-bootclasspath',platform+path.delimiter+path.join(bt,'core-lambda-stubs.jar'),'-d','classes',path.join(__dirname,'MainActivity.java'));
run(bin('jar'),'cf','app.jar','-C','classes','.');
run(bin('java'),'-cp',path.join(bt,'lib/d8.jar'),'com.android.tools.r8.D8','--min-api','26','--lib',platform,'--output',work,'app.jar');
run(path.join(bt,'aapt2.exe'),'link','-I',platform,'--manifest',path.join(__dirname,'AndroidManifest.xml'),'--version-code',String(config.versionCode),'--version-name',config.versionName,'-o','unsigned.apk');
// Windows aapt2 -A can emit backslashes inside asset names. jar normalizes them.
run(bin('jar'),'uf','unsigned.apk','classes.dex','assets');
run(path.join(bt,'zipalign.exe'),'-p','-f','4','unsigned.apk','aligned.apk');
const privateDir=process.env.ELSTOOL_SIGNING || path.join(process.env.LOCALAPPDATA,'ElstoolSigning');
const key=path.join(privateDir,'elstool.p12'),pw=path.join(privateDir,'password.txt');
if(!fs.existsSync(key)){
  if(!process.argv.includes('--first-key'))throw Error('Missing release key. Restore it for upgrades, or pass --first-key only for a brand new app.');
  fs.mkdirSync(privateDir,{recursive:true});
  fs.writeFileSync(pw,crypto.randomBytes(32).toString('hex'),{flag:'wx'});
  run(bin('keytool'),'-genkeypair','-alias','elstool','-keyalg','RSA','-keysize','3072','-validity','10000','-storetype','PKCS12','-keystore',key,'-storepass:file',pw,'-dname','CN=Elstool');
}
const signer=path.join(bt,'lib/apksigner.jar');
run(bin('java'),'-jar',signer,'sign','--ks',key,'--ks-pass','file:'+pw,'--ks-key-alias','elstool','--v4-signing-enabled','false','--out','Elstool.apk','aligned.apk');
run(bin('java'),'-jar',signer,'verify','--verbose','--print-certs','Elstool.apk');
run(path.join(bt,'zipalign.exe'),'-c','4','Elstool.apk');
const entries=execFileSync(bin('jar'),['tf','Elstool.apk'],{encoding:'utf8'}).split(/\r?\n/);
for(const file of fs.readdirSync(assets,{recursive:true})){
  if(fs.statSync(path.join(assets,file)).isFile() && !entries.includes('assets/'+file.split(path.sep).join('/')))
    throw Error('Missing asset in APK: '+file);
}
const dir=path.join(root,'releases',config.tag);
fs.mkdirSync(dir,{recursive:true});
const output=path.join(dir,config.asset);
fs.copyFileSync('Elstool.apk',output);
console.log(output);
