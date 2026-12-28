import test from 'node:test';
import assert from 'node:assert/strict';
import {JURISDICTIONS, makeStores, parseHtmlTables, dateContext, parseMD, resolveDatePair, buildOutput} from '../scraper/scrape.mjs';

const time=Date.parse('2026-12-25T02:00:00Z');
const pair=(a,b,now=time,source='')=>resolveDatePair(dateContext(source,now),parseMD(a),parseMD(b));
const expected={applyISO:'2026-12-25',completeISO:'2027-01-07'};

test('明示された令和年度と年のないセルの混在を正しく変換する',()=>{
 for(const a of ['令和8年12月25日(金)','１２月２５日（金）','2026年12月25日(金)'])
 for(const b of ['令和9年1月7日(木)','１月７日（木）','2027年1月7日(木)'])
  assert.deepEqual(pair(a,b),expected);
 assert.deepEqual(pair('12月25日(金)','1月7日(木)',Date.parse('2027-01-04T00:00:00Z')),expected);
 assert.deepEqual(pair('1月4日(月)','1月7日(木)',Date.parse('2027-01-04T00:00:00Z')),{applyISO:'2027-01-04',completeISO:'2027-01-07'});
 // JSTでは1月4日だがUTCは1月3日。
 assert.deepEqual(pair('1月4日(月)','1月7日(木)',Date.parse('2027-01-03T15:10:00Z')),{applyISO:'2027-01-04',completeISO:'2027-01-07'});
});

test('大阪の年末形式：同じ申請日の不動産・商業の完了年が異なっても正しく読む',()=>{
 const s=makeStores(), j=JURISDICTIONS.find(j=>j.id==='osaka');
 const html='<p>最終更新日：令和8年12月25日(金)</p><h2>本局</h2><table><tr><th>申請日</th><th>不動産（権利）</th><th>不動産（表示）</th><th>商業・法人</th></tr><tr><td>12月25日(金)</td><td>1月8日(金)</td><td>1月12日(火)</td><td>1月7日(木)</td></tr><tr><td>12月24日(木)</td><td>12月28日(月)</td><td>1月5日(火)</td><td>1月6日(水)</td></tr></table>';
 parseHtmlTables(html,s,j,time);
 assert.deepEqual(s.osaka.commercial.本局,{'2026-12-25':'2027-01-07','2026-12-24':'2027-01-06'});
 assert.deepEqual(s.osaka.realEstate.本局,{'2026-12-25':'2027-01-08','2026-12-24':'2026-12-28'});
});

test('過去の東京申請分を取得し直しても現在年に読み替えない',()=>{
 const ctx='東京法務局 （ 令和8年8月19日（水） ～ 令和8年8月27日（木） 申請分）';
 assert.deepEqual(pair('8月25日(火)','9月2日(水)',Date.parse('2027-09-04T00:00:00Z'),ctx),{applyISO:'2026-08-25',completeISO:'2026-09-02'});
});

test('年なしセルの曜日や申請分の範囲が矛盾した日付は公開候補に入れない',()=>{
 const j=JURISDICTIONS.find(j=>j.id==='osaka'),s=makeStores();
 const html='<h2>本局</h2><table><tr><th>申請日</th><th>商業・法人</th></tr><tr><td>12月25日(木)</td><td>1月7日(木)</td></tr><tr><td>12月24日(木)</td><td>1月6日(水)</td></tr></table>';
 parseHtmlTables(html,s,j,time);
 assert.deepEqual(s.osaka.commercial.本局,{'2026-12-24':'2027-01-06'});
});

test('全局の誤年履歴は保持して隔離し、公式の新しい日付だけを採用する',()=>{
 const previous={parserRevision:'coordinates-20260928',data:Object.fromEntries(JURISDICTIONS.map(j=>[j.id,{realEstate:{本局:{'2025-12-25':'2026-01-07','2026-12-17':'2026-12-25'}}}]))};
 const stores=makeStores();
 for(const j of JURISDICTIONS)stores[j.id].realEstate.本局={'2026-12-25':'2027-01-07'};
 const output=buildOutput(stores,{},previous);
 for(const j of JURISDICTIONS){
  assert.deepEqual(output.quarantinedDates[j.id+'|realEstate|本局'],['2025-12-25']);
  assert.equal(output.data[j.id].realEstate.本局['2025-12-25'],'2026-01-07');
  assert.equal(output.data[j.id].realEstate.本局['2026-12-17'],'2026-12-25');
  assert.deepEqual(output.publishedDates[j.id].realEstate.本局,['2026-12-25']);
 }
 const next=buildOutput(makeStores(),{},output);
 assert.deepEqual(next.quarantinedDates,output.quarantinedDates);
});
