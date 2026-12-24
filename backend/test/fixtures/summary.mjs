// Deterministic fake model only for lease/fault/grounding tests.
export function fakeSummary(context){
    const ids=['score','batting','over'];
    return {highlights:ids.map(factId=>{
        const fact=context.facts.find(f=>f.id===factId);
        const templates={
            score:'The innings finished with score {score} after {overs} overs.',
            batting:`{player} was the ${fact?.joint?'joint ':''}top scorer with {runs} runs from {balls} balls.`,
            over:`${fact?.joint?'Joint ':''}${fact?.partial?'partial ':''}highest scoring over {over} produced {runs} runs.`
        };
        return {factId,template:templates[factId]};
    })};
}
