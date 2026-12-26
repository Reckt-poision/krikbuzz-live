// The model authors new prose, never selects a supplied whole sentence. Names
// and numbers are source-bound slots; a small event vocabulary excludes claims
// about shots, positions, records, predictions or outside match history.
const common='a an the and as at after for from in into is it its now of on score stands so that the this to total which while with run runs delivery ball overs over'.split(' ');
const vocabulary={
    runs:'adds scores collects takes gets picks up hits makes earns moves reaches taking brings'.split(' '),
    dot:'faces plays sees receives records dot stays remains unchanged'.split(' '),
    extras:'faces receives sees adds brings produces gives yields results moves reaches'.split(' '),
    wicket:'out dismissed departs dismissal wicket via goes gone loses falls moves reaches'.split(' ')
};
export const commentaryInstruction='Write a fresh, natural single-line cricket commentary for this ball only. Return JSON with template, a sentence YOU compose using the supplied allowedWords and allowedMarkers. Vary phrasing naturally. Prefer markers for names and numbers; exact source literals can be normalized, but fabricated or out-of-role numbers/names will be rejected. Do not spell out numbers or add shot descriptions, records, quality judgements, predictions or extra facts. Names and numbers are source-bound after validation. Follow the supplied grammar rules. There are no whole-sentence alternatives to select.';

export function commentaryContext(ball){
    const kind=ball.wicket?'wicket':ball.extraType?'extras':ball.batterRuns===0?'dot':'runs';
    const slots={batter:ball.striker,score:`${ball.score.runs}/${ball.score.wickets}`,overs:ball.score.overs};
    const rules=['Use {batter} and {score} exactly once. Prefix {score} with score/total and optional is/stands at/now/moves to/reaches.',
        'If using {overs}, write after {overs} overs. Each marker may appear at most once.'];
    if(kind==='runs'){
        slots.batterRuns=String(ball.batterRuns);
        rules.push('Use {batterRuns} exactly once: {batter} followed by adds/scores/collects/takes/gets/picks up/hits/makes/earns then {batterRuns} run(s), or {batterRuns} run(s) for/to {batter}.');
    }
    if(kind==='dot')rules.push('State dot ball; this delivery did not change the score.');
    if(kind==='wicket'){
        slots.dismissal=ball.wicketType;
        rules.push('Use {batter} is out/is dismissed/departs, and include {dismissal} exactly once as the dismissal method.');
    }
    if(kind==='extras'){
        slots.extraType=ball.extraType;slots.deliveryRuns=String(ball.runs);
        rules.push('Use {extraType} and {deliveryRuns} exactly once. The batter faces/receives/sees the delivery, or it is to/for {batter}. State delivery/ball/it adds/brings/produces/gives/yields {deliveryRuns} run(s). This is the delivery total, NOT the batter personal runs or the count of extras; do not describe either of those counts.');
    }
    return {kind,facts:slots,
        allowedMarkers:Object.keys(slots).map(key=>`{${key}}`),allowedWords:[...new Set([...common,...vocabulary[kind]])],rules};
}

export function renderCommentary(output,ball){
    const fail=(rule='FORMAT',invalidWords=[])=>{const error=new Error('AI_UNGROUNDED_COMMENTARY');error.rule=rule;error.invalidWords=invalidWords;throw error;};
    if(!output||Object.keys(output).some(key=>key!=='template')||typeof output.template!=='string'||output.template.length<15||output.template.length>500||/[\r\n]/.test(output.template))fail();
    const context=commentaryContext(ball);
    const escaped=value=>String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    // Correct literal facts can be bound too; incorrect values are never
    // rewritten. Any remaining literal number is rejected below.
    const bindOutsideMarkers=(value,pattern,replacement)=>value.split(/(\{[A-Za-z]+\})/).map(part=>/^\{[A-Za-z]+\}$/.test(part)?part:part.replace(pattern,replacement)).join('');
    let template=bindOutsideMarkers(output.template.trim().replace(/\s+/g,' '),new RegExp(escaped(ball.striker),'gi'),'{batter}');
    template=template.replaceAll(`${ball.score.runs}/${ball.score.wickets}`,'{score}');
    template=template.replace(new RegExp(`(?<![\\d.])${escaped(ball.score.overs)}(?=\\s+overs?\\b)`,'gi'),'{overs}');
    if(context.kind==='runs'||context.kind==='extras'){
        const value=context.kind==='runs'?ball.batterRuns:ball.runs,marker=context.kind==='runs'?'{batterRuns}':'{deliveryRuns}';
        template=template.replace(new RegExp(`(?<![\\d.])${value}(?=\\s+runs?\\b)`,'gi'),marker);
    }
    if(context.kind==='extras')template=template.replace(new RegExp(`\\b${escaped(ball.extraType)}\\b`,'gi'),'{extraType}');
    if(context.kind==='wicket')template=template.replace(new RegExp(`\\b${escaped(ball.wicketType)}\\b`,'gi'),'{dismissal}');
    if(/\d/.test(template))fail('LITERAL_FACT');
    const markers=template.match(/\{[A-Za-z]+\}/g)||[];
    if(new Set(markers).size!==markers.length||markers.some(marker=>!context.allowedMarkers.includes(marker)))fail();
    const prose=template.replace(/\{[A-Za-z]+\}/g,'');
    const invalidWords=(prose.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g)||[]).filter(word=>!context.allowedWords.includes(word.toLowerCase()));
    if(!/^[A-Za-z\s.,;:!?()']+$/.test(prose)||invalidWords.length)fail('VOCABULARY',invalidWords.slice(0,8));
    const grammar=template.replace(/[.,;:!?()']/g,' ').replace(/\s+/g,' ');
    const eventGrammar=grammar.replace(/\bafter\s+\{overs\}\s+overs?\b/gi,' ').replace(/\s+/g,' ');
    if(!markers.includes('{batter}')||!markers.includes('{score}')||!/\b(?:score|total)(?:\s+(?:is|now|moves|to|stands|at|reaches|on|stays|remains|unchanged))*\s+\{score\}/i.test(grammar))fail('SCORE_CONTEXT');
    if(markers.includes('{overs}')&&!/\bafter\s+\{overs\}\s+overs?\b/i.test(grammar))fail('OVERS_CONTEXT');
    if(context.kind==='runs'&&(!markers.includes('{batterRuns}')||!/(?:\{batter\}\s+(?:adds|scores|collects|takes|gets|picks up|hits|makes|earns)\s+\{batterRuns\}\s+runs?\b|\{batterRuns\}\s+runs?\s+(?:for|to)\s+\{batter\}|(?:for|to)\s+\{batter\}\s+\{batterRuns\}\s+runs?\b)/i.test(eventGrammar)))fail('BATTER_RUNS_CONTEXT');
    if(context.kind==='dot'&&!/\bdot\s+ball\b/i.test(grammar))fail('DOT_CONTEXT');
    if(context.kind==='wicket'&&(!markers.includes('{dismissal}')||!/\b(?:out|dismissed|departs|goes|gone|loses|falls)\b/i.test(grammar)))fail('WICKET_CONTEXT');
    if(context.kind==='extras'){
        if(!['{extraType}','{deliveryRuns}'].every(marker=>markers.includes(marker))||
            !/(?:\{batter\}\s+(?:faces|receives|sees)\b|\b(?:to|for)\s+\{batter\})/i.test(eventGrammar)||
            !/(?:\{extraType\}|\bdelivery|\bball|\bit)(?:\s+(?:delivery|ball))?(?:\s+(?:to|for)\s+\{batter\})?(?:\s+(?:which|that))?\s+(?:adds|brings|produces|gives|yields|results in)\s+\{deliveryRuns\}\s+runs?\b/i.test(eventGrammar))fail('EXTRAS_CONTEXT');
    }
    const slots={batter:ball.striker,score:`${ball.score.runs}/${ball.score.wickets}`,overs:ball.score.overs,batterRuns:String(ball.batterRuns),dismissal:ball.wicketType,extraType:ball.extraType,extras:String(ball.extras),deliveryRuns:String(ball.runs)};
    const text=template.replace(/\{([A-Za-z]+)\}/g,(_,name)=>slots[name]);
    if(text.length>500)fail();
    return {text,template};
}
