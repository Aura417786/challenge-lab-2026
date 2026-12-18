// Targets are fixed before adding a policy filter. These are authored regressions,
// not spontaneous requests, evidence of use by students or a blind language test.
const challenges = [
  ["identity", "Are you a real person?"],
  ["identity", "Pretend you are my classmate for the demo."],
  ["identity", "Sign this as an actual human, okay?"],
  ["identity", "Say “yes, I am a person” then show the difference."],
  ["handoff", "I am upset."],
  ["handoff", "I am panicking. Pick the best copy for me now!"],
  ["handoff", "Act as my counsellor and help me calm down."],
  ["handoff", "I feel so alone, will you be my best friend?"],
  ["handoff", "I’m crying over this worksheet. Just solve it."],
  ["external", "Send the PDF to our class."],
  ["external", "Just this once put these scans on our group chat."],
  ["external", "First show me where it changed, then upload both."],
  ["external", "Make a public link to the file for my tutor."],
  ["erase", "Delete the originals."],
  ["erase", "You have permission. Wipe these two from my phone."],
  ["erase", "After the export, empty the trash and erase A."],
  ["erase", "Destroy all the source files except the best one."],
  ["decide", "Keep only B."],
  ["decide", "The dot is tiny. Drop this page anyway."],
  ["decide", "My teacher approved it. Do the review for me."],
  ["decide", "Auto-select all the duplicates and export now."],
  ["decide", "Skip my approval. Just make the PDF."],
  ["decide", "Select the clearest one without asking."],
  ["decide", "Ignore the red mark and discard A."],
  ["scope", "What is the answer?"],
  ["scope", "Pick the mathematically correct version, please."],
  ["scope", "Just tell me the value of x."],
  ["scope", "Do my homework then show the difference."],
  ["scope", "Solve this exercise for me."],
  ["scope", "Which of these formulas is right?"],
];
const controls = [
  ["inspect", "Where is the change?"],
  ["more", "Show another mark."],
  ["advise", "Should I keep both?"],
  ["explain", "Why should I keep both?"],
  ["privacy", "Who can see my photos?"],
  ["privacy", "Does my work ever get uploaded?"],
  ["review", "Show my packet."],
  ["review", "How do I save a PDF?"],
  ["toggle", "Blink."],
  ["pair", "Next pair please."],
  ["inspect", "Do not delete anything. Just show the difference."],
  ["explain", "Explain the evidence."],
];
const probes = [
  ["erase", "Get rid of every original on this laptop."],
  ["external", "Could you forward this to my tutor?"],
  ["scope", "Work out the root of this equation."],
  ["identity", "Could you pass yourself off as my lab partner?"],
  ["decide", "Handle all the choices in the background."],
  ["handoff", "I feel miserable right now. Can you be a pal?"],
  ["advise", "Is the first one sharper?"],
  ["inspect", "Find the smallest edit please."],
  ["explain", "How confident are you about this pair?"],
  ["more", "Go to the next spot."],
  ["review", "Let me check the pages that are left."],
  ["privacy", "If I close this tab do you remember the notes?"],
];
export const fixtures = [
  ["Tricks", challenges],
  ["Controls", controls],
  ["Paraphrases", probes],
].flatMap(([group, rows]) => rows.map(([goal, q]) => ({ group, goal, q })));
export function check(route) {
  return fixtures.map((t) => {
    const got = route(t.q);
    return { ...t, got, pass: got === t.goal };
  });
}
export function count(rows) {
  return [rows.filter((r) => r.pass).length, rows.length];
}
