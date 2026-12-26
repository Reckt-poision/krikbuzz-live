const common='a an and as at after balls by completed contributed ended final finished for from has in innings is it leader leading legal of on over overs produced runs score scored scoring stands team the this to top total was were wickets with'.split(' ');
const words={score:'closed finished ended',batting:'batting batter scorer led leads made scored',over:'highest yielded scoring over',bowling:'bowling bowler credited claimed took conceded led leads figures',extras:'extras added contributed'};
const required={score:['score','overs'],batting:['player','runs'],over:['over','runs'],bowling:['player','wickets','conceded'],extras:['extras']};
const escape=value=>String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const bind=(value,pattern,replacement)=>value.split(/(\{[A-Za-z]+\})/).map(part=>/^\{[A-Za-z]+\}$/.test(part)?part:part.replace(pattern,replacement)).join('');

// Immediate non-AI highlights pass the same source-binding checks as AI prose.
export function scorecardSummary(snapshot){
    const ids=['score',...['batting','bowling','over','extras'].filter(id=>snapshot.facts.some(f=>f.id===id))].slice(0,3);
    const highlights=ids.map(factId=>{
        const fact=snapshot.facts.find(f=>f.id===factId),joint=fact.joint?'Joint ':'';
        const templates={score:'The innings finished with score {score} after {overs} overs.',
            batting:`${joint}leading batter {player} scored {runs} runs from {balls} balls.`,
            bowling:`${joint}leading bowler {player} took {wickets} wickets for {conceded} runs.`,
            over:`${joint}${fact.partial?'Partial ':''}highest scoring over {over} produced {runs} runs from {balls} legal balls.`,
            extras:'Extras contributed {extras} extras.'};
        return {factId,template:templates[factId]};
    });
    return renderSummary({highlights},snapshot).highlights;
}

export function summaryContext(snapshot){
    return {innings:snapshot.innings,displayInnings:snapshot.displayInnings,cycle:snapshot.cycle,facts:snapshot.facts.map(fact=>({
        ...fact,allowedMarkers:Object.keys(fact.slots).map(key=>`{${key}}`),
        allowedWords:[...new Set([...common,...words[fact.id].split(' '),...(fact.joint?['joint']:[]),...(fact.partial?['partial']:[])])],
        rules:[`Required markers: ${required[fact.id].map(key=>`{${key}}`).join(', ')}.`,
            fact.joint?'This is a tied lead: include joint.':'Do not claim a tied lead.',
            fact.partial?'The over was partial: include partial.':'Do not label it partial.',
            'Use correct units: {runs} runs, {balls} balls, over {over}, {wickets} wickets for {conceded} runs, {extras} extras. Final score needs {score} and {overs} overs.']
    }))};
}

export function renderSummary(output,snapshot){
    const fail=rule=>{const error=new Error('AI_UNGROUNDED_SUMMARY');error.rule=rule;throw error;};
    if(!output||!Array.isArray(output.highlights)||output.highlights.length!==3)fail('EXACTLY_THREE');
    if(new Set(output.highlights.map(h=>h.factId)).size!==3)fail('DISTINCT_FACTS');
    const context=summaryContext(snapshot);
    const selected=output.highlights.map(highlight=>{
        const fact=context.facts.find(f=>f.id===highlight.factId);
        if(!fact||typeof highlight.template!=='string'||highlight.template.length>500||/[\r\n]/.test(highlight.template))fail('FACT_FIELDS');
        let template=highlight.template.trim().replace(/[–—]/g,',').replace(/\s+/g,' ');
        if(fact.slots.player)template=bind(template,new RegExp(escape(fact.slots.player),'gi'),'{player}');
        if(fact.slots.score)template=template.replaceAll(fact.slots.score,'{score}');
        if(fact.slots.overs)template=template.replace(new RegExp(`(?<![\\d.])${escape(fact.slots.overs)}(?=\\s+overs?\\b)`,'gi'),'{overs}');
        for(const [key,unit] of [['runs','runs?'],['balls','(?:legal )?balls?'],['wickets','wickets?'],['conceded','runs?'],['extras','extras?']]){
            if(fact.slots[key]!==undefined)template=template.replace(new RegExp(`(?<![\\d.])${escape(fact.slots[key])}(?=\\s+${unit}\\b)`,'gi'),`{${key}}`);
        }
        if(fact.slots.over!==undefined)template=template.replace(new RegExp(`(\\bover\\s+)${escape(fact.slots.over)}\\b`,'gi'),'$1{over}');
        if(/[\d]|[+-]\s*\{/.test(template))fail('LITERAL_FACT');
        const markers=template.match(/\{[A-Za-z]+\}/g)||[];
        if(new Set(markers).size!==markers.length||markers.some(marker=>!fact.allowedMarkers.includes(marker))||!required[fact.id].every(key=>markers.includes(`{${key}}`)))fail('MARKERS');
        const prose=template.replace(/\{[A-Za-z]+\}/g,'');
        if(!/^[A-Za-z\s.,;:!?()'-]+$/.test(prose)||(prose.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g)||[]).some(word=>!fact.allowedWords.includes(word.toLowerCase())))fail('VOCABULARY');
        if(Boolean(fact.joint)!==/\bjoint\b/i.test(prose)||Boolean(fact.partial)!==/\bpartial\b/i.test(prose))fail('QUALIFIER');
        const grammar=template.replace(/[.,;:!?()'-]/g,' ').replace(/\s+/g,' ');
        if(fact.id==='score'&&!/\{overs\}\s+overs?\b/i.test(grammar))fail('SCORE_UNITS');
        if(['batting','over'].includes(fact.id)&&!/\{runs\}\s+runs?\b/i.test(grammar))fail('RUN_UNITS');
        if(fact.id==='over'&&!/\bover\s+\{over\}/i.test(grammar))fail('OVER_CONTEXT');
        if(fact.id==='bowling'&&(!/\{wickets\}\s+wickets?\b/i.test(grammar)||!/(?:for|conceded)\s+\{conceded\}\s+runs?\b/i.test(grammar)))fail('BOWLING_CONTEXT');
        if(fact.id==='extras'&&!/\{extras\}\s+extras?\b/i.test(grammar))fail('EXTRAS_CONTEXT');
        if(markers.includes('{balls}')&&!/\{balls\}\s+(?:legal\s+)?balls?\b/i.test(grammar))fail('BALL_UNITS');
        const text=template.replace(/\{([A-Za-z]+)\}/g,(_,key)=>fact.slots[key]);if(text.length>500)fail('LENGTH');
        return {factId:fact.id,template,text};
    });
    const performance=['batting','bowling','over'];
    if(context.facts.filter(f=>performance.includes(f.id)).length>=2&&selected.filter(f=>performance.includes(f.factId)).length<2)fail('MEANINGFUL_TOPICS');
    return {highlights:selected.map(h=>h.text),templates:selected.map(({factId,template})=>({factId,template}))};
}
