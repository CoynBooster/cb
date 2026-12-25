import assert from 'node:assert/strict';
import {test} from 'node:test';
import {TickwireStream} from '../artifacts/coyn-booster/src/lib/tickwire-stream.server';

const at = Date.UTC(2026,11,25,12,0,0);
function fixture() {
 let now=at;
 const sockets:any[]=[];
 const factory=()=>{
  const listeners:Record<string,(...a:any[])=>void>={};
  const socket:any={sent:[],on:(e:string,f:any)=>{listeners[e]=f;},send:(s:string)=>socket.sent.push(JSON.parse(s)),
   close:()=>listeners.close?.(1000),terminate:()=>{},emit:(e:string,arg?:any)=>listeners[e]?.(arg),
   frame:(value:any)=>listeners.message?.(JSON.stringify(value))};
  sockets.push(socket);return socket;
 };
 const stream=new TickwireStream('fixture-account','tw_ro_FIXTURE',factory,()=>now);
 stream.ensure(['XAUUSD']);sockets[0].emit('open');
 let seq=0;
 const send=(type:string,payload:Record<string,unknown>={})=>sockets.at(-1).frame({type,seq:++seq,...payload});
 const sync=()=>{send('subscribed',{sessionId:'s'});send('synchronizationStarted',{sessionId:'s'});send('brokerConnectionStatus',{connected:true});send('synchronized');};
 const quote=(time=new Date(now).toISOString())=>send('ticks',{ticks:[{symbol:'XAUUSD',bid:100,ask:100.1,time}]});
 const bars=(times:number[])=>times.map(time=>({time,open:100,high:101,low:99,close:100}));
 return {stream,sockets,send,sync,quote,bars,setNow:(n:number)=>{now=n;}};
}

test('subscription acceptance is not completed account synchronization',()=>{
 const f=fixture();f.send('subscribed',{sessionId:'s'});f.quote();
 assert.equal(f.stream.connected,false);assert.equal(f.stream.price('XAUUSD'),null);
});
test('received stale, future or untimed ticks cannot become fresh executable quotes',()=>{
 for(const value of [new Date(at-60_000).toISOString(),new Date(at+60_000).toISOString(),'invalid','2026-12-25 12:00:00']){
  const f=fixture();f.sync();f.quote(value);assert.equal(f.stream.price('XAUUSD'),null,value);
 }
 const f=fixture();f.sync();f.quote(new Date(at-1000).toISOString());assert.equal(f.stream.price('XAUUSD')?.timeMs,at-1000);
});
test('missing sequence invalidates cached data and requests full synchronization',()=>{
 const f=fixture();f.sync();f.quote();assert.ok(f.stream.price('XAUUSD'));
 f.sockets[0].frame({type:'ticks',seq:100,ticks:[{symbol:'XAUUSD',bid:101,ask:102,time:new Date(at).toISOString()}]});
 assert.equal(f.stream.price('XAUUSD'),null);
 f.setNow(at+1100);f.stream.ensure(['XAUUSD']);f.sockets[1].emit('open');
 assert.equal(f.sockets[1].sent[0].sync.sessionId,null);assert.equal(f.sockets[1].sent[0].sync.lastSeq,null);
});
test('a fresh last candle must not hide a gap within the requested window',()=>{
 const f=fixture();f.sync();f.quote();f.stream.seed('XAUUSD','1m',f.bars([at/1000-240,at/1000-60]));
 assert.equal(f.stream.candles('XAUUSD','1m',2),null);
});
test('reconnect cannot reuse history that missed ticks during disconnection',()=>{
 const f=fixture();f.sync();f.quote();f.stream.seed('XAUUSD','1m',f.bars([at/1000-120,at/1000-60]));
 assert.equal(f.stream.candles('XAUUSD','1m',2)?.length,2);
 f.sockets[0].emit('close',1006);f.setNow(at+1100);f.stream.ensure(['XAUUSD']);f.sockets[1].emit('open');f.send('resumed');f.quote();
 assert.equal(f.stream.candles('XAUUSD','1m',2),null);
});
test('invalid broker candle does not replace validated price history',()=>{
 const f=fixture();f.sync();f.quote();f.stream.seed('XAUUSD','1m',f.bars([at/1000-60]));
 f.send('candles',{candles:[{symbol:'XAUUSD',timeframe:'1m',time:new Date(at-60_000).toISOString(),open:100,high:50,low:99,close:100}]});
 assert.equal(f.stream.candles('XAUUSD','1m',1)?.[0].high,101);
});
test('provider stream errors do not expose raw messages to diagnostics',()=>{
 const f=fixture();f.sync();f.send('error',{message:'SECRET_FIXTURE_PROVIDER_DETAIL'});
 assert.ok(!JSON.stringify(f.stream.snapshot()).includes('SECRET_FIXTURE_PROVIDER_DETAIL'));
});

import {fetchDemoCurrentPrice, fetchDemoCandles} from '../artifacts/coyn-booster/src/lib/tickwire-execution.server';
const env={TICKWIRE_API_KEY:'tw_ro_fixture_key',TICKWIRE_ACCOUNT_ID:'fixture',CB_TICKWIRE_EXPECTED_LOGIN:'123',CB_TICKWIRE_EXPECTED_SERVER:'Exness-Demo',CB_TICKWIRE_SYMBOLS:'XAUUSD'};
function broker(body:unknown):typeof fetch {
 return async (url)=>Response.json(String(url).endsWith('/account-information') ? {
  platform:'mt5',type:'ACCOUNT_TRADE_MODE_DEMO',login:'123',server:'Exness-Demo',broker:'Exness',currency:'USD',balance:500,equity:500,margin:0,freeMargin:500,
 } : body);
}
test('REST quote fallback refuses missing and stale provider timestamps',async()=>{
 for(const time of [undefined,'invalid','2026-12-25 12:00:00',at-60_000,at+60_000]){
  const res=await fetchDemoCurrentPrice(env,'XAUUSD',broker({symbol:'XAUUSD',bid:100,ask:101,time}),at);
  assert.equal(res.ok,false,String(time));
 }
 const res=await fetchDemoCurrentPrice(env,'XAUUSD',broker({symbol:'XAUUSD',bid:100,ask:101,time:new Date(at-1000).toISOString()}),at);
 assert.equal(res.ok,true);if(res.ok)assert.equal(res.price.timeMs,at-1000);
});
test('REST candles reject gaps, duplicates, misaligned bars and impossible OHLC',async()=>{
 const start=Math.floor(Date.now()/300_000)*300-600;
 const bar=(time:number)=>({time,open:100,high:101,low:99,close:100});
 for(const body of [[bar(start),bar(start+120)],[bar(start),bar(start)], [bar(start+1)], [{...bar(start),low:101}], [{...bar(start),symbol:'BTCUSD'}]]){
  const res=await fetchDemoCandles(env,'XAUUSD','1m',60,broker(body));assert.equal(res.ok,false,JSON.stringify(body));
 }
 const valid=await fetchDemoCandles(env,'XAUUSD','1m',60,broker([bar(start),bar(start+60)]));assert.equal(valid.ok,true);
});
test('first quote-only partial candle is not silently used as complete history',()=>{
 const f=fixture();f.sync();f.quote();
 f.stream.seed('XAUUSD','1m',f.bars([at/1000-60]));
 f.setNow(at+60_000);f.quote();
 // 12:00 candle was first observed mid-stream, not a known full bucket.
 assert.equal(f.stream.candles('XAUUSD','1m',2),null);
});
test('out-of-order quotes cannot rewind last price and future heartbeats do not refresh quotes',()=>{
 const f=fixture();f.sync();f.quote();
 f.send('ticks',{ticks:[{symbol:'XAUUSD',bid:50,ask:51,time:new Date(at-1000).toISOString()}]});
 assert.equal(f.stream.price('XAUUSD')?.bid,100);
 f.setNow(at+6000);f.send('health',{connected:true});assert.equal(f.stream.price('XAUUSD'),null);
});

test('session takeover clears sequence lineage before fresh subscription starts at one',()=>{
 const f=fixture();f.sync();f.quote();
 f.sockets[0].emit('close',4001);
 f.setNow(at+1100);f.stream.ensure(['XAUUSD']);f.sockets[1].emit('open');
 assert.equal(f.sockets[1].sent[0].sync.sessionId,null);
 assert.equal(f.sockets[1].sent[0].sync.lastSeq,null);
 f.sockets[1].frame({type:'subscribed',seq:1,sessionId:'new-session'});
 f.sockets[1].frame({type:'synchronizationStarted',seq:2,sessionId:'new-session'});
 f.sockets[1].frame({type:'brokerConnectionStatus',seq:3,connected:true});
 f.sockets[1].frame({type:'synchronized',seq:4});
 assert.equal(f.stream.connected,true);
});
