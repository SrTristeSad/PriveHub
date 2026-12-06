// Run with node tests/client-navigation.test.js
const fs=require('node:fs');
const path=require('node:path');
function runTests(html) {
 const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 new Function(source);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 if(new Set(ids).size!==ids.length)throw Error("duplicate id");
 const elements=new Map();
 function node(){const classes=new Set(), attrs=new Map();return {children:[],value:"",dataset:{},textContent:"",style:{},isConnected:true,options:[],classList:{add:(...a)=>a.forEach(x=>classes.add(x)),remove:(...a)=>a.forEach(x=>classes.delete(x)),contains:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)},setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k),removeAttribute:k=>attrs.delete(k),replaceChildren(...children){this.children=children;this.options=children},appendChild(c){this.children.push(c)},add(c){this.options.push(c)},querySelectorAll:()=>[],querySelector:()=>node(),addEventListener(){},focus(){this.focused=true}};}
 for(const id of ids)elements.set(id,node());
 const document={getElementById:id=>{if(!elements.has(id))throw Error("unknown id "+id);return elements.get(id)},createElement:()=>node(),addEventListener(){},body:node()};
 const window={scrollY:0,scrollTo(x,y){this.scrollY=y}};
 const pending=[];
 const google={script:{get run(){let success,failure;return {withSuccessHandler(fn){success=fn;return this},withFailureHandler(fn){failure=fn;return this},getCollectionDetails(token,type,id){pending.push({success,failure,type,id})},getLibraryCatalog(){pending.push({success,failure,catalog:true})},logoutSession(){}}}}};
 const IntersectionObserver=class{observe(){} unobserve(){} disconnect(){}};
 const Option=class{constructor(text,value){this.text=text;this.value=value}};
 const sessionStorage={removeItem(){},getItem(){return null}};
 const app=new Function("document","window","google","IntersectionObserver","Option","sessionStorage",source.replace(/\ninitApp\(\);\s*$/,"\n")+`\nreturn {
  setup(photos,videos){SESSION={token:'test',plan:'VIP'};PHOTO_COLLECTIONS=photos;VIDEO_COLLECTIONS=videos;catalogState='ready';},
  goHome,switchTab,openAccountView,renderCollections,showMoreCollections,openCollection,backToCollections,clearCollectionFilters,loadLibraryFromServer,handleLogout,
  state(){return {page:currentPage,tab:currentTab,detail:currentCollection,limit:visibleLimit,catalogState}}
 };`)(document,window,google,IntersectionObserver,Option,sessionStorage);
 const photos=Array.from({length:30},(_,i)=>({id:"p"+i,mediaType:"FOTOS",title:i===0?"Álbum especial":"Foto "+i,description:"Galeria",level:i===0?"VIP":"BASICO",levelLabel:i===0?"VIP":"Básico",count:i+1,updatedAt:i}));
 const videos=[{id:"v1",mediaType:"VIDEOS",title:"Vídeo de teste",description:"Coleção",level:"VIP",levelLabel:"VIP",count:5,updatedAt:100}];
 app.setup(photos,videos);
 const tests=[];function ok(label,b){if(!b)throw Error(label);tests.push(label)}
 const e=id=>elements.get(id);
 app.goHome();
 ok("social feed enabled",e("collectionGrid").classList.contains("social-feed"));
 ok("home mixes photos and videos",e("collectionCount").textContent==="31 coleções"&&e("collectionGrid").children[0].dataset.key==="VIDEOS:v1");
 ok("home page active",e("navHome").getAttribute("aria-current")==="page"&&e("mobileHome").getAttribute("aria-current")==="page");
 ok("initial page limit",e("collectionGrid").children.length===24&&!e("moreRow").classList.contains("hidden"));
 app.showMoreCollections();ok("load more appends without duplicates",e("collectionGrid").children.length===31&&e("moreRow").classList.contains("hidden"));
 app.switchTab("FOTOS");ok("grid tabs independent",!e("collectionGrid").classList.contains("social-feed"));ok("photos are independent",!e("hero").classList.contains("hidden")&&e("collectionCount").textContent==="30 coleções");
 e("searchInput").value="album especial";app.renderCollections();ok("accent insensitive search",e("collectionCount").textContent==="1 coleção");
 e("levelFilter").value="BASICO";app.renderCollections();ok("plan and query filter combine",e("collectionCount").textContent==="0 coleções");
 app.clearCollectionFilters();ok("clear filters",e("collectionCount").textContent==="30 coleções");
 app.switchTab("VIDEOS");ok("video page only",e("collectionCount").textContent==="1 coleção"&&e("mobileVideos").getAttribute("aria-current")==="page");
 window.scrollY=123;app.openCollection(videos[0]);ok("open correct media type",pending[0].type==="VIDEOS"&&pending[0].id==="v1"&&e("detail").classList.contains("show"));
 app.backToCollections();ok("back restores position and focus",window.scrollY===123&&e("collectionGrid").children[0].focused===true&&!e("detail").classList.contains("show"));
 const before=e("detailContent").innerHTML;pending[0].success({success:true,items:[]});ok("stale response ignored",e("detailContent").innerHTML===before);
 app.openAccountView();ok("account has separate page",e("accountSection").classList.contains("show")&&e("library").classList.contains("hide"));
 app.goHome();ok("return home",!e("hero").classList.contains("hidden")&&!e("library").classList.contains("hide"));
 app.loadLibraryFromServer();ok("loading state",e("collectionGrid").getAttribute("aria-busy")==="true");pending[1].failure();ok("retry state",app.state().catalogState==="error"&&e("collectionGrid").innerHTML.includes("Recarregar"));
 return tests;
}
for(const name of runTests(fs.readFileSync(path.join(__dirname,'..','gscript/01_Cliente_Plataforma/Index.html'),'utf8'))) console.log('PASS',name);
