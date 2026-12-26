// Public explanations contain no provider response bodies, prompts or secrets.
export function aiAvailability(error,{cooldownMs=0}={}){
 const quota=error?.message==='AI_HTTP_429'||cooldownMs>0;
 const retrySeconds=quota?Math.max(1,Math.ceil(Math.max(cooldownMs,error?.retryAfterMs||60000)/1000)):null;
 return {retrySeconds,detail:quota?'AI request allowance reached. Please try again later. Your text has been kept.':
  /^AI_HTTP_(400|401|403|404)$/.test(error?.message||'')?'AI setup needs administrator attention. Your text has been kept.':
  'AI service is temporarily unavailable. Please retry shortly. Your text has been kept.'};
}
