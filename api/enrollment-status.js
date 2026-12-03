// Read-only TEST status. Never returns customer PII.
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const key=process.env.ENROLLMENT_STRIPE_TEST_KEY;
 if(process.env.VERCEL_ENV!=='preview'||!(key?.startsWith('sk_test_')||key?.startsWith('rk_test_')))return res.status(503).json({error:'Verification unavailable'});
 const id=req.query?.session_id;
 if(typeof id!=='string'||!/^cs_test_[A-Za-z0-9]{10,200}$/.test(id))return res.status(400).json({error:'Invalid reference'});
 try{
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)});
 const s=await r.json();if(!r.ok||s.id!==id||s.livemode!==false||s.metadata?.purpose!=='enrollment_deposit_test'||s.mode!=='payment')return res.status(404).json({error:'Unknown enrollment'});
 const n=Number(s.metadata.total_units),b=Number(s.metadata.rented_units);
 if(!Number.isInteger(n)||n<1||n>999||!Number.isInteger(b)||b<0||b>n||s.currency!=='usd'||s.amount_total!==9900*n||s.metadata.ownership!=='yes'||s.metadata.insurance!=='yes'||s.metadata.terms!=='yes')return res.status(409).json({error:'Payment requires review'});
 if(s.status==='complete'&&s.payment_status==='paid'&&(typeof s.payment_intent!=='string'||!s.payment_intent.startsWith('pi_')))return res.status(409).json({error:'Payment requires review'});
 return res.status(200).json({paid:s.status==='complete'&&s.payment_status==='paid',totalUnits:n,rentedUnits:b,amount:s.amount_total,currency:'USD'});
 }catch{return res.status(502).json({error:'Verification unavailable'});}
}
