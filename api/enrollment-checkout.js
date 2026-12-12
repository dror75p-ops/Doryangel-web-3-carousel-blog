// Environment-specific enrollment payments; LIVE is disabled unless explicitly enabled.
export function enrollmentConfig(env=process.env){
 const live=env.VERCEL_ENV==='production';
 if(!live&&env.VERCEL_ENV!=='preview')return null;
 const key=live?env.ENROLLMENT_STRIPE_LIVE_KEY:env.ENROLLMENT_STRIPE_TEST_KEY;
 const valid=live?/^(sk|rk)_live_/:/^(sk|rk)_test_/;
 if(typeof key!=='string'||!valid.test(key))return null;
 const host=live?'www.doryangel.com':env.VERCEL_URL;
 if(!host)return null;
 return {live,key,host,enabled:!live||env.ENROLLMENT_LIVE_ENABLED==='true',price:live?'price_1UiiINJTbg1ZJHsvrzghC7sN':'price_1UidJWJTbg1ZJHsvu5nXgI1I',purpose:live?'enrollment_deposit_live':'enrollment_deposit_test',origins:live?['https://www.doryangel.com','https://doryangel.com']:['https://'+host,...(env.VERCEL_BRANCH_URL?['https://'+env.VERCEL_BRANCH_URL]:[])]};
}
export function validate(body) {
 const a=body?.totalUnits,b=body?.rentedUnits;
 const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
 if(!Number.isInteger(a)||a<1||a>999||!Number.isInteger(b)||b<0||b>a||!str(body.name,150)||!str(body.address,400)||!str(body.email,254)||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)||body.ownership!==true||body.insurance!==true||body.terms!==true||!str(body.requestId,80)||! /^[a-zA-Z0-9-]+$/.test(body.requestId)|| (body.phone && !str(body.phone,50))) return null;
 return {a,b,name:body.name.trim(),address:body.address.trim(),email:body.email.trim(),phone:(body.phone||'').trim(),requestId:body.requestId};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const c=enrollmentConfig();
 if(req.method==='GET')return res.status(200).json({mode:process.env.VERCEL_ENV==='production'?'live':'test',available:!!c?.enabled});
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 if(!c?.enabled)return res.status(503).json({error:'Enrollment checkout is not configured.'});
 if(!c.origins.includes(req.headers.origin))return res.status(403).json({error:'Invalid origin'});
 const d=validate(req.body);if(!d)return res.status(400).json({error:'Please verify all enrollment details.'});
 const p=new URLSearchParams({mode:'payment','line_items[0][price]':c.price,'line_items[0][quantity]':String(d.a),customer_email:d.email,'adaptive_pricing[enabled]':'false','automatic_tax[enabled]':String(c.live),'payment_method_types[0]':'card',success_url:'https://'+c.host+'/enrollment-confirmation.html?session_id={CHECKOUT_SESSION_ID}',cancel_url:'https://'+c.host+'/#enroll-preview','client_reference_id':d.requestId,'custom_text[submit][message]':(c.live?'':'TEST ONLY. ')+'USD 99 per enrolled unit including vacant units, plus applicable tax. Monthly management fees apply only to rented units. Full refund if no agreement is reached. Deposit credits reconciled in the written agreement. No recurring charges.'});
 if(c.live){p.set('billing_address_collection','required');p.set('payment_intent_data[receipt_email]',d.email);}
 for(const [k,v] of Object.entries({purpose:c.purpose,owner_name:d.name,property_address:d.address,phone:d.phone,total_units:String(d.a),rented_units:String(d.b),ownership:'yes',insurance:'yes',terms:'yes',terms_version:'2026-12-03',tax_status:c.live?'automatic':'unverified'}))p.set('metadata['+k+']',v);
 try{
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+c.key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'enroll-'+(c.live?'live':'test')+'-'+d.requestId},body:p,signal:AbortSignal.timeout(15000)});
 const s=await r.json();if(!r.ok||s.livemode!==c.live||!s.url?.startsWith('https://checkout.stripe.com/'))return res.status(502).json({error:'Unable to create checkout.'});
 return res.status(200).json({url:s.url});
 }catch{return res.status(502).json({error:'Checkout unavailable. Please try again.'});}
}
