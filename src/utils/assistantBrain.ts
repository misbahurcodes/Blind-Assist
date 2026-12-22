import type { CompanionCommandType, ConversationMessage, EnrichedDetection } from '../types';

export interface WakeMatchResult {
  matched: boolean;
  remainder: string;
}

// Covers common browser speech-recognition transcriptions of "Hey Eye"
const WAKE_WORD_REGEX = /^(?:hey|hi|hello|okay|ok)?[\s,]*(?:hey\s+|hi\s+|hello\s+)?(?:eye|eyes|i|ai)\b[\s,.!?-]*/i;
const STRICT_HEY_EYE_REGEX = /\b(?:hey|hi|okay|ok)\s+(?:eye|eyes|i|ai)\b[\s,.!?-]*/i;

const KNOWN_OBJECT_ALIASES: Record<string, string[]> = {
  person: ['person', 'people', 'someone', 'anyone', 'anybody', 'human', 'man', 'woman', 'child', 'kid', 'elderly', 'senior'],
  chair: ['chair', 'chairs', 'seat'],
  sofa: ['sofa', 'couch'],
  bed: ['bed', 'mattress'],
  pillow: ['pillow', 'pillows', 'cushion', 'cushions'],
  blanket: ['blanket', 'blankets', 'comforter', 'duvet', 'sheet', 'bedsheet'],
  pen: ['pen', 'pens', 'pencil', 'pencils', 'marker'],
  table: ['table', 'desk'],
  door: ['door', 'doorway'],
  stairs: ['stairs', 'stair', 'staircase', 'steps'],
  bottle: ['bottle', 'water bottle'],
  cup: ['cup', 'mug', 'glass'],
  phone: ['phone', 'cell phone', 'smartphone', 'mobile'],
  laptop: ['laptop', 'computer'],
  book: ['book', 'notebook'],
  bag: ['bag', 'backpack', 'handbag', 'purse'],
  car: ['car', 'vehicle', 'truck', 'bus', 'motorcycle', 'bicycle', 'bike'],
  dog: ['dog', 'puppy'],
  cat: ['cat', 'kitten'],
  keys: ['key', 'keys'],
  glasses: ['glasses', 'sunglasses', 'spectacles'],
  remote: ['remote', 'tv remote'],
  charger: ['charger', 'cable', 'cord'],
};

/**
 * Checks whether a spoken utterance contains the "Hey Eye" wake phrase.
 * Returns any trailing command spoken immediately after the wake word.
 */
export function detectWakeWord(transcript: string): WakeMatchResult {
  const cleaned = transcript.trim();
  if (!cleaned) return { matched: false, remainder: '' };

  const strict = STRICT_HEY_EYE_REGEX.exec(cleaned);
  if (strict && strict.index !== undefined) {
    const remainder = cleaned.slice(strict.index + strict[0].length).trim();
    return { matched: true, remainder };
  }

  // Exact standalone phrases like "eye" are too noisy in normal speech, so only match "hey/hi/ok eye"
  const anchored = /^(?:hey|hi|ok|okay)[\s,]+(?:eye|eyes|ai|i)\b[\s,.!?-]*/i.exec(cleaned);
  if (anchored) {
    return { matched: true, remainder: cleaned.slice(anchored[0].length).trim() };
  }

  return { matched: false, remainder: '' };
}

/**
 * Strips leading wake word if still attached to a direct push-to-talk phrase.
 */
export function stripLeadingWakeWord(transcript: string): string {
  const cleaned = transcript.trim();
  if (!STRICT_HEY_EYE_REGEX.test(cleaned)) return cleaned;
  return cleaned.replace(WAKE_WORD_REGEX, '').trim();
}

/**
 * Recognizes built-in instant voice commands so safety and playback controls
 * respond in <10ms without waiting for any network call.
 */
export function matchVoiceCommand(rawText: string): CompanionCommandType | null {
  const text = rawText.toLowerCase().replace(/[.,!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  if (/^(?:stop talking|be quiet|quiet|shut up|stop speaking|silence|stop voice|shush)$/.test(text)) {
    return 'stop';
  }
  if (/^(?:go to sleep|sleep|stop listening|turn off mic|turn off microphone|bye|goodbye|good night|that s all|thats all)$/.test(text)) {
    return 'sleep';
  }
  if (/^(?:repeat that|say that again|repeat|what did you say|pardon|come again)$/.test(text)) {
    return 'repeat';
  }
  if (/(?:speak louder|louder|volume up|turn up volume|increase volume|raise volume)/.test(text)) {
    return 'louder';
  }
  if (/(?:speak slower|slower|slow down|talk slower|reduce speed)/.test(text)) {
    return 'slower';
  }
  if (/^(?:help|help me|what can you do|commands|list commands|voice commands|what can i say)$/.test(text)) {
    return 'help';
  }
  if (/^(?:sign in|log in|login|open sign in|i want to sign in)$/.test(text)) {
    return 'sign-in';
  }
  if (/^(?:continue as guest|guest|stay as guest|skip sign in)$/.test(text)) {
    return 'guest';
  }
  if (/^(?:sign out|log out|logout)$/.test(text)) {
    return 'sign-out';
  }
  if (/(?:open camera|start camera|start assistance|open assistance|live assistance)/.test(text)) {
    return 'open-assistance';
  }
  if (
    /^(?:describe surroundings|describe what s around me|describe whats around me|describe the room|describe this room|what is around me|whats around me|what s around me|scan room|look around)$/.test(
      text,
    )
  ) {
    return 'describe';
  }

  return null;
}

export function buildWakeGreeting(hasGreetedRecently: boolean): string {
  if (hasGreetedRecently) {
    return "I'm listening. How can I help?";
  }
  return "Hello! I'm here with you. How are you doing today?";
}

export function getHelpText(): string {
  return (
    'You can ask what is in front of you, if anyone is nearby, if there is a specific object like a chair or pen, or how far something looks. ' +
    'You can also say: describe surroundings, repeat that, speak louder, speak slower, stop talking, or go to sleep.'
  );
}

/**
 * Formats live detections into a concise, factual summary string for the
 * server-side AI companion (never includes personal IDs or raw image data).
 */
export function buildSceneContextSummary(
  detections: EnrichedDetection[],
  cameraActive: boolean,
): string {
  if (!cameraActive) {
    return 'Camera is currently off. No live visual detections are available right now.';
  }
  if (detections.length === 0) {
    return 'Camera is active, and no objects are currently detected above the confidence threshold.';
  }

  const lines = detections.slice(0, 10).map((det) => {
    const agePart =
      det.spokenName === 'person' && det.ageEstimate
        ? ` (estimated age group: ${det.ageEstimate.label}, not exact)`
        : '';
    const approachingPart = det.isApproaching ? ', approaching' : '';
    const hazardPart = det.isHazard ? ', potential hazard' : '';
    return `- ${det.label}${agePart}: ${det.direction}, approximate proximity "${det.proximityPhrase}" (${det.proximityLevel})${approachingPart}${hazardPart}, ${det.confidencePercent}% confidence`;
  });

  return `Live camera detections (all distances and ages are approximate AI estimates):\n${lines.join('\n')}`;
}

function formatDetectionBrief(det: EnrichedDetection): string {
  const name =
    det.spokenName === 'person' && det.ageEstimate
      ? det.ageEstimate.spokenPhrase
      : `a ${det.spokenName}`;
  const location = det.direction === 'ahead' ? 'ahead' : `on your ${det.direction}`;
  return `${name} ${location} (${det.proximityPhrase})`;
}

export function describeSurroundings(
  detections: EnrichedDetection[],
  cameraActive: boolean,
): string {
  if (!cameraActive) {
    return "Your camera isn't active yet. Say 'start assistance' or press Start Assistance so I can look around for you.";
  }
  if (detections.length === 0) {
    return "I don't see any clear objects right in front of the camera right now. Try slowly panning the camera around.";
  }

  const urgent = detections.find((d) => d.proximityLevel === 'danger');
  if (urgent) {
    return `Be careful! ${urgent.spokenName} is dangerously close ${urgent.direction === 'ahead' ? 'right ahead' : `on your ${urgent.direction}`}. Please stop or step back first.`;
  }

  const listed = detections.slice(0, 5).map(formatDetectionBrief);
  const joined =
    listed.length === 1
      ? listed[0]
      : `${listed.slice(0, -1).join(', ')}, and ${listed[listed.length - 1]}`;

  return `Here is what I notice right now: ${joined}. Remember, closeness and age groups are approximate AI estimates.`;
}

function findMentionedObject(text: string): { key: string; synonyms: string[] } | null {
  for (const [key, synonyms] of Object.entries(KNOWN_OBJECT_ALIASES)) {
    for (const term of synonyms) {
      const re = new RegExp(`\\b${term}\\b`, 'i');
      if (re.test(text)) {
        return { key, synonyms };
      }
    }
  }
  return null;
}

/**
 * Generates an immediate, grounded reply from live camera detections and recent
 * conversation memory. Returns `null` only for open-ended conversational questions
 * that can benefit from the server-side AI companion when signed in.
 */
export function answerLocallyFromContext(
  rawText: string,
  detections: EnrichedDetection[],
  cameraActive: boolean,
  history: ConversationMessage[],
): string | null {
  const text = rawText.toLowerCase().trim();
  if (!text) return null;

  // Never ask for or accept spoken passwords
  if (/\bpassword\b/.test(text)) {
    return 'For your privacy, never say your password aloud. Please type it securely on the sign-in screen or use your password manager.';
  }

  // Honest answer for live weather (no weather service integrated)
  if (/\b(weather|temperature|forecast|raining|rain outside|sunny)\b/.test(text)) {
    return "I don't have a live weather service connected right now, so I can't check the forecast accurately. I can help describe what's in front of your camera instead.";
  }

  // Warm small-talk / follow-up after greeting
  if (/(?:^|\b)(i am|i'm|im|doing|feeling)\s+(good|great|fine|well|okay|ok|awesome|happy|wonderful)\b/.test(text)) {
    return "That's wonderful! I'm ready to help. Would you like me to describe what's around you?";
  }
  if (/(?:^|\b)(i am|i'm|im|feeling)\s+(tired|bad|sad|nervous|stressed|worried|not great)\b/.test(text)) {
    return "I'm sorry to hear that, and I'm right here with you. Take your time — let me know whenever you'd like me to check your surroundings.";
  }
  if (/^(?:yes|yeah|yep|sure|please|go ahead|yes please|describe it)$/.test(text.replace(/[.!?]+$/g, '').trim())) {
    const lastAssistant = [...history].reverse().find((m) => m.role === 'assistant')?.text ?? '';
    if (/describe what's around you|check your surroundings|look around/i.test(lastAssistant)) {
      return describeSurroundings(detections, cameraActive);
    }
  }
  if (/^(?:thanks|thank you|thank you so much|appreciate it)[.!?]*$/.test(text)) {
    return "You're very welcome! I'm here whenever you need me.";
  }
  if (/\bhow are you\b/.test(text)) {
    return "I'm doing great and ready to help you navigate safely. Would you like me to describe what's ahead?";
  }

  // "What is in front of me?" / "What do you see?"
  if (/\b(what is|what's|whats|anything)\s+(in front of me|ahead|there|around me)\b|\bwhat do you see\b/.test(text)) {
    if (/\b(obstacle|obstacles|hazard|hazards|danger|safe)\b/.test(text)) {
      // handled below
    } else if (!cameraActive) {
      return "Your camera isn't turned on yet. Say 'start assistance' or press Start Assistance so I can see what's in front of you.";
    } else if (detections.length === 0) {
      return "I don't detect anything clearly in front of you right now.";
    } else {
      const ahead = detections.filter((d) => d.direction === 'ahead');
      const pool = ahead.length > 0 ? ahead : detections;
      const top = pool.slice(0, 3).map(formatDetectionBrief);
      const prefix = ahead.length > 0 ? 'Right ahead, I see ' : "I don't see anything directly centered, though nearby there is ";
      return `${prefix}${top.join(', ')}.`;
    }
  }

  // Obstacles / hazards check
  if (/\b(obstacle|obstacles|hazard|hazards|in my way|blocking|safe to walk|anything dangerous)\b/.test(text)) {
    if (!cameraActive) {
      return "I can't check for obstacles while the camera is off. Please start camera assistance first, and always rely on your white cane or guide aid as well.";
    }
    const urgent = detections.filter(
      (d) => d.proximityLevel === 'danger' || d.proximityLevel === 'close' || d.isHazard,
    );
    if (urgent.length === 0) {
      return "I don't spot any close obstacles or hazards right now, though camera detection can miss things — please continue using your cane or mobility aid.";
    }
    const summary = urgent.slice(0, 3).map(formatDetectionBrief).join(', ');
    return `Watch out — I detect ${summary}. Please proceed carefully.`;
  }

  // "How far is that person / it / the chair?"
  if (/\b(how far|distance|how close)\b/.test(text)) {
    if (!cameraActive) {
      return "Turn on the camera first so I can give you an approximate closeness estimate.";
    }
    const mentioned = findMentionedObject(text);
    const target = mentioned
      ? detections.find((d) =>
          mentioned.synonyms.some((s) => d.label.toLowerCase().includes(s) || d.spokenName.toLowerCase().includes(s)),
        )
      : detections[0];
    if (!target) {
      return mentioned
        ? `I don't currently see a ${mentioned.key} in the camera frame.`
        : "I don't see anything clearly right now to estimate closeness.";
    }
    return `That ${target.spokenName} appears ${target.proximityPhrase} on your ${target.direction === 'ahead' ? 'center path' : `${target.direction} side`}. Please note this is only an approximate visual estimate, not an exact measurement.`;
  }

  // Specific object queries ("Is anyone standing nearby?", "Is there a chair in front of me?")
  if (/\b(is there|are there|is anyone|anyone|anybody|do you see|can you see|where is|where's|wheres)\b/.test(text)) {
    if (!cameraActive) {
      return "Your camera is currently off, so I can't check for that right now. Say 'start assistance' or press Start Assistance to begin.";
    }
    const mentioned = findMentionedObject(text);
    if (mentioned) {
      const match = detections.find((d) =>
        mentioned.synonyms.some(
          (s) => d.label.toLowerCase().includes(s) || d.spokenName.toLowerCase().includes(s),
        ),
      );
      if (!match) {
        return mentioned.key === 'person'
          ? "I don't see anyone clearly in front of the camera right now."
          : `I don't see a ${mentioned.key} in the camera frame right now.`;
      }
      if (match.spokenName === 'person') {
        const who = match.ageEstimate
          ? `${match.ageEstimate.spokenPhrase} (an approximate AI estimate)`
          : 'a person';
        return `Yes, ${who} appears to be ${match.direction === 'ahead' ? 'ahead of you' : `on your ${match.direction}`}, ${match.proximityPhrase}.`;
      }
      return `Yes, I see a ${match.spokenName} ${match.direction === 'ahead' ? 'ahead of you' : `on your ${match.direction}`}, ${match.proximityPhrase}.`;
    }
  }

  return null;
}

/**
 * Fallback response when the user is signed out or the AI chat route is unreachable.
 */
export function buildOfflineFallbackReply(
  detections: EnrichedDetection[],
  cameraActive: boolean,
): string {
  if (cameraActive && detections.length > 0) {
    return describeSurroundings(detections, true);
  }
  return "I'm ready to help with your surroundings and voice commands. Say 'describe surroundings', 'help me', or sign in for full conversational AI chat.";
}
