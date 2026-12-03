// TEST-only enrollment checkout. No client-supplied price or redirect.
export function validate(body) {
 const a=body?.totalUnits,b=body?.rentedUnits;
 const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
 if(!Number.isInteger(a)||a<1||a>999||!Number.isInteger(b)||b<0||b>a||!str(body.name,150)||!str(body.address,400)||!str(body.email,254)||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)||body.ownership!==true||body.insurance!==true||body.terms!==true||!str(body.requestId,80)||! /^[a-zA-Z0-9-]+$/.test(body.requestId)|| (body.phone && !str(body.phone,50))) return null;
 return {a,b,name:body.name.trim(),address:body.address.trim(),email:body.email.trim(),phone:(body.phone||'').trim(),requestId:body.requestId};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 const key=process.env.ENROLLMENT_STRIPE_TEST_KEY, host=process.env.VERCEL_URL;
 if(process.env.VERCEL_ENV!=='preview'||!key?.startsWith('sk_test_')&&!key?.startsWith('rk_test_')||!host)return res.status(503).json({error:'Test checkout is not configured.'});
 if(req.headers.origin!=='https://'+host && req.headers.origin!=='https://'+process.env.VERCEL_BRANCH_URL)return res.status(403).json({error:'Invalid origin'});
 const d=validate(req.body);if(!d)return res.status(400).json({error:'Please verify all enrollment details.'});
 const p=new URLSearchParams({mode:'payment','line_items[0][price]':'price_1UidJWJTbg1ZJHsvu5nXgI1I','line_items[0][quantity]':String(d.a),customer_email:d.email,'adaptive_pricing[enabled]':'false','automatic_tax[enabled]':'false','payment_method_types[0]':'card',success_url:'https://'+host+'/enrollment-confirmation.html?session_id={CHECKOUT_SESSION_ID}',cancel_url:'https://'+host+'/#enroll-preview',client_reference_id:d.requestId,'custom_text[submit][message]':'TEST ONLY. USD 99 per enrolled unit including vacant units. Monthly management fees apply only to rented units. Full refund if no agreement is reached. Deposit credits reconciled in the written agreement. No recurring charges. Tax not tested.'});
 for(const [k,v] of Object.entries({purpose:'enrollment_deposit_test',owner_name:d.name,property_address:d.address,phone:d.phone,total_units:String(d.a),rented_units:String(d.b),ownership:'yes',insurance:'yes',terms:'yes',terms_version:'2026-12-03',tax_status:'unverified'}))p.set('metadata['+k+']',v);
 try{
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'enroll-test-'+d.requestId},body:p,signal:AbortSignal.timeout(15000)});
 const s=await r.json();if(!r.ok||s.livemode!==false||!s.url?.startsWith('https://checkout.stripe.com/'))return res.status(502).json({error:'Unable to create test checkout.'});
 return res.status(200).json({url:s.url});
 }catch{return res.status(502).json({error:'Checkout unavailable. Please try again.'});}
}
