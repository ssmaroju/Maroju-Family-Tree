/* ============================================================================
   Maroju family tree: settings
   ----------------------------------------------------------------------------
   Everything about how the page looks and prints lives here. Change a value,
   save, reload. Each viewer's own choices (theme, lines, language, text size)
   are remembered in their browser and start from the defaults below.

   Colours are OKLCH: oklch(lightness chroma hue)
     lightness 0 (black) to 1 (white)
     chroma    0 (grey) to about 0.3 (vivid)
     hue       0 to 360 degrees: 30 red, 85 turmeric, 150 green, 265 indigo
   Plain hex such as #1d1a17 also works anywhere a colour is asked for.
   ============================================================================ */
window.TREE_CONFIG = {

  /* Words the page shows. A value is plain text or one value per language. */
  family: {
    title:   { en: "Maroju family tree", te: "మారోజు వంశ వృక్షం" },
    surname: { en: "Maroju", te: "మారోజు" },
    symbol:  { te: "మా", en: "M" },  // header seal & browser tab favicon
    faviconColor: "#1E4D8C",         // blue background for the browser tab favicon
    intro:   { en: "The descendants of Somanna of Regulavalasa, physician and philanthropist, as Maroju Suryanarayana told it to the family." },
    narrator: "r.1.0.0.0.3"          // the person credited as the source; an id from data.js
  },

  /* Languages a person's details can be written in. The first is the main one.
     Add another as { code: "hi", name: "हिन्दी", english: "Hindi" }. */
  languages: [
    { code: "en", name: "English" },
    { code: "te", name: "తెలుగు", english: "Telugu" }
  ],

  /* What a first-time viewer sees. */
  defaults: {
    theme: "heritage",     // a key of `themes` below ("heritage", "neeli", "ledger", "kagitham")
    view: "list",          // list (Register), tree or fan
    symbol: "en",          // "en" (M) or "te" (Telugu మా) for the family crest and favicon; each viewer can change it in Settings
    lines: "branch",       // a key of `lines` below
    names: "en",           // a language code, or "both"
    spouses: true,         // show husbands and wives beside each person
    lifespans: true,       // show years of birth and death where known
    lineColours: true,     // colour each family line in the tree and register
    textSize: 1            // 1 to 1.3
  },

  /* Fonts come from Google Fonts. Keep `stylesheet` in step with the <link> in index.html.
     Telugu text falls through to Noto Serif Telugu inside every stack. */
  fonts: {
    stylesheet: "https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,400..800;1,400..800&family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Noto+Serif+Telugu:wght@400..700&display=swap",
    serif: "Alegreya, 'Noto Serif Telugu', Georgia, serif",
    sans:  "'Alegreya Sans', 'Noto Serif Telugu', 'Segoe UI', system-ui, sans-serif"
  },

  /* Themes. Each has a light and a dark version; the viewer's device decides which.
     Print always uses the light version.
       ground  the field the tree is drawn on       sheet   reading panels and lower sections
       ink     names and text                        muted   second lines, notes
       faint   hints and quiet labels                line    the lines between parents and children
       rule    borders                               accent  a traced line, the person you picked
       accentText  accent for text on the ground     wash    hover and pressed backgrounds
       field   text inputs                           houses  one colour per family line
       paperRules / margin   optional ledger ruling (see "ledger")                        */
  themes: {
    heritage: {
      name: "Heritage",
      note: "Warm parchment paper, sepia ink, earthy family branches, and madder red for the line.",
      light: {
        ground: "oklch(0.968 0.016 85)", sheet: "oklch(0.988 0.008 86)", field: "oklch(0.995 0.005 86)",
        ink: "oklch(0.255 0.028 56)", muted: "oklch(0.49 0.036 68)", faint: "oklch(0.60 0.035 72)",
        line: "oklch(0.40 0.055 64)", rule: "oklch(0.35 0.04 60 / 0.16)",
        accent: "oklch(0.51 0.145 22)", accentText: "oklch(0.47 0.14 22)", wash: "oklch(0.930 0.024 84)",
        houses: ["#6B4F2A", "#3F6B5A", "#8C4A3B", "#4F5D8A", "#8A7A2A"]
      },
      dark: {
        ground: "oklch(0.21 0.022 60)", sheet: "oklch(0.25 0.022 60)", field: "oklch(0.18 0.02 60)",
        ink: "oklch(0.925 0.028 80)", muted: "oklch(0.75 0.035 76)", faint: "oklch(0.61 0.032 74)",
        line: "oklch(0.76 0.085 75)", rule: "oklch(0.88 0.04 78 / 0.16)",
        accent: "oklch(0.71 0.14 20)", accentText: "oklch(0.76 0.13 22)", wash: "oklch(0.29 0.026 60)",
        houses: ["#D2A86A", "#7FBFA3", "#E29A86", "#9DB0E6", "#D9CC6C"]
      }
    },

    neeli: {
      name: "Indigo",
      note: "Indigo-dyed cotton: indigo ink on warm cotton paper, madder red for the line.",
      light: {
        ground: "oklch(0.970 0.012 85)", sheet: "oklch(0.990 0.006 85)", field: "oklch(0.995 0.004 85)",
        ink: "oklch(0.32 0.09 266)", muted: "oklch(0.46 0.06 266)", faint: "oklch(0.60 0.04 266)",
        line: "oklch(0.35 0.09 266)", rule: "oklch(0.35 0.09 266 / 0.16)",
        accent: "oklch(0.56 0.17 32)", accentText: "oklch(0.50 0.16 30)", wash: "oklch(0.93 0.02 85)",
        houses: ["oklch(0.44 0.09 150)", "oklch(0.32 0.10 266)", "oklch(0.47 0.08 55)", "oklch(0.44 0.09 320)", "oklch(0.47 0.08 205)"]
      },
      dark: {
        ground: "oklch(0.30 0.075 268)", sheet: "oklch(0.34 0.07 268)", field: "oklch(0.27 0.07 268)",
        ink: "oklch(0.95 0.015 85)", muted: "oklch(0.82 0.03 260)", faint: "oklch(0.68 0.04 262)",
        line: "oklch(0.92 0.02 85)", rule: "oklch(0.92 0.02 85 / 0.16)",
        accent: "oklch(0.76 0.14 45)", accentText: "oklch(0.80 0.12 48)", wash: "oklch(0.35 0.08 268)",
        houses: ["oklch(0.82 0.09 150)", "oklch(0.86 0.05 85)", "oklch(0.84 0.08 60)", "oklch(0.82 0.08 330)", "oklch(0.84 0.07 205)"]
      }
    },

    ledger: {
      name: "Ledger",
      note: "Blue ink on a ruled register with a red margin, like the family book.",
      light: {
        ground: "oklch(0.962 0.020 98)", sheet: "oklch(0.985 0.012 98)", field: "oklch(0.992 0.008 98)",
        ink: "oklch(0.34 0.11 263)", muted: "oklch(0.47 0.07 262)", faint: "oklch(0.60 0.05 255)",
        line: "oklch(0.37 0.11 263)", rule: "oklch(0.50 0.08 245 / 0.22)",
        accent: "oklch(0.54 0.19 27)", accentText: "oklch(0.50 0.18 27)", wash: "oklch(0.92 0.03 98)",
        paperRules: "oklch(0.62 0.08 235 / 0.30)", margin: "oklch(0.60 0.17 25 / 0.55)",
        houses: ["oklch(0.45 0.09 150)", "oklch(0.36 0.12 263)", "oklch(0.48 0.08 55)", "oklch(0.45 0.10 320)", "oklch(0.48 0.08 205)"]
      },
      dark: {
        ground: "oklch(0.22 0.035 258)", sheet: "oklch(0.26 0.035 258)", field: "oklch(0.19 0.03 258)",
        ink: "oklch(0.92 0.03 240)", muted: "oklch(0.77 0.04 240)", faint: "oklch(0.62 0.04 245)",
        line: "oklch(0.86 0.06 240)", rule: "oklch(0.86 0.06 240 / 0.16)",
        accent: "oklch(0.72 0.15 30)", accentText: "oklch(0.77 0.13 32)", wash: "oklch(0.28 0.04 258)",
        paperRules: "oklch(0.75 0.06 240 / 0.12)", margin: "oklch(0.72 0.14 25 / 0.35)",
        houses: ["oklch(0.80 0.09 150)", "oklch(0.82 0.07 240)", "oklch(0.82 0.07 60)", "oklch(0.80 0.08 320)", "oklch(0.82 0.07 205)"]
      }
    },

    kagitham: {
      name: "Paper",
      note: "White paper and black ink. The plainest to print or photocopy.",
      light: {
        ground: "oklch(0.975 0.004 95)", sheet: "oklch(0.995 0.003 95)", field: "oklch(0.998 0.002 95)",
        ink: "oklch(0.20 0.01 70)", muted: "oklch(0.44 0.01 70)", faint: "oklch(0.60 0.01 70)",
        line: "oklch(0.24 0.01 70)", rule: "oklch(0.24 0.01 70 / 0.14)",
        accent: "oklch(0.55 0.20 29)", accentText: "oklch(0.50 0.19 28)", wash: "oklch(0.93 0.006 95)",
        houses: ["oklch(0.42 0.08 150)", "oklch(0.42 0.10 262)", "oklch(0.45 0.08 55)", "oklch(0.43 0.09 320)", "oklch(0.46 0.08 205)"]
      },
      dark: {
        ground: "oklch(0.19 0.006 70)", sheet: "oklch(0.23 0.006 70)", field: "oklch(0.17 0.006 70)",
        ink: "oklch(0.94 0.006 90)", muted: "oklch(0.76 0.008 90)", faint: "oklch(0.60 0.008 90)",
        line: "oklch(0.88 0.006 90)", rule: "oklch(0.88 0.006 90 / 0.15)",
        accent: "oklch(0.70 0.16 32)", accentText: "oklch(0.75 0.14 34)", wash: "oklch(0.26 0.006 70)",
        houses: ["oklch(0.78 0.09 150)", "oklch(0.78 0.08 262)", "oklch(0.80 0.07 60)", "oklch(0.78 0.08 320)", "oklch(0.80 0.07 205)"]
      }
    }
  },

  /* The lines between parents and children. Widths are in screen pixels at normal size. */
  lines: {
    branch:  { name: "Branches", note: "Pen lines that thin as they spread, heavier where more of the family descends.",
               min: 0.75, max: 3.4, curve: 0.55, taper: 0.7 },
    thread:  { name: "Threads",  note: "One fine line for every parent and child.", width: 0.9, curve: 0.55 },
    bracket: { name: "Brackets", note: "Square corners, like a printed pedigree.", width: 0.9, radius: 7 }
  },

  /* Print and PDF defaults. Sizes are millimetres unless noted. */
  print: {
    chart: "tree",         // tree, fan, list or line (the line of the person you picked)
    paper: "A3",
    orientation: "auto",   // auto, portrait or landscape
    fit: "one",            // one: fit on a single sheet; tile: spread across sheets
    namePt: 10,            // name size in points when spreading across sheets
    margin: 10,
    overlap: 8,            // shared strip between neighbouring sheets, for taping
    marks: true,           // sheet labels, cut and overlap marks
    dpi: 200,              // 200 is crisp on paper; 300 for close reading
    title: true,           // the family name and date on the sheet
    saveInk: false         // white paper whatever the theme
  },
  papers: {
    A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189],
    Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8]
  },

  /* A larger record opens folded: past `foldAbove` people, branches below generation
     `foldBelow` start closed. Everyone can open them. */
  growth: { foldAbove: 400, foldBelow: 5 },

  /* Where the family record is kept. Everyone with the link can read it; family members whose
     email address is on the editors list sign in with Google or an emailed link, and every
     change appears for everyone at once. Remove this block and changes stay in each person's
     own browser instead. */
  firebase: {
    apiKey: "AIzaSyADWYmJoqqZBb8RXX_fqdJbhAJMf1W1qmE",
    authDomain: "maroju-family-tree-c5788.firebaseapp.com",
    projectId: "maroju-family-tree-c5788",
    storageBucket: "maroju-family-tree-c5788.firebasestorage.app",
    messagingSenderId: "511691863948",
    appId: "1:511691863948:web:00573c5176b5734de788a9",
    ownerEmail: "ssmaroju@gmail.com",
    sdkVersion: "11.0.0"
  }
};
