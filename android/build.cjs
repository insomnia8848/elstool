// Windows + Node.js. Keep the release key outside the website repository.
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const {sign,tools}=require('./sign.cjs');
const {fromTag}=require('./version.cjs');
const {bt,platform,bin}=tools();
const args=process.argv.slice(2);
const tagIndex=args.indexOf('--tag');
const tagged=tagIndex>=0?fromTag(args[tagIndex+1]):null;
if (process.env.GITHUB_ACTIONS && !tagged) throw Error('CI requires --tag apk-vX.Y.Z');
if (args.includes('--first-key')) throw Error('Key generation is disabled. Restore the original key.');
const run=(cmd,...args)=>execFileSync(cmd,args,{stdio:'inherit',windowsHide:true});
const work=fs.mkdtempSync(path.join(os.tmpdir(),'elstool-build-'));
const unsigned=args.includes('--unsigned');
if (unsigned && !tagged) throw Error('--unsigned requires --tag');
const old=process.cwd();
try {
process.chdir(work);
execFileSync(process.execPath,[path.join(root,'build.cjs'),'--apk'],{
  stdio:'inherit',windowsHide:true,env:{...process.env,ELSTOOL_BUILD_TAG:tagged?.tag || ''}
});
const assets=path.join(work,'assets');
fs.cpSync(path.join(root,'dist-apk'),assets,{recursive:true});
const config=JSON.parse(fs.readFileSync(path.join(assets,'apk/version.json'),'utf8'));
if(tagged && tagged.tag!==config.tag)throw Error('Build output tag mismatch');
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
run(bin('javac'),'-encoding','UTF-8','-source','8','-target','8','-bootclasspath',platform+path.delimiter+path.join(bt,'core-lambda-stubs.jar'),'-d','classes',path.join(__dirname,'MainActivity.java'),path.join(__dirname,'AppUpdate.java'));
run(bin('jar'),'cf','app.jar','-C','classes','.');
run(bin('java'),'-cp',path.join(bt,'lib/d8.jar'),'com.android.tools.r8.D8','--min-api','26','--lib',platform,'--output',work,'app.jar');
run(path.join(bt,'aapt2.exe'),'link','-I',platform,'--manifest',path.join(__dirname,'AndroidManifest.xml'),'--version-code',String(config.versionCode),'--version-name',config.versionName,'-o','unsigned.apk');
// Windows aapt2 -A can emit backslashes inside asset names. jar normalizes them.
run(bin('jar'),'uf','unsigned.apk','classes.dex','assets');
run(path.join(bt,'zipalign.exe'),'-p','-f','4','unsigned.apk','aligned.apk');
if (unsigned) {
  fs.copyFileSync('aligned.apk',path.join(root,'dist-apk.unsigned.apk'));
} else {
  const privateDir=process.env.ELSTOOL_SIGNING || path.join(process.env.LOCALAPPDATA,'ElstoolSigning');
  sign(config,path.join(work,'aligned.apk'),path.join(privateDir,'elstool.p12'),'file:'+path.join(privateDir,'password.txt'));
}
} finally {
  process.chdir(old);
  fs.rmSync(work,{recursive:true,force:true});
}
