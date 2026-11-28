// 前端主流程的端到端測試:手動輸入、復原、拍照辨識、學習記憶、完成流程,以及資料安全與匯入。
// 不需要後端:辨識請求由測試攔截並回覆假資料。用法:node test/app.test.js(需要 Playwright 與 Chromium)
const {chromium}=require('playwright');
const path=require('path'),os=require('os'),fs=require('fs');
const D=fs.mkdtempSync(path.join(os.tmpdir(),'sc-app-'))+'/';
const PAGE='file://'+path.resolve(__dirname,'../index.html');
// 1×1 的 PNG,當作「照片」上傳(內容不重要,後端回應是假的)
fs.writeFileSync(D+'p.jpg',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64'));
const A='4710088410013',B='4710088410020',W='4710105001234',O='4710105005678';
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
(async()=>{const b=await chromium.launch();const ctx=await b.newContext();const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
let dialogs=[],promptText=null;
p.on('dialog',d=>{dialogs.push(d.message());d.accept(d.type()==='prompt'?promptText:undefined)});
let reqs=[],resp={items:[]};
await p.route('**/fake/c',async r=>{reqs.push({h:r.request().headers(),b:JSON.parse(r.request().postData())});
  r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(resp)})});
await p.goto(PAGE);
await p.click('[data-t=master]');await p.click('#demoBtn');
await p.fill('#apiUrl','https://x.test/fake/c');await p.press('#apiUrl','Tab');
await p.fill('#apiPass','pw123');await p.press('#apiPass','Tab');
await p.click('[data-t=count]');
ok((await p.innerText('#progTxt')).includes('已盤 0 / 4'),'進度 0/4');

// 手動輸入歧義 → 出選單
await p.fill('#manual','洋芋片');await p.click('#addBtn');
ok(await p.locator('#dlg .opt').count()>=2,'「洋芋片」出現多個選項而非靜默選第一個');
await p.locator('#dlg .opt').nth(1).click();
ok((await p.innerText('#progTxt')).includes('已盤 1 / 4'),'選擇後進度 1/4');
// 唯一符合 → 直接加入
await p.fill('#manual','礦泉水');await p.click('#addBtn');
ok((await p.innerText('#progTxt')).includes('已盤 2 / 4'),'唯一符合直接加入');
// 復原
await p.click('#undoBtn');
ok((await p.innerText('#progTxt')).includes('已盤 1 / 4'),'復原上一步');
// 還沒盤 → 輸入 0 表示真的沒有
await p.click('#remDet summary');
await p.fill(`input[data-r="${W}"]`,'0');await p.click(`button[data-r="${W}"]`);
ok((await p.innerText('#progTxt')).includes('已盤 2 / 4'),'在「還沒盤」輸入 0 視為已盤');
// 未建檔商品: 新增
await p.fill('#manual','沒有的東西');await p.click('#addBtn');
await p.click('#dlg [data-new]');
ok((await p.innerText('#progTxt')).includes('已盤 2 / 4'),'自訂商品不計入進度分母');
ok((await p.innerText('#list')).includes('自訂'),'自訂商品有標記');

// 種入學習記憶後重新載入
await p.evaluate(({A,B,O})=>{const m=JSON.parse(localStorage.getItem('sc_mem'));
  m.sku[B]={n:4,sumErr:-8,sumAbs:8,hiN:0,hiOk:0,fp:0,miss:3,conf:{[A]:3},note:'包裝有兩種版本'};
  m.sku[A]={n:4,sumErr:0,sumAbs:0,hiN:0,hiOk:0,fp:0,miss:0,conf:{[B]:3},note:''};
  localStorage.setItem('sc_mem',JSON.stringify(m))},{A,B,O});
await p.reload();
// 拍照:含 幻覺條碼、null 條碼
resp={items:[{code:A,name:'原味',count:5,confidence:'high',note:''},
  {code:'9999999999999',name:'神祕餅乾',count:3,confidence:'low',note:''},
  {code:null,name:'燕麥餅乾',count:4,confidence:'medium',note:''}]};
await p.setInputFiles('#photo',D+'p.jpg');await p.waitForSelector('#aiRes .item');
const body=reqs[0].b, hdr=reqs[0].h;
ok(hdr['x-app-passcode']==='pw123','請求帶存取密碼標頭');
ok(!body.hints.some(h=>h.includes('少算')||h.includes('多算')),'平均偏差不送給模型(只給人看)');
ok(body.hints.some(h=>h.includes('混淆')),'hints 含混淆');
ok(body.hints.some(h=>h.includes('包裝有兩種版本')),'hints 含使用者備註');
ok(body.hints.every(h=>h.length<=200&&!h.includes('\n')),'hints 長度與換行受限');
ok(await p.locator('#aiRes .item').count()===3,'AI 結果 3 筆');
ok((await p.innerText('#aiRes')).includes('未對應'),'幻覺條碼被視為未對應');
ok(!(await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_master'))['9999999999999'])),'幻覺條碼未污染主檔');
// 修改數量 5 → 7 再確認:學習到 +2
await p.fill('#aiRes input[data-i="0"]','7');await p.press('#aiRes input[data-i="0"]','Tab');
await p.reload();
ok(await p.inputValue('#aiRes input[data-i="0"]')==='7','修改 AI 數量後重新整理仍保留');
await p.click('#aiRes button[data-i="0"][data-a="ok"]');
let mem=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_mem')));
ok(mem.sku[A].n===5&&mem.sku[A].sumErr===2,'修正紀錄寫入記憶 (n=5, sumErr=2)');
// 未對應 → 選單 → 別名
await p.click('#aiRes button[data-a="ok"]'); // 第一筆現在是幻覺或燕麥
ok(await p.locator('#dlg .opt').count()>0,'未對應項目出現選單');
await p.locator('#dlg .opt').first().click();
mem=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_mem')));
ok(Object.keys(mem.alias).length===1,'記住別名');
// 略過另一筆 → 記錄誤報
if(await p.locator('#aiRes .item').count()){await p.click('#aiRes button[data-a="skip"]')}
ok(await p.locator('#aiRes .item').count()===0,'全部處理完');
// 復原確認動作
await p.click('#undoBtn');
ok(await p.locator('#aiRes .item').count()===1,'復原會還原被略過的辨識結果');
// 中斷還原
await p.reload();
ok(await p.locator('#aiRes .item').count()===1,'重新整理後辨識結果仍保留');
ok((await p.innerText('#photoMsg')).includes('保留'),'顯示已保留提示');
// 再拍一張: 未確認時要先問
dialogs=[];await p.setInputFiles('#photo',D+'p.jpg');await p.waitForTimeout(300);
ok(dialogs.some(d=>d.includes('沒確認')),'有未確認結果時再拍照會先詢問');
// 別名自動對應
resp={items:[{code:null,name:'燕麥餅乾',count:2,confidence:'medium',note:''}]};

// 別名自動對應(先丟掉未確認項目,再拍一張同名的)
await p.evaluate(()=>{localStorage.setItem('sc_ai','[]')});await p.reload();
resp={items:[{code:null,name:'神祕餅乾',count:2,confidence:'medium',note:''}]};
await p.setInputFiles('#photo',D+'p.jpg');await p.waitForSelector('#aiRes .item');
ok((await p.innerText('#aiRes')).includes('依你之前的選擇'),'同名未對應商品自動套用先前的選擇');
// 備註
promptText='放最後排';
const nb=p.locator('#aiRes button[data-a="note"]');
if(await nb.count()){await nb.first().click();mem=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_mem')));ok(Object.values(mem.sku).some(s=>s.note==='放最後排'),'備註儲存')}

// 批次計入:信任門檻
await p.evaluate(({A,B})=>{const m=JSON.parse(localStorage.getItem('sc_mem'));m.glob={n:20,hiN:20,hiOk:19};
  m.sku[A].n=0;m.sku[A].sumErr=0;m.sku[B].n=0;m.sku[B].sumErr=0;
  localStorage.setItem('sc_mem',JSON.stringify(m));localStorage.setItem('sc_ai','[]')},{A,B});
await p.reload();
resp={items:[{code:A,name:'a',count:3,confidence:'high',note:''},{code:B,name:'b',count:2,confidence:'high',note:''}]};
await p.setInputFiles('#photo',D+'p.jpg');await p.waitForSelector('#aiRes .item');
ok(await p.locator('#bulkBtn').count()===1,'達信任門檻後出現一鍵計入');
const before=await p.evaluate(()=>{const m=JSON.parse(localStorage.getItem('sc_mem'));return {hiN:m.glob.hiN,hiOk:m.glob.hiOk,n:m.glob.n}});
await p.click('#bulkBtn');
const after=await p.evaluate(()=>{const m=JSON.parse(localStorage.getItem('sc_mem'));return {hiN:m.glob.hiN,hiOk:m.glob.hiOk,n:m.glob.n}});
ok(before.hiN===after.hiN&&before.hiOk===after.hiOk&&before.n===after.n,'一鍵計入不改變信任統計(不自我強化)');
ok(await p.locator('#aiRes .item').count()===0,'一鍵計入後清空');
const cs=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_counts')));
ok(cs[A]>=3&&cs[B]>=2,'一鍵計入數量正確');

// 完成流程:涵蓋率 ≥60% 才記錄漏掉
await p.evaluate(()=>{const m=JSON.parse(localStorage.getItem('sc_mem'));m.sessions=0;localStorage.setItem('sc_mem',JSON.stringify(m))});
await p.reload();
dialogs=[];await p.click('#doneBtn');
mem=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_mem')));
ok(mem.sessions===1,'完成後盤點次數 +1');
ok(await p.locator('#diff').isVisible(),'完成後跳到差異報表');
const missSnap=JSON.stringify(Object.fromEntries(Object.entries(mem.sku).map(([c,x])=>[c,x.miss])));
await p.click('[data-t=count]');
await p.click('#remDet summary');
const rb=p.locator('button[data-r]').first();
ok(await rb.count()===1,'完成後仍有可補盤的商品');
const rc=await rb.getAttribute('data-r');
await p.fill(`input[data-r="${rc}"]`,'1');await rb.click();
await p.click('#doneBtn');
mem=await p.evaluate(()=>JSON.parse(localStorage.getItem('sc_mem')));
ok(mem.sessions===1,'完成→補盤→再完成:盤點次數不重複增加');
ok(JSON.stringify(Object.fromEntries(Object.entries(mem.sku).map(([c,x])=>[c,x.miss])))===missSnap,'完成→補盤→再完成:漏掉次數不重複增加');
// 偏差標籤顯示,且被標記的商品不納入一鍵計入
await p.evaluate(({A,B})=>{const m=JSON.parse(localStorage.getItem('sc_mem'));m.sku[B].n=4;m.sku[B].sumErr=-8;localStorage.setItem('sc_mem',JSON.stringify(m));localStorage.setItem('sc_ai','[]')},{A,B});
await p.reload();
resp={items:[{code:A,name:'a',count:3,confidence:'high',note:''},{code:B,name:'b',count:2,confidence:'high',note:''}]};
await p.setInputFiles('#photo',D+'p.jpg');await p.waitForSelector('#aiRes .item');
ok((await p.innerText('#aiRes')).includes('過去 AI 常少算'),'畫面顯示過去常少算的標籤');
ok(await p.locator('#bulkBtn').count()===0,'被標記為常算錯的商品不納入一鍵計入');
// 記憶面板可讀
await p.click('[data-t=master]');
const mv=await p.innerText('#memView');ok(mv.includes('AI 常算錯')&&mv.includes('別名'),'學習記憶面板可查看');
ok(errs.length===0,'無頁面錯誤 '+JSON.stringify(errs));

// ================= 資料安全、匯入與效能(每段用全新的瀏覽器狀態) =================
const fresh=async(init)=>{const c=await b.newContext();const q=await c.newPage();const er=[];q.on('pageerror',e=>er.push(e.message));
  const dl=[];q.on('dialog',d=>{dl.push(d.message());d.accept()});
  if(init)await q.addInitScript(init);await q.goto(PAGE);return {q,er,dl,c}};
const store=(q,k)=>q.evaluate(k=>JSON.parse(localStorage.getItem(k)),k);
// 每一段獨立執行:其中一段當掉只算那一段失敗,其他段照跑
const block=async(name,fn)=>{try{await fn()}catch(e){ok(false,name+':執行中斷 — '+String(e.message).split('\n')[0])}};

await block('特殊字串當條碼(QR 碼可以是任何文字)',async()=>{
  const {q,er}=await fresh();
  await q.evaluate(()=>{for(const k of ['constructor','__proto__','toString','hasOwnProperty'])add(k)});
  await q.evaluate(()=>add('constructor'));
  let cs=await q.evaluate(()=>localStorage.getItem('sc_counts'));
  ok(cs.includes('"constructor":2')&&cs.includes('"__proto__":1')&&cs.includes('"toString":1'),'掃到 constructor、__proto__ 這類字串也正確計數 '+cs);
  await q.reload();
  ok((await q.innerText('#sum')).includes('4 項,共 5 件'),'重新載入後資料完整');
  ok(er.length===0,'特殊字串沒有造成錯誤 '+JSON.stringify(er));await q.context().close();
});
await block('儲存資料損壞時仍能啟動',async()=>{
  const {q,er}=await fresh(()=>{if(!sessionStorage.getItem('x')){sessionStorage.setItem('x','1');
    localStorage.setItem('sc_mem','{"sku":5,"glob":null,"alias":[1]}');localStorage.setItem('sc_counts','[1,2]');localStorage.setItem('sc_master','"oops"');
    localStorage.setItem('sc_order','{"a":1}');localStorage.setItem('sc_ai','7');localStorage.setItem('sc_live','{"items":3}')}});
  ok((await q.innerText('#progTxt')).includes('尚未匯入'),'儲存資料損壞時頁面仍正常啟動');
  await q.click('[data-t=master]');await q.click('#demoBtn');await q.click('[data-t=count]');
  await q.fill('#manual','礦泉水');await q.click('#addBtn');
  ok((await q.innerText('#progTxt')).includes('已盤 1 / 4')&&er.length===0,'損壞後仍可正常操作 '+JSON.stringify(er));await q.context().close();
});
await block('CSV 匯入',async()=>{
  const {q,er,dl}=await fresh();
  await q.click('[data-t=master]');
  const imp=async(name,buf)=>{fs.writeFileSync(D+name,buf);await q.setInputFiles('#csv',D+name);await q.waitForTimeout(250)};
  // 欄位順序不同、名稱含逗號與引號
  await imp('a.csv','品名,庫存數量,國際條碼\n"洋芋片, ""原味"" 50g","1,200",4710000000011\n礦泉水,30,4710000000028\n');
  let m=await store(q,'sc_master');
  ok(m['4710000000011']?.name==='洋芋片, "原味" 50g'&&m['4710000000011'].erp===1200&&m['4710000000028'].erp===30,'依標題找欄位;引號內的逗號與 "" 正確 '+JSON.stringify(m));
  ok((await q.innerText('#mInfo')).includes('依標題')&&(await q.innerText('#mInfo')).includes('條碼 第 3 欄'),'顯示欄位對應方式');
  // Big5 編碼
  const big5=Buffer.concat([Buffer.from('barcode,name,qty\n4710000000035,'),Buffer.from([0xA4,0xA4,0xA4,0xE5]),Buffer.from(',7\n')]);
  await imp('b.csv',big5);m=await store(q,'sc_master');
  ok(m['4710000000035']?.name==='中文'&&(await q.innerText('#mInfo')).includes('Big5'),'Big5 編碼的檔案正確讀取 '+JSON.stringify(m));
  // 沒有標題列
  await imp('c.csv','4710000000042,A,5\n4710000000059,B,6\n');m=await store(q,'sc_master');
  ok(Object.keys(m).length===2&&m['4710000000042'].name==='A','沒有標題列時第一筆不會被吃掉');
  // 分號分隔
  await imp('d.csv','條碼;品名;數量\n4710000000066;C;9\n');m=await store(q,'sc_master');
  ok(m['4710000000066']?.erp===9,'分號分隔也能讀');
  // 錯的檔案不清空主檔
  dl.length=0;await imp('e.csv','\n\n');m=await store(q,'sc_master');
  ok(m['4710000000066']&&dl.some(x=>x.includes('沒有變動')),'匯入空檔案或錯檔案時保留原本的商品資料');
  // 範例資料要確認
  dl.length=0;await q.click('#demoBtn');
  ok(dl.some(x=>x.includes('取代')),'已有商品資料時,載入範例要先確認');
  ok(er.length===0,'匯入過程無錯誤 '+JSON.stringify(er));await q.context().close();
});
await block('條碼前導 0、差異報表、匯出安全、局部儲存',async()=>{
  const {q,er}=await fresh();
  await q.evaluate(()=>{master=normMaster({'0012345678905':{name:'甲',erp:3},'4710000000011':{name:'=cmd()',erp:0.3},'4710000000028':{name:'丙',erp:5}});save('master');renderAll()});
  await q.fill('#manual','12345678905');await q.click('#addBtn');
  ok((await store(q,'sc_counts'))['0012345678905']===1,'少了前導 0 的條碼仍對應到主檔商品');
  ok(await q.evaluate(()=>resolveCode('012345678905'))==='0012345678905'&&await q.evaluate(()=>resolveCode('999'))==='999','resolveCode:有對應就用主檔代碼,沒有就原樣');
  // 局部儲存
  const wrote=await q.evaluate(()=>{const w=[],o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){w.push(k);return o.call(this,k,v)};add('4710000000028');Storage.prototype.setItem=o;return w});
  ok(!wrote.includes('sc_master')&&!wrote.includes('sc_mem')&&wrote.includes('sc_counts'),'每加一件只存有變動的部分,不重寫主檔與記憶 '+JSON.stringify(wrote));
  // 小數與差異
  await q.evaluate(()=>{counts['4710000000011']=0.1+0.2;save('counts')});
  await q.click('[data-t=diff]');
  ok(await q.evaluate(()=>diffRows().every(r=>String(r.d).length<8)),'差異數字沒有一長串小數');
  ok(await q.evaluate(()=>!diffRows().some(r=>r.code==='4710000000011')),'0.30000000000000004 − 0.3 不列為差異');
  const all=await q.evaluate(()=>diffRows().length);await q.check('#diffCounted');
  const only=await q.evaluate(()=>diffRows().length);
  ok(only<=all&&await q.evaluate(()=>diffRows().every(r=>r.code in counts)),'「只看已盤點的商品」只列出盤過的');
  await q.reload();await q.click('[data-t=diff]');ok(await q.isChecked('#diffCounted'),'該設定會記住');
  ok(await q.evaluate(()=>csvText('=cmd()'))==='"\'=cmd()"'&&await q.evaluate(()=>csvText('a"b'))==='"a""b"','匯出 CSV:公式開頭的文字加上單引號、引號正確跳脫');
  ok(/^\d{4}-\d{2}-\d{2}$/.test(await q.evaluate(()=>today()))&&await q.evaluate(()=>{const d=new Date();return today().endsWith(String(d.getDate()).padStart(2,'0'))}),'檔名用本地日期');
  ok(er.length===0,'無錯誤 '+JSON.stringify(er));await q.context().close();
});
await block('辨識請求的錯誤處理、清除記憶後不可復原',async()=>{
  const {q,er}=await fresh();let mode='abort',hold=null;
  await q.route('**/fake/c',async r=>{
    if(mode==='abort')return r.abort();
    if(mode==='500')return r.fulfill({status:502,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"error":"x"}'});
    if(mode==='html')return r.fulfill({status:200,contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<html>'});
    if(mode==='slow'){await new Promise(z=>hold=z)}
    r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({items:[{code:'4710088410013',name:'a',count:2,confidence:'high'},null,"x"]})})});
  await q.click('[data-t=master]');await q.click('#demoBtn');await q.fill('#apiUrl','https://x.test/fake/c');await q.press('#apiUrl','Tab');await q.click('[data-t=count]');
  const shoot=async()=>{await q.setInputFiles('#photo',D+'p.jpg');await q.waitForTimeout(400)};
  await shoot();ok((await q.innerText('#photoMsg')).includes('連不上'),'連不上後端時有明確訊息');
  mode='500';await shoot();ok((await q.innerText('#photoMsg')).includes('暫時有問題'),'後端錯誤時有明確訊息');
  mode='html';await shoot();ok((await q.innerText('#photoMsg')).includes('格式不正確'),'回應不是 JSON 時有明確訊息');
  mode='slow';await q.setInputFiles('#photo',D+'p.jpg');await q.waitForTimeout(300);
  await q.setInputFiles('#photo',D+'p.jpg');await q.waitForTimeout(200);
  ok((await q.innerText('#photoMsg')).includes('還在辨識中'),'辨識中再送一張會被擋下');
  hold();await q.waitForSelector('#aiRes .item');
  ok(await q.locator('#aiRes .item').count()===1,'回應裡格式不對的項目被濾掉');
  await q.click('#aiRes button[data-a="ok"]');
  ok(!(await q.isDisabled('#undoBtn')),'確認後可以復原');
  await q.click('[data-t=master]');await q.click('#memClr');
  ok(await q.evaluate(()=>mem.glob.n)===0,'學習記憶已清除');
  await q.click('[data-t=count]');
  ok(await q.isDisabled('#undoBtn'),'清除記憶後不能用「復原」把記憶帶回來');
  ok(er.length===0,'無錯誤 '+JSON.stringify(er));await q.context().close();
});
console.log(fails?`\n${fails} 項失敗`:'\n全部通過');await b.close();process.exit(fails?1:0)})();
