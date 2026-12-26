// Imported only by the isolated QA child, never by the production entrypoint.
process.on('message',message=>{
    if(message?.command==='qa-resource'&&process.send)process.send({requestId:message.requestId,cpu:process.cpuUsage(),rss:process.memoryUsage().rss});
});
