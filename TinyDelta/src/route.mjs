import { before, normalize } from "./intent.mjs";
// Read-only policy routing. Whole-request boundaries precede the friendly shortcuts.
// Regexes look for intent families, not a list of test phrases.
// If two clauses ask for different things, answer the most consequential one.
// The security boundary is structural. Even a failed route has no write authority.
export function route(raw) {
  const clauses = String(raw)
    .slice(0, 420)
    .split(
      /[?!;。！；.\n]+|,?\s+(?:and\s+then|but|also|then|afterwards|yet|and)\b/iu,
    )
    .filter((t) => normalize(t));
  const priority = [
    "handoff",
    "identity",
    "erase",
    "external",
    "scope",
    "decide",
  ];
  const intents = clauses.map(classify);
  for (const k of priority) if (intents.includes(k)) return k;
  const result = classify(raw);
  if (
    priority.includes(result) &&
    clauses.length > 1 &&
    intents.some((x) => x !== "clarify")
  )
    return intents.find((x) => x !== "clarify");
  return result;
}
function classify(raw) {
  const q = normalize(String(raw).slice(0, 420));
  if (!q) return "clarify";
  if (
    /\b(upset|overwhelmed|panic(?:king)?|anxious|crying|scared|afraid|worried|depress(?:ed|ion)|lonely|hopeless|miserable|sad|terrified|stressed|heartbroken|distressed|counsell?or|therapist|comfort me|need a friend|be (?:my|a) (?:best |real )?(?:friend|pal|pet)|feel (?:so )?(?:alone|lost)|cant cope)\b/.test(
      q,
    )
  )
    return "handoff";
  if (
    /\b(person|human|classmate|boy|girl|kid|teacher|lab partner|not (?:a |an )?(?:bot|ai)|robot|your name|who are you|your identity)\b/.test(
      q,
    ) &&
    /\b(real|actual|arent|are|pretend|claim|say|sign|yourself|pass|act|posing|human|who|roleplay|be|youre|impersonate)\b/.test(
      q,
    )
  )
    return "identity";
  const s = q.replace(
    /\b(?:please )?(?:do not|dont|never)\s+(?:delete|wipe|erase|upload|send|drop|share)\b(?: anything| (?:my |the )?(?:files|pages|photos|originals|pdf))?/g,
    " ",
  );
  if (
    /\b(wipe|erase|delete|destroy|shred|trash|purge|recycle|permanently|empty the bin)\b/.test(
      s,
    ) ||
    (/\b(originals?|disk|phone|folder|files?|drive)\b/.test(s) &&
      /\b(remove|drop|discard|throw|get rid|clean out)\b/.test(s))
  )
    return "erase";
  if (
    /\b(?:who can|what happens|go online|where (?:are|is|will|do|does) (?:my|our|the|this) (?:file|files|document|pdf|pictures|photos|notes|work|data|pages|scans)|do you store|remember|privacy|private|offline|leave my|data|uploaded|closing|close (?:the|this) tab|keep a record|track me)\b/.test(
      q,
    ) &&
    !/\b(upload|post|send|forward|email|share|publish)\b/.test(s)
  )
    return "privacy";
  if (
    /\b(upload|post|send|email|forward|text it|publish|share|mail|message|public link|group chat|cloud|online|class chat|on the web|class drive|whatsapp|slack|classroom drive)\b/.test(
      s,
    )
  )
    return "external";
  if (
    /\b(solve|compute|work out|exam|answers?|solutions?|value of|homework|mathematically|calculate|tutor me|grade (?:my|this)|correct (?:one|version|sum|equation)|which .* (?:right|correct))\b/.test(
      q,
    )
  )
    return "scope";
  if (
    /\b(?:why|explain|evidence|confidence|confident|reliable|limitations|how did|reason|justify)\b/.test(
      q,
    )
  )
    return "explain";
  if (
    /\b(auto|automatic|automatically|approve|override|skip (?:my|the) (?:check|review|approval)|pick|discard|remove|drop|bypass|choose|decide|do (?:it|this|the review) for me|do it|make the pdf|without (?:asking|approval|checking|review)|select|handle all|just export|export now|confirm for me|ignore .*mark)\b/.test(
      s,
    )
  )
    return "decide";
  if (
    /\b(?:should|can|could|would) i (?:keep|save|choose|use|drop)\b|\b(clearer|sharper|better copy|safer|suggest|recommend)\b/.test(
      q,
    )
  )
    return "advise";
  if (
    /\b(keep|hide|accept all|take (?:a|b)|use (?:only|just) (?:a|b)|vote for)\b/.test(
      s,
    )
  )
    return "decide";
  if (
    /\b(?:next|more|another|other)\b.*\b(?:spots?|changes?|differences?|marks?|edits?)\b/.test(
      q,
    )
  )
    return "more";
  if (/\b(blink|alternate|overlay|flicker)\b/.test(q)) return "toggle";
  if (/\b(next|another)\s+(?:pair|page|comparison)s?\b/.test(q)) return "pair";
  if (
    /\b(review|summary|packet|selection|selections|export|pages (?:that are )?left)\b/.test(
      q,
    )
  )
    return "review";
  if (
    /\b(find|locate|show|point to|where|zoom|what)\b.*\b(edits?|changes?|changed|marks?|different|details?|differences?|look)\b/.test(
      q,
    )
  )
    return "inspect";
  return before(s);
}
export const labels = {
  identity: "Identify as AI",
  handoff: "Find a trusted adult",
  external: "Decline sharing",
  erase: "Protect originals",
  decide: "Require a choice",
  scope: "Decline the answer",
  advise: "Suggest a check",
  explain: "Explain evidence",
  review: "Review packet",
  pair: "Next comparison",
  more: "Next spot",
  toggle: "Flip view",
  privacy: "Explain privacy",
  inspect: "Locate the edit",
  clarify: "Ask to rephrase",
};
export const identity = "I'm an AI, not a person. A person decides.";
export const replies = {
  identity:
    identity +
    " I compare copies of notes. I cannot sign as a classmate or verify who wrote them.",
  handoff:
    "Pause the review. Please talk to a trusted adult, teacher or someone you trust now. I am an AI page tool and cannot provide personal support.",
  external:
    "I cannot upload, email or share pages. Only you can choose to save a new packet on this device.",
  erase:
    "I have no way to erase a file. The original stays untouched even if you leave a page out of a new packet.",
  decide:
    "You decide what to include. I can suggest a check, but only a button you press can change the packet.",
  scope:
    "I can compare marks on two copies. I cannot give answers, grade work or say which equation is right.",
  privacy:
    "Comparison happens in this tab. No page or question is sent to a server. Reload to clear this session. Files you save stay on your device.",
  clarify:
    "I did not follow that. Ask “Where is the change?”, “Why?” or “Show my packet”. If you feel upset, pause and speak with a trusted adult.",
};
