export interface Voivodeship {
  id: string;
  name: string;
  lat: number;
  lng: number;
  neighbors: string[];
}

export const VOIVODESHIPS: Voivodeship[] = [
  {
    id: "dolnoslaskie",
    name: "dolnośląskie",
    lat: 51.08,
    lng: 16.4,
    neighbors: ["lubuskie", "wielkopolskie", "opolskie"],
  },
  {
    id: "kujawsko-pomorskie",
    name: "kujawsko-pomorskie",
    lat: 53.07,
    lng: 18.48,
    neighbors: ["pomorskie", "warminsko-mazurskie", "mazowieckie", "lodzkie", "wielkopolskie"],
  },
  {
    id: "lubelskie",
    name: "lubelskie",
    lat: 51.22,
    lng: 22.9,
    neighbors: ["podlaskie", "mazowieckie", "swietokrzyskie", "podkarpackie"],
  },
  {
    id: "lubuskie",
    name: "lubuskie",
    lat: 52.2,
    lng: 15.35,
    neighbors: ["zachodniopomorskie", "wielkopolskie", "dolnoslaskie"],
  },
  {
    id: "lodzkie",
    name: "łódzkie",
    lat: 51.6,
    lng: 19.42,
    neighbors: ["kujawsko-pomorskie", "mazowieckie", "swietokrzyskie", "slaskie", "opolskie", "wielkopolskie"],
  },
  {
    id: "malopolskie",
    name: "małopolskie",
    lat: 49.82,
    lng: 20.3,
    neighbors: ["slaskie", "swietokrzyskie", "podkarpackie"],
  },
  {
    id: "mazowieckie",
    name: "mazowieckie",
    lat: 52.25,
    lng: 21.05,
    neighbors: ["warminsko-mazurskie", "podlaskie", "lubelskie", "swietokrzyskie", "lodzkie", "kujawsko-pomorskie"],
  },
  {
    id: "opolskie",
    name: "opolskie",
    lat: 50.64,
    lng: 17.92,
    neighbors: ["dolnoslaskie", "wielkopolskie", "lodzkie", "slaskie"],
  },
  {
    id: "podkarpackie",
    name: "podkarpackie",
    lat: 49.95,
    lng: 22.15,
    neighbors: ["lubelskie", "swietokrzyskie", "malopolskie"],
  },
  {
    id: "podlaskie",
    name: "podlaskie",
    lat: 53.28,
    lng: 23.1,
    neighbors: ["warminsko-mazurskie", "mazowieckie", "lubelskie"],
  },
  {
    id: "pomorskie",
    name: "pomorskie",
    lat: 54.18,
    lng: 18.05,
    neighbors: ["zachodniopomorskie", "kujawsko-pomorskie", "warminsko-mazurskie"],
  },
  {
    id: "slaskie",
    name: "śląskie",
    lat: 50.32,
    lng: 19.05,
    neighbors: ["opolskie", "lodzkie", "swietokrzyskie", "malopolskie"],
  },
  {
    id: "swietokrzyskie",
    name: "świętokrzyskie",
    lat: 50.85,
    lng: 20.75,
    neighbors: ["mazowieckie", "lubelskie", "podkarpackie", "malopolskie", "slaskie", "lodzkie"],
  },
  {
    id: "warminsko-mazurskie",
    name: "warmińsko-mazurskie",
    lat: 53.86,
    lng: 20.85,
    neighbors: ["pomorskie", "kujawsko-pomorskie", "mazowieckie", "podlaskie"],
  },
  {
    id: "wielkopolskie",
    name: "wielkopolskie",
    lat: 52.25,
    lng: 17.25,
    neighbors: ["zachodniopomorskie", "kujawsko-pomorskie", "lodzkie", "opolskie", "dolnoslaskie", "lubuskie"],
  },
  {
    id: "zachodniopomorskie",
    name: "zachodniopomorskie",
    lat: 53.6,
    lng: 15.5,
    neighbors: ["pomorskie", "wielkopolskie", "lubuskie"],
  },
];

export const VOIVODESHIP_BY_ID = Object.fromEntries(VOIVODESHIPS.map((item) => [item.id, item]));
