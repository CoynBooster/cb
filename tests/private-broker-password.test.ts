import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordConnectionIntent } from '../artifacts/coyn-booster/src/lib/broker-connection-intent';
import { brokerLoginSchema, verifyBoundBrokerAccount } from '../artifacts/coyn-booster/src/lib/broker-verification.server';
const fixture={configured:true,broker:'Exness',login:'123',password:'SYNTHETIC TEST PASSWORD ONLY',server:'FixtureDemo',symbol:'GOLD.test',binding:{account_number:'123',server:'FixtureDemo',symbol:'GOLD.test'}};
test('explicit password action never falls back to refreshing an existing account',()=>{
 for (const input of [{...fixture,configured:false},{...fixture,password:''},{...fixture,password:'   '},{...fixture,binding:null}]) {
  assert.throws(()=>passwordConnectionIntent(input));
 }
});
test('typed other account or unsupported broker is not allowed to masquerade as the saved connection',()=>{
 for(const change of [{login:'999'},{server:'OtherDemo'},{symbol:'OTHER'},{broker:'IC Markets'}])assert.throws(()=>passwordConnectionIntent({...fixture,...change}));
});
test('private password payload is minimal, not UI metadata; request does not alter original input',()=>{
 const before={...fixture};const value=passwordConnectionIntent(fixture);
 assert.deepEqual(Object.keys(value).sort(),['accountId','accountMode','broker','password','server','symbol'].sort());
 assert.equal(value.password,fixture.password);assert.deepEqual(fixture,before);
 assert.equal(brokerLoginSchema.safeParse(value).success,true);
 assert.equal(brokerLoginSchema.safeParse({...value,password:''}).success,false);
});
test('browser supplied owner identity cannot cross to another terminal',async()=>{
 const value=passwordConnectionIntent(fixture);
 assert.equal(brokerLoginSchema.safeParse({...value,userId:'another-user'}).success,false);
 let calls=0;
 await assert.rejects(verifyBoundBrokerAccount(value,'owner-a',{...fixture.binding,account_number:'999'},
  {origin:'https://worker.invalid',secret:'SYNTHETIC OPERATOR SECRET ONLY'},async()=>{calls++;return Response.json({});}));
 assert.equal(calls,0);
});
