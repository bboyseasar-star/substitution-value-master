// main.js ── 代入と式の値
'use strict';

/* ===== 採点（DOM にさわらない。回帰テストからも呼ぶ） =====
   採点は部品 GraderCore（grader-core.js）に任せる。正解は文字列で渡し、浮動小数点数で比べない。
   式の値は「計算を終えた1つの数」で答える。x= は付けない（lhs なし）。整数に等しい小数（-12.0）は○。 */
// x= を付けた答えへの一言（「1,1」のような読めない入力には部品の一言を出す）
var SUBST_LHS_MESSAGE = 'x= は付けずに、式の値（数）だけを書こう';
var SUBST_MESSAGES = {
  expression: '計算を最後までして、1つの数で答えよう',
  hasLetter: '文字が残っています。数を代入して計算しよう',
  unknownLetter: '文字が残っています。数を代入して計算しよう'
};
function gradeAnswer(q, raws){
  var raw = raws && raws[0];
  // 空欄・空の枠は採点しない（書き直しを促す）
  if (GraderCore.isBlank(raw) || GraderCore.hasEmptySlot(raw)) return { status: 'empty', reason: 'empty' };
  return GraderCore.gradeNumber(raw, String(q.answerLatex), {});
}
// ×・△のときに出す一言（部品の一言が無いときはアプリの一言。未約分は方針どおり一言なし）
function gradeMessage(r, raw){
  if (!r || r.status === 'correct') return '';
  if (r.reason === 'separator' && /^\s*[a-zA-Zａ-ｚＡ-Ｚ]\s*[=＝]/.test(String(raw == null ? '' : raw))) return SUBST_LHS_MESSAGE;
  return GraderCore.message(r) || SUBST_MESSAGES[r.reason] || '';
}
// 仮想キーボード（タッチ端末）の ⏎ は keydown ではなく beforeinput（inputType: insertLineBreak）で届く。
// キーボードの Enter（keydown）は部品の onEnter が受けて既定の動きを止めるので、⏎ と二重にならないよう時刻でも確かめる。
function bindVirtualEnter(mf, fn){
  let lastKey=0;
  mf.addEventListener('keydown',e=>{ if(e.key==='Enter') lastKey=Date.now(); },true);
  mf.addEventListener('beforeinput',e=>{
    if(e.inputType!=='insertLineBreak') return;
    e.preventDefault();
    if(Date.now()-lastKey<400) return;
    fn();
  });
}
// 問題を締め切ったら仮想キーボードを閉じる（「次へ」を隠さないように）
function closeVirtualKeyboard(){
  try{ if(window.mathVirtualKeyboard) window.mathVirtualKeyboard.hide(); }catch(_){}
  const a=document.activeElement;
  if(a&&a.tagName==='MATH-FIELD'){ try{ a.blur(); }catch(_){} }
}


(function(){

/* ===== localStorage ===== */
const STORE_KEY = 'substitution_value_master_v1';
const mem = {};
const store = {
  get(k){ try{ return localStorage.getItem(k); }catch(e){ return mem[k]??null; } },
  set(k,v){ try{ localStorage.setItem(k,v); }catch(e){ mem[k]=v; } },
  del(k){ try{ localStorage.removeItem(k); }catch(e){ delete mem[k]; } }
};
function loadData(){ try{ return JSON.parse(store.get(STORE_KEY))||{high:0,history:[]}; }catch(e){ return {high:0,history:[]}; } }
function saveData(d){ store.set(STORE_KEY, JSON.stringify(d)); }

/* ===== 状態 ===== */
let level=1, session=[], idx=0, score=0, hintStep=0, locked=false, results=[];
let reviewMode=false;      // まちがい復習中は履歴に記録しない
let nextReadyAt=0;         // 採点・ギブアップの直後は「次へ」を押せない（決定の連打で結果を読まずに進まないように）
const NEXT_GUARD_MS=400;
let fields=[];
let lastFocused=null;
const QN = 5;

/* ===== DOM ===== */
const $ = id=>document.getElementById(id);
const screens = { start:$('screen-start'), quiz:$('screen-quiz'), result:$('screen-result') };
function show(name){ Object.values(screens).forEach(s=>s.classList.remove('active')); screens[name].classList.add('active'); }
function typeset(el){ if(window.MathJax&&MathJax.typesetPromise) MathJax.typesetPromise(el?[el]:undefined).catch(()=>{}); }

/* ===== レベル選択 ===== */
document.querySelectorAll('.level-btn').forEach(btn=>{
  btn.onclick=()=>{ document.querySelectorAll('.level-btn').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); level=+btn.dataset.level; };
});

/* ===== 履歴 ===== */
function renderHome(){
  const d=loadData();
  $('high-score').textContent=d.high||0;
  const list=$('history-list');
  if(!d.history||!d.history.length){ list.innerHTML='<p class="no-history">まだ記録がないよ！</p>'; return; }
  list.innerHTML=d.history.slice(-20).reverse().map(h=>{
    const pass=h.score>=Math.ceil(h.total*0.8);
    return `<div class="history-item"><span>${h.date} <small>Lv.${h.level}</small></span><span class="${pass?'pass':'fail'}">${h.score}/${h.total} ${pass?'合格':' '}</span></div>`;
  }).join('');
}

/* ===== 入力フィールド生成 ===== */
// 欄は問題ごとに作り直すので、setupMathField は欄を作るたびに1回だけ呼ぶ（要素が新しいので Enter は重ならない）
function buildFields(q){
  const row=$('answer-row'); row.innerHTML=''; fields=[];
  q.inputs.forEach((inp,i)=>{
    if(inp.before){ const sp=document.createElement('span'); sp.className='ans-fix'; sp.innerHTML=inp.before; row.appendChild(sp); }
    const wrap=document.createElement('span'); wrap.className='mf-inline';
    const mf=document.createElement('math-field'); mf.dataset.i=i;
    wrap.appendChild(mf); row.appendChild(wrap);
    if(inp.after){ const sp=document.createElement('span'); sp.className='ans-fix'; sp.innerHTML=inp.after; row.appendChild(sp); }
    mf.addEventListener('focus',()=>{ lastFocused=mf; });
    GraderCore.setupMathField(mf,{ onEnter:()=>{ if(!locked) submit(); else goNext(); } });
    bindVirtualEnter(mf,()=>{ if(!locked) submit(); else goNext(); });
    // タッチ端末では欄をタップすると仮想キーボードが出るように（物理キーボードでは出ない）
    mf.setAttribute('math-virtual-keyboard-policy','auto'); try{ mf.mathVirtualKeyboardPolicy='auto'; }catch(_){}
    fields.push(mf);
  });
  lastFocused=fields[0]||null;
  typeset(row);
}
function getVal(mf){ return mf.getValue?mf.getValue('latex'):mf.value; }

/* ===== ヘルパーキー ===== */
document.querySelector('.helper-keys').addEventListener('click',e=>{
  const b=e.target.closest('.hkey'); if(!b||locked) return;
  const f=lastFocused||fields[0]; if(!f) return;
  if(b.dataset.cmd==='frac'){ try{ f.executeCommand(['insert','\\frac{#0}{#?}']); }catch(_){ try{ f.insert('\\frac{#0}{#?}'); }catch(__){} } }
  else if(b.dataset.cmd==='minus'){ try{ f.insert('-'); }catch(_){} }
  else if(b.dataset.cmd==='clear'){ f.value=''; }
  f.focus();
});

/* ===== ゲーム進行 ===== */
function startGame(reuse){
  if(!reuse) session=generateSession(level,QN);
  reviewMode=false;
  idx=0; score=0; results=[];
  $('level-tag').textContent='Lv.'+level;
  show('quiz'); loadQuestion();
}
function loadQuestion(){
  locked=false; hintStep=0;
  resetNote();
  const q=session[idx];
  $('q-counter').textContent=`Q ${idx+1} / ${session.length}`;
  $('progress-fill').style.width=(idx/session.length*100)+'%';
  $('score-display').textContent=score+'点';
  $('question-label').innerHTML=q.label;
  $('question-display').innerHTML=q.display||'';
  $('question-extra').innerHTML=q.extra||'';
  $('feedback-box').className='feedback-box hidden';
  resetHints();
  $('hint-btn').classList.remove('hidden'); $('hint-btn').textContent='💡 ヒント'; $('hint-btn').disabled=false;
  $('submit-btn').classList.remove('hidden'); $('submit-btn').disabled=false;
  $('next-btn').classList.add('hidden');
  buildFields(q);
  setTimeout(()=>{ try{ fields[0].focus(); }catch(_){} },60);
  setTimeout(()=>{ try{ if(window.clearMemo) window.clearMemo(); }catch(_){} },80);
  typeset(screens.quiz);
}

function submit(){
  if(locked) return;
  const q=session[idx];
  const userVals=fields.map(getVal);
  const r=gradeAnswer(q,userVals);
  // 空欄・空の枠は採点しない（問題は締め切らない）
  if(r.status==='empty'){ flashNote(userVals.some(v=>GraderCore.hasEmptySlot(v))?'空いている枠があるよ。数を入れてね':'答えを入力してね！'); return; }
  finishQuestion(r, userVals);
}
let noteTimer;
// 入力の案内を元に戻す（採点後・次の問題で、空欄の案内が残らないように）
function resetNote(){
  const note=document.querySelector('.input-note');
  clearTimeout(noteTimer);
  if(note&&note.dataset.orig!==undefined){ note.textContent=note.dataset.orig; }
  if(note) note.style.color='';
}
function flashNote(msg){
  const note=document.querySelector('.input-note');
  note.dataset.orig=note.dataset.orig||note.textContent;
  note.textContent=msg; note.style.color='var(--ng)';
  clearTimeout(noteTimer); noteTimer=setTimeout(()=>{ note.textContent=note.dataset.orig; note.style.color=''; },1600);
}
function userEqLatex(q,userVals){
  // before/after に含まれる \( \) を除去し、外側で1回だけ数式化（入れ子で壊れるのを防ぐ）
  return q.inputs.map((inp,i)=>{
    const b=(inp.before||'').replace(/\\[()]/g,'');
    const a=(inp.after||'').replace(/\\[()]/g,'');
    return `${b}${cleanLatex(userVals[i]||'?')}${a}`;
  }).join('');
}
// MathJax が知らない MathLive の命令をそろえ、HTML として危ない文字を逃がす（生の LaTeX を画面に漏らさない）
function cleanLatex(s){
  return escapeHtml(String(s).replace(/\\dfrac/g,'\\frac').replace(/\\mleft/g,'\\left').replace(/\\mright/g,'\\right')
    .replace(/\\placeholder\{[^{}]*\}/g,'\\square').replace(/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)/g,'\\frac{$1}{$2}'));
}
function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function markIcon(status){ return status==='correct'?'⭕':status==='negDenominator'?'△':'❌'; }

// r: 採点結果（GraderCore）。ギブアップのときは null
function finishQuestion(r,userVals,gaveUp){
  locked=true;
  nextReadyAt=Date.now()+NEXT_GUARD_MS;
  resetNote();
  closeVirtualKeyboard();
  const q=session[idx];
  const status=gaveUp?'wrong':r.status;
  const ok=status==='correct';
  if(ok) score+=20;
  $('score-display').textContent=score+'点';
  // ギブアップでも、何か書いてあればその答えを「あなたの答え」に残す
  const typed=(userVals||[]).some(v=>!GraderCore.isBlank(v));
  const shownVals=(gaveUp&&!typed)?null:userVals;
  results.push({ q, userVals: shownVals, ok, status });
  const fb=$('feedback-box');
  if(ok){
    fb.className='feedback-box ok';
    fb.innerHTML='<div class="fb-row" style="font-weight:700;font-size:2.2vh">⭕ 正解！</div>';
    fb.classList.remove('hidden');
    typeset(fb);
  }
  else{
    fb.className='feedback-box hidden';
    fb.innerHTML='';
    appendCorrection(q,shownVals,gaveUp,r);
  }
  $('submit-btn').classList.add('hidden'); $('hint-btn').classList.add('hidden');
  $('next-btn').classList.remove('hidden');
  if(ok) try{ confetti({particleCount:60,spread:55,origin:{y:.7}}); }catch(_){}
}

/* ヒント（積み重ね式・右カラム固定） */
const HINT_PLACEHOLDER='<div class="hint-placeholder">💡 ヒントを押すと、ここに順番に出るよ</div>';
function resetHints(){
  const box=$('hint-text');
  // 右カラムは最初から表示（空でもプレースホルダーで埋める）
  box.className='hint-text';
  box.innerHTML=HINT_PLACEHOLDER;
}
function appendHint(html,stepNo,isAnswer){
  const box=$('hint-text');
  box.classList.remove('hidden');
  // 最初のヒントが出たらプレースホルダーを消す
  const ph=box.querySelector('.hint-placeholder');
  if(ph) ph.remove();
  const block=document.createElement('div');
  block.className='hint-step'+(isAnswer?' hint-step--answer':'');
  const label=isAnswer?'答え':('ステップ'+stepNo);
  block.innerHTML='<span class="hint-step-no">'+label+'</span>'
    +'<span class="hint-step-body">'+html+'</span>';
  box.appendChild(block);
  typeset(box);
  box.scrollTop=box.scrollHeight;
}
function appendCorrection(q,userVals,gaveUp,r){
  const box=$('hint-text');
  box.classList.remove('hidden');
  const ph=box.querySelector('.hint-placeholder');
  if(ph) ph.remove();
  const old=box.querySelector('.correction-card');
  if(old) old.remove();
  const tri=!gaveUp&&r&&r.status==='negDenominator';
  const msg=gaveUp?'':gradeMessage(r,userVals&&userVals[0]);
  const block=document.createElement('div');
  block.className='correction-card'+(tri?' is-partial':'');
  block.innerHTML=`<span class="correction-title">${gaveUp?'🏳️ ギブアップ':tri?'△ おしい！（0点）':'❌ ざんねん…'}</span>
    ${msg?`<div class="correction-msg">${escapeHtml(msg)}</div>`:''}
    <div><span class="correction-label">正しい答え</span> \\(${q.answerLatex}\\)</div>
    <div><span class="correction-label">あなたの答え</span> ${!userVals?'（なし）':`\\(${userEqLatex(q,userVals)}\\)`}</div>
    <div><span class="correction-label">解き方</span> ${q.solution}</div>`;
  box.appendChild(block);
  typeset(box);
  box.scrollTop=box.scrollHeight;
}
$('hint-btn').onclick=async()=>{
  if(locked) return;
  const q=session[idx];
  if(hintStep>=q.hints.length-1){
    if(!(await showConfirm({title:'答えを見る？',message:'次のヒントは答えだよ！見ると不正解（ギブアップ）になります。',okText:'見る',danger:true}))) return;
    if(locked) return;
    appendHint(q.hints[q.hints.length-1], hintStep+1, true);
    finishQuestion(null, fields.map(getVal), true); return;
  }
  appendHint(q.hints[hintStep], hintStep+1, false);
  hintStep++;
  if(hintStep>=q.hints.length-1) $('hint-btn').textContent='⚠️ 答えを見る';
};

// 次の問題へ（採点・ギブアップの直後の少しの間と、採点前は進まない）
function goNext(){
  if(!locked || Date.now()<nextReadyAt) return;
  if(!screens.quiz.classList.contains('active')) return;
  idx++; if(idx>=session.length) showResult(); else loadQuestion();
}
$('next-btn').onclick=goNext;
// 採点後の Enter で次へ（欄の外にフォーカスがあるとき。欄の中は onEnter、ボタンはボタン自身が受ける）
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229) return;
  const t=e.target;
  if(t&&(t.tagName==='MATH-FIELD'||t.tagName==='BUTTON'||t.tagName==='INPUT')) return;
  if(!$('modal-overlay').classList.contains('hidden')) return;
  if(locked){ e.preventDefault(); goNext(); }
});

/* ===== 結果 ===== */
function showResult(){
  $('progress-fill').style.width='100%'; show('result');
  const total=session.length, max=total*20;
  $('result-score').textContent=`${score} / ${max} 点`;
  const pass=score>=Math.ceil(max*0.8);
  const msgs=pass?['🏆 代入クリア！','🔥 完ぺき！式の値マスター！','⭐ すごい！この調子！']
                 :['📘 もう一回チャレンジ！','💪 おしい！復習しよう','🌱 まちがいは成長のチャンス'];
  $('result-badge').textContent=pick(msgs);
  if(pass) try{ burst(); }catch(_){}
  if(!reviewMode){ // まちがい復習の得点は履歴・最高スコアに入れない
    const d=loadData(); d.high=Math.max(d.high||0,score); d.history=d.history||[];
    d.history.push({ date:new Date().toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}), score, total:max, level });
    if(d.history.length>50) d.history=d.history.slice(-50); saveData(d);
  }
  const wrong=results.filter(r=>!r.ok);
  $('review-wrong-btn').classList.toggle('hidden',wrong.length===0);
  $('review-list').innerHTML=results.map((r,i)=>`<div class="review-item ${r.ok?'ok':'ng'}">
      <div class="ri-q">${markIcon(r.status)} 第${i+1}問　${r.q.display||''}　${(r.q.extra||'').replace(/<\/?div[^>]*>/g,'')}</div>
      <div class="ri-ans">あなた: ${r.userVals?`\\(${userEqLatex(r.q,r.userVals)}\\)`:'なし'} ／ 正解: \\(${r.q.answerLatex}\\)</div></div>`).join('');
  typeset($('review-list'));
}
function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
function burst(){ const end=Date.now()+800; (function f(){ confetti({particleCount:5,angle:60,spread:55,origin:{x:0}}); confetti({particleCount:5,angle:120,spread:55,origin:{x:1}}); if(Date.now()<end) requestAnimationFrame(f); })(); }

/* ===== ボタン ===== */
$('quit-btn').onclick=()=>{ showConfirm({title:'ホームに戻る？',message:'いまのチャレンジは記録されません。',okText:'戻る'}).then(ok=>{ if(ok){ renderHome(); show('start'); } }); };
$('submit-btn').onclick=submit;
$('start-btn').onclick=()=>startGame(false);
$('retry-btn').onclick=()=>startGame(false);
$('home-btn').onclick=()=>{ renderHome(); show('start'); };
$('review-wrong-btn').onclick=()=>{
  const wrong=results.filter(r=>!r.ok).map((r,i)=>({ ...r.q, id:i }));
  if(!wrong.length) return;
  session=wrong; idx=0; score=0; results=[]; reviewMode=true; $('level-tag').textContent='復習'; show('quiz'); loadQuestion();
};
$('reset-btn').onclick=()=>{ showConfirm({title:'履歴を消す？',message:'学習履歴と最高スコアを消すよ。',okText:'消す',danger:true}).then(ok=>{ if(ok){ store.del(STORE_KEY); renderHome(); } }); };

/* ===== 確認モーダル（confirm 置換） ===== */
function showConfirm({title,message,okText='OK',cancelText='キャンセル',danger=false}){
  return new Promise(resolve=>{
    const ov=$('modal-overlay'),card=$('modal-card');
    $('modal-title').textContent=title; $('modal-message').textContent=message;
    $('modal-ok').textContent=okText; $('modal-cancel').textContent=cancelText;
    $('modal-icon').textContent=danger?'⚠️':'❓'; card.classList.toggle('is-danger',danger);
    ov.classList.remove('hidden');
    const done=v=>{ov.classList.add('hidden');cleanup();resolve(v);};
    const onOk=()=>done(true),onCancel=()=>done(false),onBg=e=>{if(e.target===ov)done(false);};
    function cleanup(){$('modal-ok').removeEventListener('click',onOk);$('modal-cancel').removeEventListener('click',onCancel);ov.removeEventListener('click',onBg);}
    $('modal-ok').addEventListener('click',onOk);$('modal-cancel').addEventListener('click',onCancel);ov.addEventListener('click',onBg);
  });
}

/* ===== 手書き計算メモ（Canvas 2D + Pointer Events） ===== */
function initMemo(){
  const canvas=$('memo-canvas'); if(!canvas) return;
  const ctx=canvas.getContext('2d');
  // 書いた線の控え（欄がいちばん大きかったときの大きさで持つ。欄が縮んでも線を失わない）
  const store=document.createElement('canvas'); const sctx=store.getContext('2d');
  let drawing=false, last=null, curDpr=1;
  function setStyle(c,dpr){ c.setTransform(dpr,0,0,dpr,0,0); c.lineWidth=2.5; c.lineCap='round'; c.lineJoin='round'; c.strokeStyle='#334155'; }
  // 欄の見た目の大きさに、内部の大きさを合わせる（大きさが変わったときだけ。clear=true なら必ず消す）
  function fit(clear){
    const r=canvas.getBoundingClientRect();
    if(r.width<=0||r.height<=0) return;
    const dpr=window.devicePixelRatio||1;
    const w=Math.round(r.width*dpr), h=Math.round(r.height*dpr);
    if(!clear&&canvas.width===w&&canvas.height===h&&curDpr===dpr) return;
    if(clear){ store.width=w; store.height=h; }
    else{
      const k=dpr/curDpr;
      const sw=Math.max(Math.round(store.width*k),w), sh=Math.max(Math.round(store.height*k),h);
      if(sw!==store.width||sh!==store.height){
        const tmp=document.createElement('canvas'); tmp.width=store.width; tmp.height=store.height;
        tmp.getContext('2d').drawImage(store,0,0);
        store.width=sw; store.height=sh;
        sctx.drawImage(tmp,0,0,tmp.width*k,tmp.height*k);
      }
    }
    canvas.width=w; canvas.height=h;
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(store,0,0);
    curDpr=dpr; setStyle(ctx,dpr); setStyle(sctx,dpr);
  }
  // ペン先の位置（見た目と内部の大きさがずれていても、倍率で補正する）
  function pos(e){
    const r=canvas.getBoundingClientRect();
    const sx=r.width>0?canvas.width/r.width/curDpr:1, sy=r.height>0?canvas.height/r.height/curDpr:1;
    return {x:(e.clientX-r.left)*sx,y:(e.clientY-r.top)*sy};
  }
  function line(c,a,b){ c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke(); }
  canvas.addEventListener('pointerdown',e=>{ fit(false); drawing=true; last=pos(e); try{canvas.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); });
  canvas.addEventListener('pointermove',e=>{ if(!drawing) return; const p=pos(e); line(ctx,last,p); line(sctx,last,p); last=p; e.preventDefault(); });
  const stop=()=>{ drawing=false; last=null; };
  canvas.addEventListener('pointerup',stop); canvas.addEventListener('pointercancel',stop); canvas.addEventListener('pointerleave',stop);
  const wipe=c=>{ c.save(); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,c.canvas.width,c.canvas.height); c.restore(); };
  $('memo-clear').addEventListener('click',()=>{ wipe(ctx); wipe(sctx); });
  window.addEventListener('resize',()=>fit(false));
  if(window.ResizeObserver){ new ResizeObserver(()=>fit(false)).observe(canvas); }
  // クイズ表示時・問題切替時にサイズを取り直して消す
  window.clearMemo=()=>{ fit(true); };
  fit(true);
}

/* ===== 起動 ===== */
function boot(){ renderHome(); initMemo(); }
if(document.readyState==='loading') window.addEventListener('DOMContentLoaded',boot); else boot();

})();
