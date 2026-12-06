// node tests/install-diagnostics.test.js
const fs=require('node:fs');const path=require('node:path');
function runDiagnosticTests(code){
 const checks=[]; const ok=(n,v)=>{if(!v)throw Error(n);checks.push(n)};
 let owner=true,sharing="PRIVATE",logs=[],parent="root";
 const user={getEmail:()=>"owner@example.test"};
 const folder={isTrashed:()=>false,getSharingAccess:()=>sharing,getOwner:()=>user,getEditors:()=>[],getViewers:()=>[],getParents:()=>{let done=false;return{hasNext:()=>!done,next:()=>{done=true;return{getId:()=>parent}}}}};
 const api=new Function("DriveApp","Session","Logger",code+"\nreturn {runInstallChecks_,checkPrivateFolder_};")({Access:{PRIVATE:"PRIVATE"},getFolderById:()=>folder},{getActiveUser:()=>owner?user:{getEmail:()=>"other@example.test"},getEffectiveUser:()=>user},{log:s=>logs.push(s)});
 ok("private folder accepted",api.runInstallChecks_([["folder",()=>api.checkPrivateFolder_("id","root")]]).success);
 parent="other";ok("wrong parent rejected",!api.runInstallChecks_([["folder",()=>api.checkPrivateFolder_("id","root")]]).success);parent="root";
 sharing="ANYONE";ok("public folder rejected",!api.runInstallChecks_([["folder",()=>api.checkPrivateFolder_("id","root")]]).success);
 ok("error details not logged",!JSON.stringify(api.runInstallChecks_([["safe",()=>{throw Error("secret") }]])).includes("secret"));
 owner=false;let denied=false;try{api.runInstallChecks_([])}catch(e){denied=true}ok("non-owner denied",denied);
 return checks;
}
for(const p of ['gscript/01_Cliente_Plataforma/Code.gs','gscript/02_Administracao_JSON/Code.gs'])for(const name of runDiagnosticTests(fs.readFileSync(path.join(__dirname,'..',p),'utf8')))console.log('PASS',p,name);
