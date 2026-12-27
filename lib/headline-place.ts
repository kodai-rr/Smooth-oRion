export type HeadlinePlace = {
  label: string;
  box: string;
  lat: number;
  lon: number;
};

const PLACES: { label: string; box: string; lat: number; lon: number; words: string[] }[] = [
  { label: "Ukraine", box: "europe", lat: 49.0, lon: 32.0, words: ["ukraine", "kyiv", "kiev", "odesa", "kharkiv"] },
  { label: "Russia", box: "europe", lat: 55.75, lon: 37.62, words: ["russia", "moscow", "kremlin", "putin"] },
  { label: "Israel", box: "europe", lat: 31.5, lon: 34.8, words: ["israel", "gaza", "tel aviv", "jerusalem", "hezbollah", "lebanon", "beirut", "netanyahu"] },
  { label: "Poland", box: "europe", lat: 52.2, lon: 21.0, words: ["poland", "warsaw", "nato"] },
  { label: "United Kingdom", box: "europe", lat: 51.5, lon: -0.12, words: ["britain", "london", "england", "scotland", "uk "] },
  { label: "France", box: "europe", lat: 48.86, lon: 2.35, words: ["france", "paris"] },
  { label: "Germany", box: "europe", lat: 52.52, lon: 13.4, words: ["germany", "berlin"] },
  { label: "Iran", box: "europe", lat: 35.7, lon: 51.4, words: ["iran", "tehran"] },
  { label: "United States", box: "americas", lat: 38.9, lon: -77.0, words: ["united states", "washington", "white house", "texas", "california", "new york"] },
  { label: "Cuba", box: "americas", lat: 23.1, lon: -82.4, words: ["cuba", "havana"] },
  { label: "Canada", box: "americas", lat: 45.4, lon: -75.7, words: ["canada", "ottawa", "toronto"] },
  { label: "China", box: "pacific", lat: 39.9, lon: 116.4, words: ["china", "beijing", "taiwan", "taipei"] },
  { label: "Japan", box: "pacific", lat: 35.7, lon: 139.7, words: ["japan", "tokyo"] },
  { label: "Korea", box: "pacific", lat: 37.6, lon: 127.0, words: ["korea", "seoul", "pyongyang"] },
  { label: "Australia", box: "pacific", lat: -35.3, lon: 149.1, words: ["australia", "canberra", "sydney"] },
  { label: "Nigeria", box: "atlantic", lat: 9.1, lon: 7.5, words: ["nigeria", "lagos", "abuja"] },
  { label: "Dominican Republic", box: "americas", lat: 18.5, lon: -69.9, words: ["dominican"] },
];

export function placeForHeadline(title: string): HeadlinePlace | null {
  const hay = ` ${title.toLowerCase()} `;
  const match = PLACES.find((place) => place.words.some((word) => hay.includes(word)));
  if (!match) return null;
  return { label: match.label, box: match.box, lat: match.lat, lon: match.lon };
}
