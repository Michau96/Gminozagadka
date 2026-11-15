export interface Powiat {
  id: string;
  name: string;
  voivodeshipId: string;
  seat: string;
  kind: "land" | "city";
  lat: number;
  lng: number;
  salary: number;
  tourism: number;
}

type Raw = [string, string, string, "land" | "city", number, number, number?, number?];

function hash(value: string): number {
  let h = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    h ^= value.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function build(voivodeshipId: string, rows: Raw[]): Powiat[] {
  return rows.map(([slug, name, seat, kind, lat, lng, salary, tourism]) => {
    const id = `${voivodeshipId}-${slug}`;
    const seed = hash(id);
    return {
      id,
      name,
      voivodeshipId,
      seat,
      kind,
      lat,
      lng,
      salary: salary ?? 5600 + (seed % 2800),
      tourism: tourism ?? 15 + (seed % 55),
    };
  });
}

const RAW: Record<string, Raw[]> = {
  lodzkie: [
    ["belchatowski", "bełchatowski", "Bełchatów", "land", 51.368, 19.357, 10850, 20],
    ["brzezinski", "brzeziński", "Brzeziny", "land", 51.8, 19.75],
    ["kutnowski", "kutnowski", "Kutno", "land", 52.231, 19.356],
    ["laski", "łaski", "Łask", "land", 51.591, 19.133],
    ["leczycki", "łęczycki", "Łęczyca", "land", 52.059, 19.2],
    ["lowicki", "łowicki", "Łowicz", "land", 52.107, 19.945],
    ["lodzki-wschodni", "łódzki wschodni", "Koluszki", "land", 51.744, 19.819],
    ["opoczynski", "opoczyński", "Opoczno", "land", 51.375, 20.278],
    ["pabianicki", "pabianicki", "Pabianice", "land", 51.664, 19.355],
    ["pajeczanski", "pajęczański", "Pajęczno", "land", 51.147, 19.0],
    ["piotrkowski", "piotrkowski", "Piotrków Trybunalski", "land", 51.35, 19.85],
    ["poddebicki", "poddębicki", "Poddębice", "land", 51.891, 18.957],
    ["radomszczanski", "radomszczański", "Radomsko", "land", 51.067, 19.445],
    ["rawski", "rawski", "Rawa Mazowiecka", "land", 51.767, 20.255],
    ["sieradzki", "sieradzki", "Sieradz", "land", 51.596, 18.731],
    ["skierniewicki", "skierniewicki", "Skierniewice", "land", 51.9, 20.05],
    ["tomaszowski", "tomaszowski", "Tomaszów Mazowiecki", "land", 51.531, 20.009],
    ["wielunski", "wieluński", "Wieluń", "land", 51.221, 18.57],
    ["wieruszowski", "wieruszowski", "Wieruszów", "land", 51.295, 18.155],
    ["zdunskowolski", "zduńskowolski", "Zduńska Wola", "land", 51.599, 18.94],
    ["zgierski", "zgierski", "Zgierz", "land", 51.856, 19.406],
    ["m-lodz", "Łódź", "Łódź", "city", 51.759, 19.456],
    ["m-piotrkow", "Piotrków Trybunalski", "Piotrków Trybunalski", "city", 51.405, 19.703],
    ["m-skierniewice", "Skierniewice", "Skierniewice", "city", 51.954, 20.158],
  ],
  pomorskie: [
    ["bytowski", "bytowski", "Bytów", "land", 54.171, 17.492],
    ["chojnicki", "chojnicki", "Chojnice", "land", 53.696, 17.557],
    ["czluchowski", "człuchowski", "Człuchów", "land", 53.667, 17.362],
    ["gdanski", "gdański", "Pruszcz Gdański", "land", 54.262, 18.636],
    ["kartuski", "kartuski", "Kartuzy", "land", 54.334, 18.197, 7240, 70],
    ["koscierski", "kościerski", "Kościerzyna", "land", 54.122, 17.981],
    ["kwidzynski", "kwidzyński", "Kwidzyn", "land", 53.726, 18.931],
    ["leborski", "lęborski", "Lębork", "land", 54.539, 17.75, 6150, 62],
    ["malborski", "malborski", "Malbork", "land", 54.036, 19.027],
    ["nowodworski", "nowodworski", "Nowy Dwór Gdański", "land", 54.213, 19.118],
    ["pucki", "pucki", "Puck", "land", 54.718, 18.408, 6540, 88],
    ["slupski", "słupski", "Słupsk", "land", 54.42, 17.25],
    ["starogardzki", "starogardzki", "Starogard Gdański", "land", 53.964, 18.526],
    ["sztumski", "sztumski", "Sztum", "land", 53.921, 19.031],
    ["tczewski", "tczewski", "Tczew", "land", 54.092, 18.796],
    ["wejherowski", "wejherowski", "Wejherowo", "land", 54.601, 18.236],
    ["m-gdansk", "Gdańsk", "Gdańsk", "city", 54.352, 18.647],
    ["m-gdynia", "Gdynia", "Gdynia", "city", 54.519, 18.53],
    ["m-slupsk", "Słupsk", "Słupsk", "city", 54.464, 17.028],
    ["m-sopot", "Sopot", "Sopot", "city", 54.442, 18.56],
  ],
  malopolskie: [
    ["bochenski", "bocheński", "Bochnia", "land", 49.969, 20.43],
    ["brzeski", "brzeski", "Brzesko", "land", 49.969, 20.606],
    ["chrzanowski", "chrzanowski", "Chrzanów", "land", 50.136, 19.403],
    ["dabrowski", "dąbrowski", "Dąbrowa Tarnowska", "land", 50.175, 20.987],
    ["gorlicki", "gorlicki", "Gorlice", "land", 49.655, 21.16],
    ["krakowski", "krakowski", "Kraków", "land", 50.12, 19.85],
    ["limanowski", "limanowski", "Limanowa", "land", 49.706, 20.422],
    ["miechowski", "miechowski", "Miechów", "land", 50.357, 20.028],
    ["myslenicki", "myślenicki", "Myślenice", "land", 49.834, 19.938],
    ["nowosadecki", "nowosądecki", "Nowy Sącz", "land", 49.55, 20.75],
    ["nowotarski", "nowotarski", "Nowy Targ", "land", 49.482, 20.032],
    ["olkuski", "olkuski", "Olkusz", "land", 50.281, 19.565],
    ["oswiecimski", "oświęcimski", "Oświęcim", "land", 50.034, 19.221],
    ["proszowicki", "proszowicki", "Proszowice", "land", 50.193, 20.289],
    ["suski", "suski", "Sucha Beskidzka", "land", 49.741, 19.594],
    ["tarnowski", "tarnowski", "Tarnów", "land", 49.95, 21.05],
    ["tatrzanski", "tatrzański", "Zakopane", "land", 49.299, 19.95, 6480, 98],
    ["wadowicki", "wadowicki", "Wadowice", "land", 49.883, 19.493],
    ["wielicki", "wielicki", "Wieliczka", "land", 49.987, 20.064],
    ["m-krakow", "Kraków", "Kraków", "city", 50.061, 19.937],
    ["m-nowy-sacz", "Nowy Sącz", "Nowy Sącz", "city", 49.625, 20.691],
    ["m-tarnow", "Tarnów", "Tarnów", "city", 50.013, 20.987],
  ],
  lubelskie: [
    ["bialski", "bialski", "Biała Podlaska", "land", 52.1, 23.0],
    ["bilgorajski", "biłgorajski", "Biłgoraj", "land", 50.542, 22.722],
    ["chelmski", "chełmski", "Chełm", "land", 51.2, 23.4],
    ["hrubieszowski", "hrubieszowski", "Hrubieszów", "land", 50.805, 23.893],
    ["janowski", "janowski", "Janów Lubelski", "land", 50.707, 22.411],
    ["krasnostawski", "krasnostawski", "Krasnystaw", "land", 50.984, 23.174],
    ["krasnicki", "kraśnicki", "Kraśnik", "land", 50.923, 22.227],
    ["lubartowski", "lubartowski", "Lubartów", "land", 51.46, 22.61],
    ["lubelski", "lubelski", "Lublin", "land", 51.15, 22.5],
    ["leczynski", "łęczyński", "Łęczna", "land", 51.301, 22.881],
    ["lukowski", "łukowski", "Łuków", "land", 51.929, 22.378],
    ["opolski", "opolski", "Opole Lubelskie", "land", 51.147, 21.969],
    ["parczewski", "parczewski", "Parczew", "land", 51.64, 22.901],
    ["pulawski", "puławski", "Puławy", "land", 51.416, 21.969, 7940, 58],
    ["radzynski", "radzyński", "Radzyń Podlaski", "land", 51.783, 22.624],
    ["rycki", "rycki", "Ryki", "land", 51.626, 21.933],
    ["swidnicki", "świdnicki", "Świdnik", "land", 51.219, 22.696],
    ["tomaszowski", "tomaszowski", "Tomaszów Lubelski", "land", 50.448, 23.416],
    ["wlodawski", "włodawski", "Włodawa", "land", 51.546, 23.55],
    ["zamojski", "zamojski", "Zamość", "land", 50.65, 23.35],
    ["m-biala", "Biała Podlaska", "Biała Podlaska", "city", 52.032, 23.117],
    ["m-chelm", "Chełm", "Chełm", "city", 51.143, 23.471],
    ["m-lublin", "Lublin", "Lublin", "city", 51.246, 22.568],
    ["m-zamosc", "Zamość", "Zamość", "city", 50.717, 23.252],
  ],
  dolnoslaskie: [
    ["boleslawiecki", "bolesławiecki", "Bolesławiec", "land", 51.264, 15.565, 7120, 48],
    ["dzierzoniowski", "dzierżoniowski", "Dzierżoniów", "land", 50.728, 16.651],
    ["glogowski", "głogowski", "Głogów", "land", 51.663, 16.084],
    ["gorowski", "górowski", "Góra", "land", 51.668, 16.539],
    ["jaworski", "jaworski", "Jawor", "land", 51.051, 16.194],
    ["karkonoski", "karkonoski", "Jelenia Góra", "land", 50.82, 15.68],
    ["kamiennogorski", "kamiennogórski", "Kamienna Góra", "land", 50.783, 16.031],
    ["klodzki", "kłodzki", "Kłodzko", "land", 50.438, 16.654],
    ["legnicki", "legnicki", "Legnica", "land", 51.18, 16.3],
    ["lubanski", "lubański", "Lubań", "land", 51.118, 15.292],
    ["lubinski", "lubiński", "Lubin", "land", 51.401, 16.202],
    ["lwowecki", "lwówecki", "Lwówek Śląski", "land", 51.111, 15.585],
    ["milicki", "milicki", "Milicz", "land", 51.527, 17.274],
    ["olesnicki", "oleśnicki", "Oleśnica", "land", 51.213, 17.38],
    ["olawski", "oławski", "Oława", "land", 50.945, 17.292],
    ["polkowicki", "polkowicki", "Polkowice", "land", 51.504, 16.072, 11240, 28],
    ["strzelinski", "strzeliński", "Strzelin", "land", 50.781, 17.065],
    ["sredzki", "średzki", "Środa Śląska", "land", 51.164, 16.595],
    ["swidnicki", "świdnicki", "Świdnica", "land", 50.844, 16.487],
    ["trzebnicki", "trzebnicki", "Trzebnica", "land", 51.311, 17.063],
    ["walbrzyski", "wałbrzyski", "Wałbrzych", "land", 50.82, 16.42],
    ["wolowski", "wołowski", "Wołów", "land", 51.337, 16.644],
    ["wroclawski", "wrocławski", "Wrocław", "land", 51.04, 17.22],
    ["zabkowicki", "ząbkowicki", "Ząbkowice Śląskie", "land", 50.59, 16.812],
    ["zgorzelecki", "zgorzelecki", "Zgorzelec", "land", 51.15, 15.008],
    ["zlotoryjski", "złotoryjski", "Złotoryja", "land", 51.126, 15.919],
    ["m-jelenia", "Jelenia Góra", "Jelenia Góra", "city", 50.904, 15.729],
    ["m-legnica", "Legnica", "Legnica", "city", 51.207, 16.161],
    ["m-walbrzych", "Wałbrzych", "Wałbrzych", "city", 50.771, 16.284],
    ["m-wroclaw", "Wrocław", "Wrocław", "city", 51.107, 17.038],
  ],
  "warminsko-mazurskie": [
    ["bartoszycki", "bartoszycki", "Bartoszyce", "land", 54.253, 20.809],
    ["braniewski", "braniewski", "Braniewo", "land", 54.38, 19.82],
    ["dzialdowski", "działdowski", "Działdowo", "land", 53.239, 20.177],
    ["elblaski", "elbląski", "Elbląg", "land", 54.05, 19.55],
    ["elcki", "ełcki", "Ełk", "land", 53.828, 22.365],
    ["gizycki", "giżycki", "Giżycko", "land", 54.04, 21.768],
    ["goldapski", "gołdapski", "Gołdap", "land", 54.306, 22.304, 6280, 74],
    ["ilawski", "iławski", "Iława", "land", 53.596, 19.568],
    ["ketrzynski", "kętrzyński", "Kętrzyn", "land", 54.077, 21.375],
    ["lidzbarski", "lidzbarski", "Lidzbark Warmiński", "land", 54.126, 20.572],
    ["mragowski", "mrągowski", "Mrągowo", "land", 53.864, 21.305],
    ["nidzicki", "nidzicki", "Nidzica", "land", 53.36, 20.427],
    ["nowomiejski", "nowomiejski", "Nowe Miasto Lubawskie", "land", 53.423, 19.592],
    ["olecki", "olecki", "Olecko", "land", 54.034, 22.507],
    ["olsztynski", "olsztyński", "Olsztyn", "land", 53.7, 20.35],
    ["ostrodzki", "ostródzki", "Ostróda", "land", 53.696, 19.965],
    ["piski", "piski", "Pisz", "land", 53.628, 21.813],
    ["szczycienski", "szczycieński", "Szczytno", "land", 53.563, 20.987],
    ["wegorzewski", "węgorzewski", "Węgorzewo", "land", 54.216, 21.737],
    ["m-elblag", "Elbląg", "Elbląg", "city", 54.156, 19.405],
    ["m-olsztyn", "Olsztyn", "Olsztyn", "city", 53.778, 20.48],
  ],
  podkarpackie: [
    ["bieszczadzki", "bieszczadzki", "Ustrzyki Dolne", "land", 49.43, 22.588],
    ["brzozowski", "brzozowski", "Brzozów", "land", 49.695, 22.019],
    ["debicki", "dębicki", "Dębica", "land", 50.051, 21.411],
    ["jaroslawski", "jarosławski", "Jarosław", "land", 50.016, 22.678],
    ["jasielski", "jasielski", "Jasło", "land", 49.748, 21.472],
    ["kolbuszowski", "kolbuszowski", "Kolbuszowa", "land", 50.334, 21.776],
    ["krosnienski", "krośnieński", "Krosno", "land", 49.62, 21.85],
    ["leski", "leski", "Lesko", "land", 49.47, 22.33, 6050, 84],
    ["lezajski", "leżajski", "Leżajsk", "land", 50.263, 22.419],
    ["lubaczowski", "lubaczowski", "Lubaczów", "land", 50.157, 23.123],
    ["lancucki", "łańcucki", "Łańcut", "land", 50.068, 22.229],
    ["mielecki", "mielecki", "Mielec", "land", 50.287, 21.423],
    ["nizanski", "niżański", "Nisko", "land", 50.52, 22.14],
    ["przemyski", "przemyski", "Przemyśl", "land", 49.7, 22.85],
    ["przeworski", "przeworski", "Przeworsk", "land", 50.059, 22.494],
    ["ropczycko-sedziszowski", "ropczycko-sędziszowski", "Ropczyce", "land", 50.052, 21.609],
    ["rzeszowski", "rzeszowski", "Rzeszów", "land", 50.1, 21.95],
    ["sanocki", "sanocki", "Sanok", "land", 49.561, 22.206],
    ["stalowowolski", "stalowowolski", "Stalowa Wola", "land", 50.583, 22.053],
    ["strzyzowski", "strzyżowski", "Strzyżów", "land", 49.871, 21.794],
    ["tarnobrzeski", "tarnobrzeski", "Tarnobrzeg", "land", 50.5, 21.75],
    ["m-krosno", "Krosno", "Krosno", "city", 49.689, 21.766],
    ["m-przemysl", "Przemyśl", "Przemyśl", "city", 49.784, 22.767],
    ["m-rzeszow", "Rzeszów", "Rzeszów", "city", 50.041, 21.999],
    ["m-tarnobrzeg", "Tarnobrzeg", "Tarnobrzeg", "city", 50.573, 21.679],
  ],
};

export const POWIATY: Powiat[] = Object.entries(RAW).flatMap(([voivodeshipId, rows]) => build(voivodeshipId, rows));

export const POWIAT_BY_ID = Object.fromEntries(POWIATY.map((item) => [item.id, item]));

export function powiatyIn(voivodeshipId: string): Powiat[] {
  return POWIATY.filter((item) => item.voivodeshipId === voivodeshipId).sort((a, b) =>
    a.name.localeCompare(b.name, "pl"),
  );
}

export function powiatLabel(powiat: Powiat): string {
  return powiat.kind === "city" ? `m. ${powiat.name}` : `powiat ${powiat.name}`;
}

const EXPECTED: Record<string, number> = {
  lodzkie: 24,
  pomorskie: 20,
  malopolskie: 22,
  lubelskie: 24,
  dolnoslaskie: 30,
  "warminsko-mazurskie": 21,
  podkarpackie: 25,
};

for (const [voivodeshipId, count] of Object.entries(EXPECTED)) {
  const actual = POWIATY.filter((item) => item.voivodeshipId === voivodeshipId).length;
  if (actual !== count) {
    throw new Error(`Powiaty ${voivodeshipId}: ${actual}, oczekiwano ${count}`);
  }
}
