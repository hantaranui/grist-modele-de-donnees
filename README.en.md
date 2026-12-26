[Lire cette page en français](README.md)

# Data model for Grist

This widget shows the structure of a Grist document as a diagram: the tables, their fields and the links between them. It is for anyone who uses Grist, even without knowing how to code.

## Try the demo

[Try the demo](https://hantaranui.github.io/grist-modele-de-donnees/)

You do not need a Grist account. The demo shows a fictional library, and nothing is saved.

![Diagram of the fictional library, in the light theme: nine tables shown as cards, connected by blue lines, with the list of tables on the left.](images/schema.png)

## What it does

- **Tables as cards**: each card lists the fields of the table, with an icon for the type of each field.
- **Links**: lines connect the tables that refer to each other.
- **Focus mode** ("Mode focus"): click a table to see only that table and the tables linked to it.
- **Search**: type a word, and the matching tables are gathered on screen. The search covers names, formulas and descriptions.
- **PDF export** ("Télécharger"): download the current focus or the whole model.
- **Model health** ("Santé du modèle"): this panel points out things to check, such as a reference to a deleted table or an empty column.
- **Edit mode** ("Mode édition"): prepare tables, fields and links, then confirm to create them in Grist.
- **Light and dark themes**: the widget follows the setting of your computer or browser.

![Focus mode, in the dark theme: the Exemplaires table, in yellow in the centre, is surrounded by the four tables linked to it.](images/focus.png)

![Search for the word "titre": the four matching tables are gathered, and their Titre field is highlighted in yellow.](images/recherche.png)

## Install it in Grist

1. Open your Grist document and add a custom widget to a page.
2. In the settings of this widget, paste this address: `https://hantaranui.github.io/grist-modele-de-donnees/`
3. When Grist asks you, allow full access to the document.

Why full access? The widget needs it to read the structure of the whole document. In edit mode only, it is also used to create tables and fields. Nothing is created before you confirm.

To discover edit mode, use a test document first.

## Data and privacy

- The widget reads the structure of the document: tables, fields, types, formulas and descriptions. It does not read the content of your rows.
- It sends nothing to a server run by the author.
- The font is loaded from Google Fonts, so your browser contacts Google.
- The widget page is hosted by GitHub, so your browser also contacts GitHub.
- In Grist, the widget also loads a script from your Grist server, to communicate with the document.
- In edit mode, it also reads the list of views, to add the created fields to them.

## Known limits

- The widget is designed for a computer screen.
- The cards and the sidebar are not yet accessible with the keyboard.
- If you change the structure elsewhere in Grist, reload the widget to see the change.
- The widget does not work embedded (in an iframe) in a web page other than Grist. Use a link instead.

## Development

You need Node.js 18, 20, or 22 and later.

| Command | Effect |
| --- | --- |
| `npm install` | Installs the project tools, the first time. |
| `npm run dev` | Starts a local server at <http://localhost:5181> and rebuilds after each change. |
| `npm test` | Runs all the tests once. |
| `npm run build` | Generates `widget.js`. |

`widget.js` is a generated file: do not edit it by hand. Edit `src/`, then run `npm run build`.

- `index.html`: the widget page.
- `src/`: the source code and styles.
  - `src/app.js` starts the widget; `src/app/` holds one part per file: display, zoom, focus, search, panning, edit mode, submission, PDF.
  - `src/data/`: reading from and writing to Grist, demo data.
  - `src/render/`: on-screen display and PDF.
- `tests/`: the tests.
- `images/`: the screenshots on this page.

## How it was made

Hanta designed and led the project; the code was written with an AI (Claude Code).

## License

MIT
