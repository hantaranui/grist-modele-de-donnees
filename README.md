<div align="center">

# 🗺️ Modèle de données pour Grist

**Voyez d'un coup d'œil comment les tables de votre document Grist sont reliées.**

[![Tester la démonstration](https://img.shields.io/badge/🚀_Tester_la_démonstration-3D5A9E?style=for-the-badge)](https://hantaranui.github.io/grist-modele-de-donnees/)
[![Read in English](https://img.shields.io/badge/🌍_Read_in_English-F2B90C?style=for-the-badge)](README.en.md)

![Grist](https://img.shields.io/badge/Grist-widget%20personnalis%C3%A9-0FAE93?style=for-the-badge)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![esbuild](https://img.shields.io/badge/esbuild-assemblage-FFCF00?style=for-the-badge&logo=esbuild&logoColor=black)
![Vitest](https://img.shields.io/badge/Vitest-tests-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![Claude Code](https://img.shields.io/badge/Claude%20Code-pilot%C3%A9%20par%20Hanta-7A3E9D?style=for-the-badge)
![Licence MIT](https://img.shields.io/badge/Licence-MIT-16264C?style=for-the-badge)

![Schéma de la bibliothèque fictive, en thème clair : neuf tables en cartes, reliées par des traits bleus, avec la liste des tables à gauche.](images/schema.png)

</div>

## 🧭 Sommaire

1. [Présentation](#-présentation)
2. [Fonctionnalités](#-fonctionnalités)
3. [Tester sans Grist](#-tester-sans-grist)
4. [L'installer dans Grist](#-linstaller-dans-grist)
5. [Données et confidentialité](#-données-et-confidentialité)
6. [Limites connues](#-limites-connues)
7. [Comment ça marche](#-comment-ça-marche)
8. [Travailler sur le projet](#-travailler-sur-le-projet)
9. [Crédits et licence](#-crédits-et-licence)

## 📖 Présentation

Dans Grist, les liaisons entre tables se règlent colonne par colonne : difficile d'avoir une vue d'ensemble. Ce widget lit la structure du document et la dessine : les tables, leurs champs et les liaisons entre elles.

Il s'adresse à toute personne qui utilise Grist, même sans savoir coder.

## ✨ Fonctionnalités

| | Fonction | Ce qu'elle fait |
| :---: | --- | --- |
| 🗂️ | **Tables en cartes** | Chaque carte liste les champs de la table, avec une icône pour le type de chaque champ. |
| 🔗 | **Liaisons** | Des traits relient les tables qui se font référence. |
| 🎯 | **Mode focus** | Cliquez sur une table pour ne voir qu'elle et les tables qui lui sont liées. |
| 🔍 | **Recherche** | Tapez un mot : les tables trouvées se rassemblent à l'écran. La recherche porte sur les noms, les formules et les descriptions. |
| 📄 | **Export PDF** | Téléchargez le focus en cours ou le modèle entier. |
| 🩺 | **Santé du modèle** | Un panneau signale les points à vérifier, par exemple une référence vers une table supprimée ou une colonne vide. |
| 🖊️ | **Mode édition** | Préparez des tables, des champs et des liaisons, puis validez pour les créer dans Grist. |
| 🌗 | **Thèmes clair et sombre** | Le widget suit le réglage de votre appareil ou de votre navigateur. |
| 📱 | **Version téléphone** | Les tables liées s'empilent sous la table choisie, et les actions passent en bas de l'écran. |

### 🎯 Mode focus

![Mode focus, en thème sombre : la table Exemplaires, en jaune au centre, est entourée des quatre tables qui lui sont liées.](images/focus.png)

### 🔍 Recherche

![Recherche du mot « titre » : les quatre tables trouvées sont rassemblées, et leur champ Titre est surligné en jaune.](images/recherche.png)

## 🚀 Tester sans Grist

👉 **[Ouvrir la démonstration](https://hantaranui.github.io/grist-modele-de-donnees/)**

Vous n'avez pas besoin de compte Grist. La démonstration montre une bibliothèque fictive, et rien n'est enregistré : vous pouvez tout essayer, même le mode édition.

## 📥 L'installer dans Grist

1. Ouvrez votre document Grist et ajoutez un widget personnalisé à une page.
2. Dans les réglages de ce widget, collez cette adresse :

   ```text
   https://hantaranui.github.io/grist-modele-de-donnees/
   ```

3. Quand Grist vous le demande, autorisez l'accès complet au document.

> [!NOTE]
> **Pourquoi l'accès complet ?** Le widget en a besoin pour lire la structure de tout le document. En mode édition seulement, il sert aussi à créer des tables et des champs. Rien n'est créé avant votre validation.

> [!WARNING]
> Le mode édition modifie vraiment votre document. Pour le découvrir, utilisez d'abord un document de test.

## 🔒 Données et confidentialité

| | Question | Réponse |
| :---: | --- | --- |
| 👀 | Que lit le widget ? | La structure du document : tables, champs, types, formules et descriptions. En mode édition, il lit aussi la liste des vues, pour y ajouter les champs créés. |
| 🙈 | Lit-il le contenu de mes lignes ? | Non. |
| 📤 | Envoie-t-il mes données ? | Non, il n'envoie rien à un serveur de l'autrice. Le PDF est fabriqué dans votre navigateur. |
| 🌐 | Quels sites mon navigateur contacte-t-il ? | GitHub, qui héberge la page. Google Fonts, pour la police de caractères. Dans Grist, votre serveur Grist, pour communiquer avec le document. |

## 🚧 Limites connues

- Le mode édition n'est pas disponible sur téléphone : il est prévu pour un ordinateur.
- Au clavier, on choisit une table dans la liste, mais les cartes ne sont pas encore accessibles.
- Si vous modifiez la structure ailleurs dans Grist, rechargez le widget pour voir le changement.
- Le widget ne fonctionne pas en cadre intégré (iframe) dans une page web autre que Grist. Utilisez plutôt un lien.

## 🔧 Comment ça marche

```text
src/  →  npm run build  →  widget.js  →  GitHub Pages  →  Grist
```

1. Le widget regarde s'il est affiché dans Grist. Sinon, il montre la démonstration.
2. Il trouve tout seul l'adresse de votre serveur Grist : il n'y a rien à régler, que Grist soit hébergé ou installé chez vous.
3. Il lit deux tables internes de Grist, qui décrivent les tables et les colonnes.
4. Il calcule les liaisons, range les tables et dessine le schéma.

<details>
<summary><b>📂 Structure du code</b></summary>

```text
src/
  main.js      point d'entrée : détection de Grist, chargement, démarrage
  app.js       démarre le widget et relie les parties de src/app/
  app/         une partie par fichier : affichage, zoom, focus, recherche,
               déplacement, mode édition, validation dans Grist, PDF, téléphone
  data/        lecture et écriture dans Grist, données de démonstration
  render/      dessin à l'écran (cartes, liaisons, panneaux, fenêtres) et du PDF
  *.js         calculs sans écran : liaisons, rangement, zoom, recherche…
  style.css    tous les styles
tests/         tests automatiques
images/        captures d'écran de cette page
index.html     la page du widget
widget.js      généré par « npm run build » : ne pas le modifier à la main
```

</details>

## 📝 Travailler sur le projet

Il vous faut Node.js 18, 20, ou 22 et plus.

| Commande | Ce qu'elle fait |
| --- | --- |
| `npm install` | Installe les outils du projet, la première fois. |
| `npm run dev` | Ouvre un serveur local sur <http://localhost:5181> et recompile à chaque modification. |
| `npm test` | Lance tous les tests une fois. |
| `npm run build` | Génère `widget.js`. |

> [!IMPORTANT]
> Après un changement dans `src/` : `npm run build`, puis `npm test`, puis un commit des sources **et** de `widget.js`.

## 🤝 Crédits et licence

Conçu et piloté par **Hanta** ([@hantaranui](https://github.com/hantaranui)). Le code a été écrit avec une IA, [Claude Code](https://claude.com/claude-code).

Le PDF est fabriqué avec [jsPDF](https://github.com/parallax/jsPDF).

Licence [MIT](LICENSE).
