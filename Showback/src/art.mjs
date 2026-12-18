// Two-ink event illustrations. These are posters only, never ASL stand-ins.
const burst = (cx, cy, r, n = 14) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n,
      len = i % 2 === 0 ? r : r * 0.65;
    return [cx + Math.cos(a) * len, cy + Math.sin(a) * len].join(",");
  }).join(" ");
const press = `<g transform="translate(395 109) rotate(-18)">
 <path d="M-56 -63V-85H64V-63M6 -96V-134" fill="none" stroke-width="9"/>
 <rect x="-8" y="-150" width="28" height="74" rx="13"/>
 <rect x="-71" y="-57" width="154" height="65" rx="25" fill="var(--paper)" stroke-width="6"/>
 <rect x="-72" y="-55" width="144" height="61" rx="23"/>
 <path d="M-59 -40h112M-58 -34h86" stroke="var(--paper)" fill="none" stroke-width="2"/>
 <path d="M-53 13H64L34 193H-86Z"/>
 <path d="M-54 43H60M-63 66H56M-67 110H47M-68 117H36M-72 152H44" fill="none" stroke="var(--paper)" stroke-width="2" stroke-dasharray="2 4 12 24"/>
 <path d="M-55 15L-96 205M64 15L38 199M-64 17L-103 210" fill="none" stroke-width="2"/>
</g>`;
const bike = `<g fill="none" stroke-width="7" transform="translate(302 52) rotate(-9 120 70)">
<circle cx="46" cy="106" r="45"/><circle cx="196" cy="106" r="45"/>
<path stroke-linejoin="round" d="M46 106L84 38 106 106Z M84 38H169L106 106M170 38L196 106M170 38L160 9H188M84 38L76 17M50 17H92" stroke-width="9"/><circle cx="106" cy="106" r="10"/><path d="M106 106L119 126H135" stroke-width="4"/></g>`;
const film =
  `<g transform="translate(421,130) rotate(-24)"><circle r="95"/>` +
  Array.from(
    { length: 6 },
    (_, i) =>
      `<circle transform="rotate(${60 * i})" fill="var(--paper)" cy="-62" r="19"/>`,
  ).join("") +
  `<circle fill="var(--paper)" r="8"/><path d="M0 95h180" stroke-width="7"/></g>`;
const windowArt = `<g transform="translate(407 115) rotate(13)"><rect x="-79" y="-87" width="179" height="190" rx="82"/>
<circle cx="-15" cy="-21" r="32" fill="var(--paper)"/><path fill="var(--paper)" d="M-79 85L-40 38L-7 61L37 3L111 81Z"/></g>`;
const styles = {
  ink: ["#c7b7f9", "#241948", "Print", "fair", press],
  ride: ["#fcad80", "#512915", "Bike", "workshop", bike],
  film: ["#a1d7e5", "#162e4c", "Film", "club", film],
  open: ["#ffcf70", "#3b3423", "Open", "studio", windowArt],
};
export function poster(kind) {
  const [paper, ink, first, next, image] = styles[kind] || styles.open;
  return `<svg viewBox="0 0 560 234" aria-hidden="true" width="560" height="234" preserveAspectRatio="xMidYMid meet" style="--paper:${paper};color:${ink}" xmlns="http://www.w3.org/2000/svg">
 <defs><filter id="noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".57" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
 <pattern id="dots" x="0" y="0" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".87" fill="${ink}"/></pattern></defs>
 <rect x="-180" y="-200" width="920" height="634" fill="${paper}"/>
 <g fill="currentColor" stroke="currentColor">
 <circle cx="486" cy="35" r="132" fill="url(#dots)" stroke="none"/>
 <polygon points="${burst(276, 70, 35, 12)}"/>
 ${image}
 <path d="M17 19H36M26.5 10V28M524 215H543M533.5 206V224" fill="none" stroke-width="1.5"/>
 </g>
 <g fill="currentColor" font-family="Newsreader,Georgia,serif" font-weight="580" letter-spacing="-5">
 <text x="37" y="114" font-size="94">${first}</text>
 <text x="42" y="191" font-size="${next.length > 6 ? 58 : 94}" letter-spacing="${next.length > 6 ? -3 : -5}">${next}</text>
 </g>
 <rect x="-180" y="-200" width="920" height="634" filter="url(#noise)" opacity=".19" style="mix-blend-mode:multiply"/>
 <path d="M0 0L290 234" stroke="white" opacity=".18"/>
 </svg>`;
}
