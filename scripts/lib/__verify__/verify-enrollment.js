// Offline regression tests; no real Stripe requests or email sends.
import assert from 'node:assert/strict';
import statusHandler from '../../../api/enrollment-status.js';
import {validate} from '../../../api/enrollment-checkout.js';
import {enrollmentEmails} from '../enrollment-emails.js';
const id='cs_test_Example123456789';
const base={id,livemode:false,mode:'payment',status:'complete',payment_status:'paid',payment_intent:'pi_Test123',currency:'usd',amount_total:49500,customer_details:{email:'owner@example.com'},metadata:{purpose:'enrollment_deposit_test',total_units:'5',rented_units:'3',ownership:'yes',insurance:'yes',terms:'yes',property_address:'123 Sample Street',owner_name:'Test <Owner>'}};
const cases=[['valid',base,200,true],['unpaid',{...base,payment_status:'unpaid'},200,false],['other product',{...base,metadata:{...base.metadata,purpose:'compliance'}},404],['live',{...base,livemode:true},404],['wrong session',{...base,id:'cs_test_Other'},404],['wrong amount',{...base,amount_total:29700},409],['no payment intent',{...base,payment_intent:null},409],['missing insurance',{...base,metadata:{...base.metadata,insurance:'no'}},409],['all vacant',{...base,metadata:{...base.metadata,rented_units:'0'}},200,true],['invalid unit count',{...base,metadata:{...base.metadata,rented_units:'6'}},409]];
const oldFetch=globalThis.fetch,oldEnv=process.env.VERCEL_ENV,oldKey=process.env.ENROLLMENT_STRIPE_TEST_KEY;
try{
 process.env.VERCEL_ENV='preview';process.env.ENROLLMENT_STRIPE_TEST_KEY='sk_test_dummy';
 for(const [name,session,want,paid] of cases){let status,data;globalThis.fetch=async()=>({ok:true,json:async()=>session});const res={setHeader(){},status(n){status=n;return this},json(x){data=x;return this}};await statusHandler({method:'GET',query:{session_id:id}},res);assert.equal(status,want,name);if(paid!==undefined)assert.equal(data.paid,paid,name);assert.equal(data.customer_details,undefined);assert.equal(data.metadata,undefined);}
 const input={name:'Test Owner',address:'123 Sample Street',email:'owner@example.com',totalUnits:5,rentedUnits:3,ownership:true,insurance:true,terms:true,requestId:'test-1'};
 assert.equal(validate(input).a,5);assert.equal(validate({...input,rentedUnits:0}).b,0);assert.equal(validate({...input,rentedUnits:6}),null);assert.equal(validate({...input,totalUnits:0}),null);assert.equal(validate({...input,insurance:false}),null);assert.equal(validate({...input,terms:false}),null);
 const emails=enrollmentEmails(base);assert.match(emails.customer.html,/495\.00/);assert.match(emails.office.html,/Test &lt;Owner&gt;/);assert.throws(()=>enrollmentEmails({...base,payment_status:'unpaid'}));assert.throws(()=>enrollmentEmails({...base,livemode:true}));assert.throws(()=>enrollmentEmails({...base,amount_total:29700}));
 console.log('PASS: 10 payment status cases, 6 enrollment validation assertions, 5 email template assertions.');
}finally{globalThis.fetch=oldFetch;if(oldEnv===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=oldEnv;if(oldKey===undefined)delete process.env.ENROLLMENT_STRIPE_TEST_KEY;else process.env.ENROLLMENT_STRIPE_TEST_KEY=oldKey;}
