import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JURISDICTIONS, makeStores, parseMatrixCoordinateItems, parseOfficeCoordinateItems, parsePdfMatrixRows, validateJurisdiction, extractPdfLink, parseHtmlSequentialOfficeTables, fetchIndexLinkedPages, buildOutput } from '../scraper/scrape.mjs';
const parse = id => {
 const j=JURISDICTIONS.find(j=>j.id===id), s=makeStores();
 const {items}=JSON.parse(fs.readFileSync(new URL(`fixtures/${id}-20260928.json`,import.meta.url)));
 (['maebashi','kobe'].includes(id)?parseOfficeCoordinateItems:parseMatrixCoordinateItems)(items,s,j,Date.parse("2026-09-28T03:00:00Z"));
 validateJurisdiction(s,j); return s[id];
};
test('宮崎: 2026-11-04 PDFの庁名上段を混入せず全9行・6列と商業本局を読む',()=>{
 const {items}=JSON.parse(fs.readFileSync(new URL('fixtures/miyazaki-20261104.json',import.meta.url)));
 const j=JURISDICTIONS.find(j=>j.id==='miyazaki'),s=makeStores();
 parseMatrixCoordinateItems(items,s,j,Date.parse("2026-11-04T05:00:00Z"));validateJurisdiction(s,j);
 // Transcribed from the preserved official PDF: 権利 rows only, in visual column order.
 const offices=['本局','都城支局','延岡支局','日南支局','高鍋出張所','小林出張所'];
 const applications=['10-22','10-23','10-26','10-27','10-28','10-29','10-30','11-02','11-04'];
 const rows=[
  ['10-29','10-29','10-28','10-27','10-30','10-29'],
  ['11-02','10-30','10-29','10-28','11-02','10-30'],
  ['11-04','11-02','10-30','10-29','11-04','11-02'],
  ['11-05','11-04','11-02','10-30','11-05','11-04'],
  ['11-06','11-05','11-04','11-02','11-06','11-05'],
  ['11-09','11-06','11-05','11-04','11-09','11-06'],
  ['11-10','11-09','11-06','11-05','11-10','11-09'],
  ['11-11','11-10','11-09','11-06','11-11','11-10'],
  ['11-12','11-10','11-10','11-11','11-12','11-11']
 ];
 const expected={realEstate:{},commercial:{本局:{}}};
 offices.forEach((office,c)=>expected.realEstate[office]=Object.fromEntries(applications.map((a,r)=>['2026-'+a,'2026-'+rows[r][c]])));
 const commercial=['10-29','10-29','10-30','11-02','11-04','11-05','11-06','11-09','11-11'];
 applications.forEach((a,r)=>expected.commercial.本局['2026-'+a]='2026-'+commercial[r]);
 assert.deepEqual(s.miyazaki,expected);
 // Restricting the band must still reject an incomplete office label.
 assert.throws(()=>parseMatrixCoordinateItems(items.filter(i=>i.text!=='都'),makeStores(),j,Date.parse("2026-11-04T05:00:00Z")),/都城支局の列見出しがありません/);
});
for(const id of ['okayama','matsue','tokushima','matsuyama','nara','miyazaki','maebashi','kobe'])test(`${id}: 公式PDFの全申請日・列を読み取る`,()=>{const d=parse(id);for(const os of Object.values(d))for(const ds of Object.values(os))for(const [a,b]of Object.entries(ds)){assert.ok(a.startsWith('2026-'));assert.ok(a<=b);assert.ok(a<='2026-09-28');}});
test('岡山の新しい縦表',()=>{const d=parse('okayama');assert.equal(d.commercial['本局']['2026-09-25'],'2026-10-02');assert.equal(d.realEstate['倉敷支局']['2026-09-28'],'2026-10-07');});
test('徳島: 高さが1pt違う申請日を欠落させない',()=>assert.equal(parse('tokushima').commercial['本局']['2026-09-18'],'2026-09-28'));
test('松山: 申請日の列と庁名の並びを取り違えない',()=>{const d=parse('matsuyama');assert.equal(d.commercial['本局']['2026-09-25'],'2026-09-30');assert.equal(d.realEstate['今治支局']['2026-09-25'],'2026-10-02');assert.equal(d.realEstate['四国中央支局']['2026-09-25'],'2026-10-01');});
test('宮崎: 注意書きの令和6年ではなく表の令和8年・高鍋と小林の列',()=>{const d=parse('miyazaki');assert.equal(d.realEstate['高鍋出張所']['2026-09-28'],'2026-10-06');assert.equal(d.realEstate['小林出張所']['2026-09-28'],'2026-10-08');});
test('前橋: 午後行も同じ申請日に合算',()=>assert.equal(parse('maebashi').realEstate['本局登記部門']['2026-09-25'],'2026-10-13'));
test('神戸: 完了日を次の申請日と扱わない',()=>assert.equal(parse('kobe').realEstate['伊丹支局']['2026-09-25'],'2026-10-06'));
test('松江の登記完了日リンクも選べる',()=>assert.equal(extractPdfLink('<a href="/matsue/content/new.pdf">登記完了日</a>',{indexUrl:'https://houmukyoku.moj.go.jp/matsue/standard/aaaa.html'}),'https://houmukyoku.moj.go.jp/matsue/content/new.pdf'));
test('日付の逆転が少なければ該当ペアだけを隔離して残りを生かす',()=>{const s=makeStores(),j=JURISDICTIONS.find(j=>j.id==='hakodate');s.hakodate.realEstate['本局']={'2026-09-25':'2026-09-24','2026-09-28':'2026-10-05','2026-09-29':'2026-10-06','2026-09-30':'2026-10-07'};const removed=validateJurisdiction(s,j);assert.equal(removed.length,1);assert.equal(s.hakodate.realEstate['本局']['2026-09-25'],undefined);assert.equal(s.hakodate.realEstate['本局']['2026-09-28'],'2026-10-05');});
test('日付の逆転が多ければ系統的異常として公開前に拒否',()=>{const s=makeStores(),j=JURISDICTIONS.find(j=>j.id==='nagoya');s.nagoya.realEstate['本局']={'2026-09-25':'2026-09-24','2026-09-26':'2026-09-24','2026-09-27':'2026-09-24'};assert.throws(()=>validateJurisdiction(s,j),/申請日より前/);});
test('松山: 隣接2庁が一つの文字列でも日付の列を分離する',()=>{
 const {items}=JSON.parse(fs.readFileSync(new URL('fixtures/matsuyama-20261001.json',import.meta.url)));
 const j=JURISDICTIONS.find(j=>j.id==='matsuyama'),s=makeStores();
 parseMatrixCoordinateItems(items,s,j,Date.parse("2026-10-01T05:00:00Z"));validateJurisdiction(s,j);
 assert.equal(Object.keys(s.matsuyama.realEstate).length,7);
 for(const dates of Object.values(s.matsuyama.realEstate))assert.equal(Object.keys(dates).length,5);
 assert.equal(s.matsuyama.realEstate['宇和島支局']['2026-09-25'],'2026-10-01');
 assert.equal(s.matsuyama.realEstate['砥部出張所']['2026-09-25'],'2026-10-02');
 assert.equal(s.matsuyama.realEstate['宇和島支局']['2026-09-29'],'2026-10-05');
 assert.equal(s.matsuyama.realEstate['砥部出張所']['2026-09-29'],'2026-10-06');
 assert.equal(s.matsuyama.commercial['本局']['2026-10-01'],'2026-10-06');
 const incomplete=items.filter(i=>!(i.x===494.38 && i.y===694.54));
 assert.throws(()=>parseMatrixCoordinateItems(incomplete,makeStores(),j,Date.parse("2026-10-01T05:00:00Z")),/結合された庁名/);
});
test('一覧ページのリンク先に404があっても、そのページだけスキップして残りを取得できる',async()=>{
 const links=['https://houmukyoku.moj.go.jp/tokyo/static/kanryoyotei_00181.htm','https://houmukyoku.moj.go.jp/tokyo/static/kanryoyotei_00182.htm','https://houmukyoku.moj.go.jp/tokyo/static/kanryoyotei_00183.htm'];
 const {pages,failedUrls}=await fetchIndexLinkedPages(links,async url=>{if(url.includes('00181'))throw new Error(`404 ${url}`);return `<html>${url}</html>`;});
 assert.deepEqual(failedUrls,[links[0]]);
 assert.deepEqual(pages.map(p=>p.url),[links[1],links[2]]);
 assert.equal(pages[0].html,`<html>${links[1]}</html>`);
});
test('一覧ページのリンク先が全件失敗したら例外にする',async()=>{
 await assert.rejects(()=>fetchIndexLinkedPages(['https://houmukyoku.moj.go.jp/tokyo/static/kanryoyotei_00181.htm'],async url=>{throw new Error(`404 ${url}`);}),/1件も取得できませんでした/);
});
test('高知: 完了日行の y が ±1pt ぶれて行が割れても全5庁・全申請日を読む',async()=>{
 const buf=Buffer.from(fs.readFileSync(new URL('fixtures/kochi-20261127.pdf.b64',import.meta.url),'utf8').replace(/\s+/g,''),'base64');
 const j=JURISDICTIONS.find(j=>j.id==='kochi'),s=makeStores();
 await parsePdfMatrixRows(buf,s,j,Date.parse("2026-11-27T05:00:00Z"));validateJurisdiction(s,j);
 // 公式PDFの座標から読み取った期待値。完了日行は y=667.3〜669.0 に分散する。
 const applications=['2026-11-20','2026-11-24','2026-11-25','2026-11-26','2026-11-27'];
 const rows=[
  ['2026-11-26','2026-11-30','2026-11-26','2026-11-27','2026-11-27'],
  ['2026-11-27','2026-12-01','2026-11-27','2026-11-30','2026-11-30'],
  ['2026-12-01','2026-12-02','2026-12-01','2026-12-01','2026-12-01'],
  ['2026-12-02','2026-12-03','2026-12-02','2026-12-02','2026-12-02'],
  ['2026-12-02','2026-12-04','2026-12-03','2026-12-03','2026-12-03'],
 ];
 const offices=['本局','香美支局','須崎支局','安芸支局','四万十支局'];
 const expected={realEstate:{},commercial:{本局:{}}};
 offices.forEach((office,c)=>expected.realEstate[office]=Object.fromEntries(applications.map((a,r)=>[a,rows[r][c]])));
 const commercial=['2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02'];
 applications.forEach((a,r)=>expected.commercial.本局[a]=commercial[r]);
 assert.deepEqual(s.kochi,expected);
});

// 既存の公式奈良PDF(2026-09-28)の座標を使い、日付だけを置換した合成年末ケース。
// 最新PDFの実値を写したfixtureではない。
const nara = JURISDICTIONS.find(j=>j.id==='nara');
const naraOriginal = JSON.parse(fs.readFileSync(new URL('fixtures/nara-20260928.json',import.meta.url))).items;
const dateText = value => {
 const date=new Date(value+'T00:00:00Z');
 return Number(value.slice(5,7))+'月'+Number(value.slice(8))+'日('+'日月火水木金土'[date.getUTCDay()]+')';
};
const naraYearEndItems = (updated='2026-12-25') => {
 const dates = {
  '9月16日(水)':'2026-12-18','9月17日(木)':'2026-12-21','9月18日(金)':'2026-12-22',
  '9月24日(木)':'2026-12-23','9月25日(金)':'2026-12-24','9月28日(月)':'2026-12-25',
  '9月29日(火)':'2026-12-28','9月30日(水)':'2027-01-04','10月1日(木)':'2027-01-05',
  '10月2日(金)':'2027-01-06','10月5日(月)':'2027-01-07','10月6日(火)':'2027-01-08',
  '10月7日(水)':'2027-01-12','10月8日(木)':'2027-01-13','10月9日(金)':'2027-01-14',
  '10月14日(水)':'2027-01-18','10月16日(金)':'2027-01-20'
 };
 return naraOriginal.map(item=>({...item,text:/更新$/.test(item.text)?dateText(updated)+'更新':dates[item.text]?dateText(dates[item.text]):item.text}));
};
test('奈良: 年末に12月申請→翌年1月完了となっても申請年が前年にずれない',()=>{
 const s=makeStores();
 parseMatrixCoordinateItems(naraYearEndItems(),s,nara,Date.parse('2026-12-25T10:26:34Z'));
 validateJurisdiction(s,nara);
 assert.equal(s.nara.realEstate.本局['2026-12-18'],'2027-01-08');
 assert.equal(s.nara.realEstate.中和支局['2026-12-18'],'2026-12-28');
 assert.equal(s.nara.commercial.本局['2026-12-18'],'2027-01-06');
 assert.equal(Object.keys(s.nara.realEstate.本局).length,6);
 assert.equal(Object.keys(s.nara.commercial.本局).length,6);
 for (const offices of Object.values(s.nara)) for (const days of Object.values(offices)) assert.ok(Object.keys(days).every(d=>d.startsWith('2026-12-')));
});
test('奈良: 年始の更新日を基準に前年12月申請を正しく割り当てる',()=>{
 const s=makeStores();
 parseMatrixCoordinateItems(naraYearEndItems('2027-01-04'),s,nara,Date.parse('2027-01-04T01:00:00Z'));
 assert.equal(s.nara.realEstate.本局['2026-12-18'],'2027-01-08');
});
test('奈良: 1月に12月更新PDFを取得しても翌年に誤ってずらさない',()=>{
 const s=makeStores();
 parseMatrixCoordinateItems(naraYearEndItems(),s,nara,Date.parse('2027-01-03T01:00:00Z'));
 assert.equal(s.nara.realEstate.本局['2026-12-18'],'2027-01-08');
});
test('奈良: 更新日やセルの曜日が一致しなければ取得を失敗にする',()=>{
 const items=naraYearEndItems();
 assert.throws(()=>parseMatrixCoordinateItems(items.map(i=>i.text.endsWith('更新')?{...i,text:'12月25日(木)更新'}:i),makeStores(),nara,Date.parse('2026-12-25T10:00:00Z')),/曜日が一致しません/);
 assert.throws(()=>parseMatrixCoordinateItems(items.map(i=>i.text==='1月8日(金)'?{...i,text:'1月8日(木)'}:i),makeStores(),nara,Date.parse('2026-12-25T10:00:00Z')),/曜日が一致しません/);
 assert.throws(()=>parseMatrixCoordinateItems(items.filter(i=>!i.text.endsWith('更新')),makeStores(),nara,Date.parse('2026-12-25T10:00:00Z')),/更新日を一意に特定/);
});
test('奈良: 過去に年誤りで蓄積された年末行は保存したまま隔離し、正常年は残す',()=>{
 const previous={parserRevision:'coordinates-20260928',data:{nara:{commercial:{本局:{
  '2025-12-21':'2026-01-05','2025-12-28':'2026-01-06','2026-12-17':'2026-12-28','2025-12-07':'2025-12-15'
 }}}}};
 const s=makeStores();
 parseMatrixCoordinateItems(naraYearEndItems(),s,nara,Date.parse('2026-12-25T10:00:00Z'));
 const out=buildOutput(s,{},previous);
 assert.equal(out.data.nara.commercial.本局['2025-12-21'],'2026-01-05');
 assert.deepEqual(out.quarantinedDates['nara|commercial|本局'],['2025-12-21','2025-12-28']);
 assert.equal(out.data.nara.commercial.本局['2026-12-17'],'2026-12-28');
 assert.equal(out.data.nara.commercial.本局['2026-12-18'],'2027-01-06');
 assert.ok(out.publishedDates.nara.commercial.本局.every(d=>d.startsWith('2026-12-')));
});
