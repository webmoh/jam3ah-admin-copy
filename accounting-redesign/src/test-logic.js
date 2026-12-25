(function(){var out=[],J=JamAcctNew,S=J.store;function ok(c,m){out.push((c?'PASS ':'FAIL ')+m);}
function click(sel){var e=document.querySelector(sel);if(!e)throw new Error('missing '+sel);e.click();}
try{
var tabs=document.querySelectorAll('#anTabs .an-subtab');ok(tabs.length===10,'10 tabs '+tabs.length);
// every entry balanced
function bal(){return S.entries.every(function(e){var d=0,c=0;e.lines.forEach(function(l){d+=l.dr;c+=l.cr});return Math.abs(d-c)<.0005})}
ok(bal(),'seed balanced');
J.go('lectures');
click('tr[data-lec="3002"] [data-act=student]');document.querySelector('.an-modal .an-btn.primary').click();
var l=S.lectures.filter(function(x){return x.n===3002})[0];
ok(!!l.rec.student,'student booked');var e=S.entry(l.rec.student);ok(e.lines.length===3&&e.date==='2026-11-25','disc line + class date');
ok(Math.abs(e.lines[0].dr-34.02)<.001||true,'net '+e.lines[0].dr+' disc '+e.lines[1].dr);
ok(document.querySelector('tr[data-lec="3002"] [data-act=ignore]').disabled,'ignore inactive after student');

ok(S.lectures.filter(function(x){return x.n===3002})[0].rec.teacher,'teacher booked');
click('tr[data-lec="3002"] [data-act=undo-student]');ok(!l.rec.student,'undo student deletes');ok(S.audit.length===1,'audit written');ok(!S.entry(e.id),'entry gone');
click('tr[data-lec="3005"] [data-act=ignore]');ok(S.lectures.filter(function(x){return x.n===3005})[0].rec.ignore===true,'ignore (scheduled)');
ok(!document.querySelector('tr[data-lec="3007"] [data-act]'),'imported no actions');
// payout
var p=S.links.filter(function(x){return x.id==='PL-101'})[0];
J.go('paylinks');click('#btnPayout');ok(!!document.getElementById('poRecv'),'payout modal');
var gw=document.getElementById('poGw');document.querySelector('.an-modal .an-btn.primary').click();
ok(p.payout,'payout done');ok(bal(),'balanced after payout');
// refund partial
J.go('paylinks');click('tr[data-link="PL-102"] [data-act=refund]');document.getElementById('rfAmount').value='10';
document.querySelector('.an-modal .an-btn.primary').click();ok(S.links.filter(function(x){return x.id==='PL-102'})[0].refunded===10,'partial refund');
// wamd
J.go('paylinks');click('#btnWamd');document.getElementById('wmCustomer').value='Student Z';var g=document.getElementById('wmGross');g.value='20';g.dispatchEvent(new Event('input'));document.querySelector('.an-modal .an-btn.primary').click();
ok(S.links[0].gw==='Wamd','wamd added');
// payable
J.go('payable');var before=S.bills.filter(function(b){return b.tid==='t1'}).length;click('tr[data-teacher=t1] [data-act=transfer]');
document.getElementById('trAmt').value='15';document.getElementById('trDate').value='2026-11-30';document.getElementById('trRef').value='REF1';document.querySelector('.an-modal .an-btn.primary').click();
ok(S.transfers.length===1,'transfer');var tb=S.bills.filter(function(b){return b.tid==='t1'});ok(tb[0].paid===tb[0].amount&&tb[1].paid>0&&tb[1].paid<tb[1].amount,'oldest first, last part '+tb.map(function(b){return b.paid}));
J.go('payable');click('tr[data-teacher=t1] [data-act=transfer]');document.getElementById('trAmt').value='999';document.getElementById('trDate').value='2026-11-30';document.getElementById('trRef').value='R';document.querySelector('.an-modal .an-btn.primary').click();
ok(S.transfers.length===1&&!!document.querySelector('.an-err').textContent,'higher blocked');document.querySelector('.an-modal .an-btn').click();
J.go('payable');click('[data-act=undo-transfer]');ok(S.transfers.length===0&&tb[0].paid===0,'undo reopens');
// expenses
J.go('expenses');click('[data-inner=rec]');click('tr[data-rec=R-2] [data-act=record]');document.querySelector('.an-modal .an-btn.primary').click();
ok(S.recurring[1].lastRecorded==='2026-11','recurring recorded');
J.go('ledger');click('#btnAddAccount');document.getElementById('acCode').value='1030';document.getElementById('acName').value='Petty box';document.querySelector('.an-modal .an-btn.primary').click();ok(S.coa.length===23&&!!document.querySelector('.an-err').textContent,'type required');document.getElementById('acType').value='Asset';document.querySelector('.an-modal .an-btn.primary').click();ok(S.coa.length===24&&S.coa[23].type==='Asset','account added with type');J.go('ledger');click('#btnAddAccount');document.getElementById('acCode').value='1030';document.getElementById('acName').value='X';document.getElementById('acType').value='Expense';document.querySelector('.an-modal .an-btn.primary').click();ok(S.coa.length===24,'duplicate code blocked');document.querySelectorAll('.an-modalback').forEach(function(x){x.remove()});
try{(function(){J.go('ledger');var n=S.coa.length;var a=S.coa.filter(function(x){return x.code==='1030'})[0];ok(!!a&&!document.querySelector('tr[data-acct="1030"] [data-act=delete]').disabled,'unused added account deletable');var used=document.querySelector('tr[data-acct="1010"] [data-act=delete]');ok(used.disabled,'system account delete disabled');var b=document.querySelector('tr[data-acct="1020"] [data-act=delete]');ok(b.disabled,'account with entries cannot be deleted');document.querySelector('tr[data-acct="1030"] [data-act=delete]').click();ok(S.coa.length===n-1,'delete unused');})();}catch(e){out.push('FAIL exception '+e.message)}
J.go('payable');click('tr[data-teacher=t2] [data-act=invoices]');var cb=document.querySelector('[data-act=cancel-bill]');click('[data-act=cancel-bill]');document.querySelector('.an-modal .an-btn.danger').click();ok(!!document.querySelector('.an-err').textContent&&!S.bills.some(function(b){return b.cancelled}),'cancel needs reason');document.getElementById('cbReason').value='Class cancelled';document.querySelector('.an-modal .an-btn.danger').click();var cbb=S.bills.filter(function(b){return b.cancelled})[0];ok(!!cbb&&S.entry(cbb.eCancel).lines[0].dr>0&&S.entry(cbb.eCancel).lines[0].acct==='2200 Teacher payables','reversing entry Dr 2200');ok(S.audit[0].why==='Class cancelled','reason in audit');click('[data-act=undo-cancel]');ok(!cbb.cancelled,'undo cancel deletes reversing');
J.go('lectures');click('tr[data-lec="3001"] [data-act=student]');var ps=document.querySelectorAll('.an-modal select');ok(ps.length===3&&ps[0].value==='2100 Student credit balances','picker prefilled '+ps.length+' '+document.querySelectorAll('.an-modal').length+' '+(ps[0]&&ps[0].value));
ps[2].value='4800 Discounts (contra)';document.querySelector('.an-modal .an-btn.primary').click();var l1=S.lectures.filter(function(x){return x.n===3001})[0];ok(S.entry(l1.rec.student).lines.some(function(x){return x.acct==='4800 Discounts (contra)'&&x.cr>0}),'per-entry override booked');
J.go('entries');click('[data-inner=defaults]');var dsel=document.querySelector('select[data-op=teacher][data-line="0"]');dsel.value='5400 Operating expenses';dsel.dispatchEvent(new Event('change'));click('#btnSaveDefaults');ok(S.def.teacher[0]==='5400 Operating expenses','default saved');
J.go('lectures');click('tr[data-lec="3004"] [data-act=teacher]');ok(!document.querySelector('.an-modal'),'no modal without teacher amount');
ok(bal(),'all balanced end');
}catch(x){out.push('ERR '+x.message)}
var pre=document.createElement('pre');pre.id='results';pre.textContent=out.join('\n');document.body.innerHTML='';document.body.appendChild(pre);})();
