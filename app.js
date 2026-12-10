const API = "https://api.binance.com";
const $ = (id) => document.getElementById(id);
const state = { candles: [], ticker: null };
const fmt = (n, digits=4) => Number.isFinite(n) ? n.toLocaleString("en-US",{maximumFractionDigits:digits}) : "—";
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
async function api(path){
  const response = await fetch(API+path,{cache:"no-store"});
  if(!response.ok) throw new Error(`Binance API ${response.status}`);
  return response.json();
}
function ema(values,period){
  if(values.length<period)return [];
  const k=2/(period+1), out=[]; let prev=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  out[period-1]=prev;
  for(let i=period;i<values.length;i++){prev=values[i]*k+prev*(1-k);out[i]=prev}
  return out;
}
function rsi(values,period=14){
  if(values.length<=period)return null;
  let gain=0,loss=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0)}
  let ag=gain/period,al=loss/period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(d,0))/period;al=(al*(period-1)+Math.max(-d,0))/period}
  return al===0?100:100-(100/(1+ag/al));
}
function analyze(closes){
  const e9=ema(closes,9),e21=ema(closes,21),r=rsi(closes);
  const fast=ema(closes,12),slow=ema(closes,26);
  const macdLine=closes.map((_,i)=>fast[i]!==undefined&&slow[i]!==undefined?fast[i]-slow[i]:undefined).filter(Number.isFinite);
  const signalLine=ema(macdLine,9), m=macdLine.at(-1), s=signalLine.at(-1);
  const up=e9.at(-1)>e21.at(-1), macdUp=m>s;
  let score=(up?1:0)+(r!==null&&r>50&&r<70?1:0)+(macdUp?1:0);
  let signal=score===3?"LONG":score===0?"SHORT":"WAIT";
  if(r!==null&&r>=70&&signal==="LONG")signal="WAIT";
  if(r!==null&&r<=30&&signal==="SHORT")signal="WAIT";
  return {rsi:r,e9:e9.at(-1),e21:e21.at(-1),macd:m,macdSignal:s,up,macdUp,score,signal};
}
function renderChart(values){
  const el=$("chart"), min=Math.min(...values),max=Math.max(...values),range=max-min||1;
  el.innerHTML="";
  values.slice(-60).forEach(v=>{const b=document.createElement("div");b.className="bar";b.style.height=`${Math.max(5,((v-min)/range)*88+8)}%`;b.title=fmt(v,6);el.appendChild(b)});
}
function renderAnalysis(ticker, candles){
  const closes=candles.map(c=>Number(c[4])), a=analyze(closes), price=Number(ticker.lastPrice), change=Number(ticker.priceChangePercent);
  $("price").textContent=fmt(price,8);
  $("priceChange").textContent=`24h ${change>=0?"+":""}${fmt(change,2)}%`;
  $("priceChange").className=change>=0?"positive":"negative";
  $("rsi").textContent=a.rsi===null?"—":fmt(a.rsi,1);
  $("rsiLabel").textContent=a.rsi>70?"منطقة تشبع شرائي":a.rsi<30?"منطقة تشبع بيعي":"ضمن النطاق المعتاد";
  $("trend").textContent=a.up?"صاعد":"هابط";
  $("trend").className=a.up?"positive":"negative";
  $("macd").textContent=a.macdUp?"إيجابي":"سلبي";
  $("macd").className=a.macdUp?"positive":"negative";
  $("macdLabel").textContent=`MACD ${fmt(a.macd,6)} · Signal ${fmt(a.macdSignal,6)}`;
  $("signal").textContent=a.signal;
  $("signal").className=a.signal==="LONG"?"signal-long":a.signal==="SHORT"?"signal-short":"signal-wait";
  $("score").textContent=`${a.score}/3`;
  $("signalReason").textContent=a.signal==="LONG"?"توافق صاعد بين EMA والزخم؛ انتبه لمستوى RSI.":a.signal==="SHORT"?"توافق هابط بين EMA والزخم؛ راقب احتمالات الارتداد.":"لا يوجد توافق كافٍ بين المؤشرات؛ الانتظار أكثر تحفظاً.";
  const entry=price, atr=candles.slice(-15).reduce((sum,c)=>sum+(Number(c[2])-Number(c[3])),0)/Math.min(15,candles.length);
  const bullish=a.signal==="LONG", bearish=a.signal==="SHORT", dir=bullish?1:bearish?-1:0;
  const stop=entry-dir*atr, t1=entry+dir*atr, t2=entry+dir*atr*2;
  $("entry").textContent=fmt(entry,8);$("stop").textContent=dir?fmt(stop,8):"—";$("target1").textContent=dir?fmt(t1,8):"—";$("target2").textContent=dir?fmt(t2,8):"—";
  const capital=Math.max(0,Number($("capital").value)), riskPct=Math.max(0,Number($("riskPct").value)), risk=capital*riskPct/100, distance=dir?Math.abs(entry-stop):0, qty=distance?risk/distance:0;
  $("riskNote").textContent=dir?`مخاطرة نظرية: ${fmt(risk,2)} USDT · كمية تقديرية: ${fmt(qty,6)} ${$("symbol").value.replace("USDT","")} (قبل الرسوم والانزلاق).`:"لا تُحسب كمية صفقة حتى تظهر إشارة اتجاهية واضحة.";
  $("chartMeta").textContent=`${candles.length} شمعة · ${$("interval").value}`;
  renderChart(closes);
}
async function load(){
  const symbol=$("symbol").value, interval=$("interval").value;
  $("connection").textContent="● جارٍ الاتصال بـ Binance";$("connection").className="status pending";
  try{
    const [ticker,candles]=await Promise.all([
      api(`/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`),
      api(`/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=100`)
    ]);
    state.ticker=ticker;state.candles=candles;
    renderAnalysis(ticker,candles);
    $("connection").textContent="● متصل ببيانات Binance العامة";$("connection").className="status ok";
  }catch(err){
    $("connection").textContent="● تعذر الاتصال";$("connection").className="status bad";
    toast("تعذر تحميل بيانات Binance. تحقق من الإنترنت أو حاول لاحقاً.");
    console.error(err);
  }
}
async function scan(){
  $("scanner").innerHTML='<div class="empty">جارٍ تحميل بيانات السوق…</div>';
  try{
    const data=await api("/api/v3/ticker/24hr");
    const top=data.filter(x=>x.symbol.endsWith("USDT")&&!x.symbol.includes("UP")&&!x.symbol.includes("DOWN")&&!x.symbol.includes("BULL")&&!x.symbol.includes("BEAR"))
      .sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,10);
    $("scanner").innerHTML="";
    top.forEach(item=>{
      const row=document.createElement("button");row.className="coin-row";row.type="button";
      const left=document.createElement("span"),right=document.createElement("span"),name=document.createElement("b"),vol=document.createElement("small"),change=document.createElement("b");
      name.textContent=item.symbol;vol.textContent=`حجم 24h: ${fmt(Number(item.quoteVolume)/1e6,1)}M USDT`;
      const pct=Number(item.priceChangePercent);change.textContent=`${pct>=0?"+":""}${fmt(pct,2)}%`;change.className=`coin-change ${pct>=0?"positive":"negative"}`;
      left.append(name,vol);right.append(change);row.append(left,right);
      row.addEventListener("click",()=>{$("symbol").value=item.symbol;load();window.scrollTo({top:0,behavior:"smooth"})});
      $("scanner").appendChild(row);
    });
  }catch(err){$("scanner").innerHTML='<div class="empty">فشل فحص السوق. حاول مجدداً.</div>';toast("لم نتمكن من تحميل قائمة السوق.");console.error(err)}
}
$("refreshBtn").addEventListener("click",load);
$("scanBtn").addEventListener("click",scan);
$("symbol").addEventListener("change",load);
$("interval").addEventListener("change",load);
load();
