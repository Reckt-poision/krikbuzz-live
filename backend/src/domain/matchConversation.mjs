export const friendlyReplies={
    greeting:"Hello! Welcome to Krikbuzz Live. Ask me about the score, top scorer or recent over, or ask how to use the app.",
    wellbeing:"I'm ready to help you follow the match! Ask for a stored match statistic, or tell me which app feature you need help with.",
    thanks:"You're welcome! Ask another match question whenever you're ready.",
    identity:"I'm the Krikbuzz Live match assistant. I can explain app features and answer match questions using stored data.",
    app_help:"Welcome! Start in Match Centre to choose a fixture and open its scorecard. Use Interactive match to choose which match I answer about. Fans can predict the next over, join chat and enable wicket alerts. You can type a question or record one, review the transcript and press Ask question.",
    predictions_help:"Sign in as a fan and choose a runs bucket before the over starts. A correct prediction earns 10 points and an adjacent bucket earns 3. The prediction locks when the over begins; partial overs are void. Check your rank in the leaderboard.",
    voice_help:"Press Record question, speak, then Stop recording. Press Transcribe recording, review or edit the text, choose Use transcript and press Ask question. Microphone permission and an available transcription provider are required.",
    notifications_help:"Choose your match, sign in as a fan and enable wicket notifications. Allow browser and device notifications. Use Send test notification to check device display. To change an existing browser subscription to another match, disable it first, then enable alerts for the new selection.",
    offline_help:"Open a scorecard online once to save its public figures. The app can reopen saved scorecards offline and labels them as saved, not live. Predictions, chat and AI questions need a connection.",
    scoring_help:"A batting team adds runs while trying to avoid losing wickets. Overs count legal deliveries, so wides and no-balls do not advance that count. The chasing team tries to reach its target. Ask for the current score or target to see your selected match's stored figures."
};

// Only standalone social phrases bypass the model. Mixed questions such as
// 'hello, what is the score?' still go through match-intent classification.
export function directFriendlyIntent(question){
    const text=question.trim().toLowerCase().replace(/[.!?]+$/g,'').trim();
    if(/^(hi|hello|hey|namaste|salaam|good morning|good afternoon|good evening)( there)?$/.test(text))return 'greeting';
    if(/^(thanks|thank you|thanks a lot|thank you so much)$/.test(text))return 'thanks';
    if(/^(how are you|how are you doing|how is it going|how's it going)$/.test(text))return 'wellbeing';
    return null;
}
