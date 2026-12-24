import { createClient } from "redis";
import { randomUUID } from "node:crypto";

const chatLimitScript = `
local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-10000)
if redis.call('ZCARD',KEYS[1])>=5 then
 local first=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')
 return {0,math.max(1,10000-(now-tonumber(first[2])))}
end
redis.call('ZADD',KEYS[1],now,ARGV[1])
redis.call('PEXPIRE',KEYS[1],10000)
return {1,0}`;

export function createRedisBus({ url = process.env.REDIS_URL || "redis://127.0.0.1:6379/0",
    prefix = process.env.REDIS_KEY_PREFIX || (process.env.KRIKBUZZ_VERCEL_CONTAINER==='1'?'krikbuzz:production:match:':'krikbuzz:match:'), logger = () => {} } = {}) {
    const options = { url, disableOfflineQueue: true, commandsQueueMaxLength: 100,
        socket: { connectTimeout: 2000, reconnectStrategy: retries => Math.min(100 * (retries + 1), 2000) } };
    const publisher = createClient(options);
    const subscriber = createClient(options);
    const subscriptions = new Map();
    let closed = false;
    for (const [name, client] of [["publisher", publisher], ["subscriber", subscriber]]) {
        client.on("error", () => logger({ event: "redis_retry", client: name }));
        void client.connect().catch(() => {});
    }
    function install(entry) {
        if (closed || !subscriber.isReady || entry.installed || entry.pending) return;
        entry.pending = true;
        void subscriber.subscribe(`${prefix}${entry.id}`, entry.listener)
            .then(() => { entry.installed = true; })
            .catch(() => logger({ event: "redis_subscribe_retry" }))
            .finally(() => { entry.pending = false; });
    }
    subscriber.on("ready", () => { for (const entry of subscriptions.values()) install(entry); });
    const timer = setInterval(() => { for (const entry of subscriptions.values()) install(entry); }, 500);
    timer.unref();
    return {
        async takeChatSlot(userId) {
            if (!publisher.isReady) throw new Error("CHAT_LIMITER_UNAVAILABLE");
            const result=await publisher.withCommandOptions({timeout:1000,rejectInFlight:true}).eval(chatLimitScript,
                {keys:[`${prefix}chat-limit:${userId}`],arguments:[randomUUID()]});
            return {allowed:Number(result[0])===1,retryMs:Number(result[1])};
        },
        subscribe(id, notify) {
            if (subscriptions.has(id)) return;
            const entry = { id, installed: false, pending: false, listener: message => {
                try {
                    const event = JSON.parse(message);
                    if (event.type === "ball" && Number.isSafeInteger(event.seq) && event.seq > 0) notify(event.seq);
                    if (event.type === "match_event" && Number.isSafeInteger(event.eventId) && event.eventId > 0) notify(null, event.eventId);
                } catch { /* Invalid notifications cannot replace durable history. */ }
            } };
            subscriptions.set(id, entry);
            install(entry);
        },
        async publish(id, event) {
            if (!publisher.isReady) throw new Error("Redis publisher unavailable");
            await publisher.withCommandOptions({ timeout: 1000, rejectInFlight: true })
                .publish(`${prefix}${id}`, JSON.stringify(event));
        },
        ready: () => publisher.isReady && subscriber.isReady &&
            [...subscriptions.values()].every(entry => entry.installed),
        async close() {
            closed = true;
            clearInterval(timer);
            for (const client of [publisher, subscriber]) if (client.isOpen) client.destroy();
        }
    };
}
