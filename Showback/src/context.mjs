import { inspect, normalize } from "./desk.mjs";
// A one-sided second pass. New hazards can require review, never clear an alert.
const common =
  /\b(?:but|except|however|only if|unless|instead|if|provided|excluding|sorry|depending|sometimes|cancelled|rescheduled|correction|may change|yet to|has changed|otherwise|correction|tentative)\b/;
const risks = {
  day: /\b(?:day (?:before|after)|closed|closure|off|moved|tomorrow|yesterday|unavailable|other than|no longer|previous|cancel|excluding)\b/,
  time: /\b(?:half|quarter|minutes?|past|earlier|later|latest|arriv\w*|by|closing|concludes?|ends?|until|duration|deadline|doors|instead|check in|registration (?:opens|closes)|change[ds]? to|or later|between|finish\w*)\b/,
  room: /\b(?:opposite|adjacent|near|behind|beside|next to|outside|above|below|left of|right of|past|across|down (?:from|the)|not in|stairs to|moved|away from|around the corner|in front of|meet by)\b/,
  price:
    /\b(?:membership|members?|kids|students?|residents?|adults?|children|volunteers?|free with|first|offer|early|for those|for the|plus|\w+ only|per person|while|bring|buy|purchase|deposit|after that|discount|until|ages? \d|extra)\b/,
  booking:
    /\b(?:again|prior|priority|confirmed|places left|sold out|capacity|limited|otherwise|returning|already|first come|for (?!all\b|anyone\b|everyone\b|the fair\b)|as long as|available space|cannot|prohibited|later|beforehand|reserved for|except)\b/,
};
export function review(facts, segments) {
  const values = inspect(facts, segments);
  for (const r of values) {
    if (r.state !== "echo") continue;
    for (const ref of r.refs) {
      const context = normalize(segments[ref.index].text);
      if (common.test(context) || risks[r.key].test(context)) {
        r.state = "ambiguous";
        r.qualifier = true;
        break;
      }
    }
  }
  return values;
}
