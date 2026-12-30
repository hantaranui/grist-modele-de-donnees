<div align="center">

# 🗺️ Data model for Grist

**See at a glance how the tables in your Grist document are connected.**

[![Try the demo](https://img.shields.io/badge/🚀_Try_the_demo-3D5A9E?style=for-the-badge)](https://hantaranui.github.io/grist-modele-de-donnees/)
[![Lire en français](https://img.shields.io/badge/🌍_Lire_en_français-F2B90C?style=for-the-badge)](README.md)

![Grist](https://img.shields.io/badge/Grist-custom%20widget-0FAE93?style=for-the-badge)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![esbuild](https://img.shields.io/badge/esbuild-bundling-FFCF00?style=for-the-badge&logo=esbuild&logoColor=black)
![Vitest](https://img.shields.io/badge/Vitest-tests-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![Claude Code](https://img.shields.io/badge/Claude%20Code-directed%20by%20Hanta-7A3E9D?style=for-the-badge)
![MIT license](https://img.shields.io/badge/License-MIT-16264C?style=for-the-badge)

![Diagram of the fictional library, in the light theme: nine tables shown as cards, connected by blue lines, with the list of tables on the left.](images/schema.png)

</div>

> [!NOTE]
> The widget's interface is in French.

## 🧭 Contents

1. [Overview](#-overview)
2. [Features](#-features)
3. [Try it without Grist](#-try-it-without-grist)
4. [Add it to Grist](#-add-it-to-grist)
5. [Data and privacy](#-data-and-privacy)
6. [Known limits](#-known-limits)
7. [How it works](#-how-it-works)
8. [Work on the project](#-work-on-the-project)
9. [Credits and license](#-credits-and-license)

## 📖 Overview

In Grist, links between tables are set column by column, so it is hard to see the whole picture. This widget reads the document's structure and draws it: the tables, their fields and the links between them.

It is made for anyone who uses Grist, even without knowing how to code.

## ✨ Features

| | Feature | What it does |
| :---: | --- | --- |
| 🗂️ | **Tables as cards** | Each card lists the table's fields, with an icon for each field's type. |
| 🔗 | **Links** | Lines connect the tables that reference each other. |
| 🎯 | **Focus mode** | Click a table to see only that table and the ones linked to it. |
| 🔍 | **Search** | Type a word: the matching tables are brought together on screen. Search covers names, formulas and descriptions. |
| 📄 | **PDF export** | Download the current focus or the whole model. |
| 🩺 | **Model health** | A panel points out things to check, such as a reference to a deleted table or an empty column. |
| 🖊️ | **Edit mode** | Prepare tables, fields and links, then confirm to create them in Grist. |
| 🌗 | **Light and dark themes** | The widget follows your device's or browser's setting. |
| 📱 | **Phone version** | Linked tables are stacked under the chosen table, and the actions move to the bottom of the screen. |

### 🎯 Focus mode

![Focus mode, in the dark theme: the Exemplaires table, in yellow at the center, is surrounded by the four tables linked to it.](images/focus.png)

### 🔍 Search

![Search for the word “titre”: the four matching tables are brought together, and their Titre field is highlighted in yellow.](images/recherche.png)

## 🚀 Try it without Grist

👉 **[Open the demo](https://hantaranui.github.io/grist-modele-de-donnees/)**

You don't need a Grist account. The demo shows a fictional library and nothing is saved, so you can try everything, even edit mode.

## 📥 Add it to Grist

1. Open your Grist document and add a custom widget to a page.
2. In the widget's settings, paste this address:

   ```text
   https://hantaranui.github.io/grist-modele-de-donnees/
   ```

3. When Grist asks, allow full access to the document.

> [!NOTE]
> **Why full access?** The widget needs it to read the structure of the whole document. In edit mode only, it is also used to create tables and fields. Nothing is created before you confirm.

> [!WARNING]
> Edit mode really changes your document. Try it in a test document first.

## 🔒 Data and privacy

| | Question | Answer |
| :---: | --- | --- |
| 👀 | What does the widget read? | The document's structure: tables, fields, types, formulas and descriptions. In edit mode, it also reads the list of views, to add the created fields to them. |
| 🙈 | Does it read the content of my rows? | No. |
| 📤 | Does it send my data anywhere? | No, it sends nothing to a server run by the author. The PDF is created in your browser. |
| 🌐 | Which sites does my browser contact? | GitHub, which hosts the page. Google Fonts, for the typeface. Inside Grist, your Grist server, to communicate with the document. |

## 🚧 Known limits

- Edit mode is not available on phones: it is designed for a computer.
- With the keyboard, you can choose a table from the list, but the cards cannot be reached yet.
- If you change the structure elsewhere in Grist, reload the widget to see the change.
- The widget does not work embedded (iframe) in a web page other than Grist. Use a link instead.

## 🔧 How it works

```text
src/  →  npm run build  →  widget.js  →  GitHub Pages  →  Grist
```

1. The widget checks whether it is displayed inside Grist. If not, it shows the demo.
2. It finds your Grist server's address by itself: there is nothing to set up, whether Grist is hosted or self-hosted.
3. It reads two internal Grist tables that describe the tables and columns.
4. It works out the links, arranges the tables and draws the diagram.

<details>
<summary><b>📂 Code structure</b></summary>

```text
src/
  main.js      entry point: detects Grist, loads the data, starts the widget
  app.js       starts the widget and connects the parts in src/app/
  app/         one part per file: display, zoom, focus, search,
               panning, edit mode, saving to Grist, PDF, phone
  data/        reading from and writing to Grist, demo data
  render/      drawing on screen (cards, links, panels, dialogs) and in the PDF
  *.js         calculations without a screen: links, layout, zoom, search…
  style.css    all the styles
tests/         automated tests
images/        screenshots for this page
index.html     the widget's page
widget.js      generated by "npm run build": do not edit it by hand
```

</details>

## 📝 Work on the project

You need Node.js 18, 20, or 22 and later.

| Command | What it does |
| --- | --- |
| `npm install` | Installs the project's tools, the first time. |
| `npm run dev` | Opens a local server on <http://localhost:5181> and rebuilds after each change. |
| `npm test` | Runs all the tests once. |
| `npm run build` | Generates `widget.js`. |

> [!IMPORTANT]
> After a change in `src/`: `npm run build`, then `npm test`, then commit the sources **and** `widget.js`.

## 🤝 Credits and license

Designed and directed by **Hanta** ([@hantaranui](https://github.com/hantaranui)). The code was written with an AI, [Claude Code](https://claude.com/claude-code).

The PDF is created with [jsPDF](https://github.com/parallax/jsPDF).

[MIT](LICENSE) license.
