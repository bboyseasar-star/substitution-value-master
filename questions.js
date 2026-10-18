// questions.js ── 代入と式の値
const RNG=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1));
const pick=a=>a[Math.floor(Math.random()*a.length)];
function nonZero(){ let n; do{ n=RNG(-5,5); }while(n===0); return n; }
function paren(n){ return n<0?`(${n})`:String(n); }
function signed(n){ return n<0?`-${Math.abs(n)}`:`+${n}`; }
function term(a,v){ return a===1?v:a===-1?`-${v}`:`${a}${v}`; }
function expression1(a,b){ return b===0?term(a,'x'):`${term(a,'x')}${signed(b)}`; }
function expression2(a,b){
  const second=term(Math.abs(b),'y');
  return b<0?`${term(a,'x')}-${second}`:`${term(a,'x')}+${second}`;
}
// 係数 × (代入した数) の表示（係数 1 は書かない、-1 は - だけ）
// 代入した数が 0 のときは「-0」「+0」にならないよう、かけ算のまま書く（-1×0）
function coefTimes(a,p){ return p==='0'?`${a}\\times0`:a===1?p:a===-1?`-${p}`:`${a}\\times${p}`; }
function makeQuestion({level,values,expr,answer,hints,solution,key}){
  return {level,label:'次の式の値を求めなさい',display:`\\(${values}\\) のとき`,
    extra:`<div class="target-expression">\\(${expr}\\)</div>`,
    inputs:[{before:'',after:''}],answers:[answer],answerLatex:String(answer),
    hints,solution,key};
}
function genLevel1(){
  const a=nonZero(),b=RNG(-5,5),x=RNG(-5,5),expr=expression1(a,b),answer=a*x+b;
  const sub=`${coefTimes(a,paren(x))}${b===0?'':signed(b)}`;
  return makeQuestion({level:1,values:`x=${x}`,expr,answer,key:`${x}|${expr}`,
    hints:[`\\(x\\) を \\(${paren(x)}\\) に置きかえよう。負の数にはカッコをつけるよ。`,
      `代入すると \\(${sub}\\)。かけ算を先に計算しよう。`,`答えは \\(${answer}\\)`],
    solution:`\\(${expr}=${sub}=${answer}\\)`});
}
function genLevel2(){
  const a=nonZero(),b=nonZero(),x=RNG(-5,5),y=RNG(-5,5),expr=expression2(a,b),answer=a*x+b*y;
  const second=b<0?`-${Math.abs(b)===1&&y!==0?paren(y):`${Math.abs(b)}\\times${paren(y)}`}`:`+${b===1&&y!==0?paren(y):`${b}\\times${paren(y)}`}`;
  const sub=`${coefTimes(a,paren(x))}${second}`;
  return makeQuestion({level:2,values:`x=${x},\\ y=${y}`,expr,answer,key:`${x}|${y}|${expr}`,
    hints:[`\\(x\\) を \\(${paren(x)}\\) に、\\(y\\) を \\(${paren(y)}\\) に置きかえよう。`,
      `代入すると \\(${sub}\\)。かけ算を先に計算しよう。`,`答えは \\(${answer}\\)`],
    solution:`\\(${expr}=${sub}=${a*x}${b*y<0?'':'+'}${b*y}=${answer}\\)`});
}
function genLevel3(){
  const x=nonZero(),pattern=pick(['neg','square','negativeSquare','parenSquare']);
  let expr,answer,h1,h2,solution;
  if(pattern==='neg'){
    expr='-x';answer=-x;h1=`\\(-x\\) は、\\(x\\) の符号を反対にする意味だよ。`;
    h2=`代入すると \\(-${paren(x)}=${answer}\\)。`;solution=`\\(-x=-${paren(x)}=${answer}\\)`;
  }else if(pattern==='square'){
    expr='x^2';answer=x*x;h1=`\\(x^2\\) は、\\(x\\) を2回かける意味だよ。`;
    h2=`まず累乗をかけ算に直すと \\(x^2=x\\times x\\)。そこへ \\(x=${x}\\) を代入しよう。`;
    solution=`\\(x^2=${paren(x)}^2=${paren(x)}\\times${paren(x)}=${answer}\\)`;
  }else if(pattern==='negativeSquare'){
    expr='-x^2';answer=-(x*x);h1=`⚠️ \\(-x^2\\) は「\\(x\\) を2乗してからマイナス」。\\(-(x^2)\\) と同じだよ。`;
    h2=`まず累乗をかけ算に直すと \\(-x^2=-(x\\times x)\\)。マイナスは、かけ算の答え全体につくよ。`;
    solution=`\\(-x^2=-${paren(x)}^2=-(${x*x})=${answer}\\)`;
  }else{
    expr='(-x)^2';answer=x*x;h1=`⚠️ \\((-x)^2\\) は「\\(-x\\) 全体を2乗」。結果は正になるよ。`;
    h2=`まず累乗をかけ算に直すと \\((-x)^2=(-x)\\times(-x)\\)。カッコの中全体を2回かけよう。`;
    solution=`\\((-x)^2=(-${paren(x)})^2=${paren(-x)}\\times${paren(-x)}=${answer}\\)`;
  }
  return makeQuestion({level:3,values:`x=${x}`,expr,answer,key:`${x}|${pattern}`,
    hints:[h1,h2,`答えは \\(${answer}\\)`],solution});
}
function generateSession(level,count=5){
  const gen=level===1?genLevel1:level===2?genLevel2:genLevel3,out=[],seen=new Set();
  while(out.length<count){const q=gen();if(seen.has(q.key))continue;seen.add(q.key);q.id=`${level}-${out.length}-${q.key}`;out.push(q);}
  return out;
}
