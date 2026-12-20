// Read-only enrollment status; never returns customer PII.
import {enrollmentConfig} from './enrollment-checkout.js';
export function verifyEnrollmentSession(s,id,c){
 if(s?.id!==id||s.livemode!==c.live||s.metadata?.purpose!==c.purpose||s.mode!=='payment')return {status:404,error:'Unknown enrollment'};
 const n=Number(s.metadata.total_units),b=Number(s.metadata.rented_units),subtotal=9900*n;
 if(!Number.isInteger(n)||n<1||n>999||!Number.isInteger(b)||b<0||b>n||s.currency!=='usd'||s.metadata.ownership!=='yes'||s.metadata.insurance!=='yes'||s.metadata.terms!=='yes')return {status:409,error:'Payment requires review'};
 if(c.live){const tax=s.total_details?.amount_tax;
 if(s.amount_subtotal!==subtotal||s.automatic_tax?.enabled!==true||!Number.isInteger(tax)||tax<0||s.amount_total!==subtotal+tax||(s.total_details?.amount_discount??0)!==0||(s.total_details?.amount_shipping??0)!==0)return {status:409,error:'Payment requires review'};
 }else if(s.amount_total!==subtotal)return {status:409,error:'Payment requires review'};
 const paid=s.status==='complete'&&s.payment_status==='paid';
 if(paid&&((typeof s.payment_intent!=='string'||!s.payment_intent.startsWith('pi_'))||(c.live&&s.automatic_tax?.status!=='complete')))return {status:409,error:'Payment requires review'};
 return {status:200,data:{paid,totalUnits:n,rentedUnits:b,amount:s.amount_total,currency:'USD',mode:c.live?'live':'test'}};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const c=enrollmentConfig();if(!c)return res.status(503).json({error:'Verification unavailable'});
 const id=req.query?.session_id;
 if(typeof id!=='string'||!(c.live?/^cs_live_[A-Za-z0-9]{10,200}$/:/^cs_test_[A-Za-z0-9]{10,200}$/).test(id))return res.status(400).json({error:'Invalid reference'});
 try{
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+c.key},signal:AbortSignal.timeout(10000)});
 const s=await r.json();if(!r.ok)return res.status(404).json({error:'Unknown enrollment'});
 const v=verifyEnrollmentSession(s,id,c);
 return res.status(v.status).json(v.data??{error:v.error});
 }catch{return res.status(502).json({error:'Verification unavailable'});}
}
