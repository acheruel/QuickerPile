# QuickerPile — développement

## Organisation

| Dossier | Contenu |
|---|---|
| `dist/index.html`, `dist/css/app.css` | Page et styles, communs avec QuickerBridge |
| `dist/js/engine.js` | Moteur de calcul, sans accès à la page ; aussi chargé comme Web Worker |
| `dist/js/section.js` | Sections HP et béton armé, multiplicateurs de groupe ; chargé avec le moteur |
| `dist/js/core.js` | Langue, nombres, menus |
| `dist/js/inputs.js`, `results.js`, `report.js`, `method.js` | Données, résultats, rapport, méthode |
| `dist/js/cases.js`, `autosave.js` | Avertissements, synthèse des cas ; sauvegarde dans le navigateur |
| `dist/js/springs.js`, `examples.js` | Exports CSV, exemples |
| `dist/js/boot.js` | État, calcul, fichiers, annulation, événements |
| `quickerpile/version.py` | Numéro de version, date et auteur (seule source) |
| `tests/` | Tests de calcul (pytest, avec Node) et test de la page (Playwright) |

## Commandes

```
python -m pip install -r requirements.txt
python build_portable.py          # écrit dist/version.js et QuickerPile-v<version>-<date>.html
python -m pytest tests
npm install --no-save playwright && npx playwright install chromium
node tests/browser/smoke.cjs
```

Pour travailler sur la page, lancer `python build_portable.py` une fois, puis
`python -m http.server -d dist`.

## Conventions

- Unités du moteur : m, kN, kN·m, kPa ; E en GPa. L'interface convertit en mm et mrad.
- Tout texte affiché existe en français et en anglais : `L(fr, en)` dans la page,
  `tr(fr, en)` dans le moteur, attribut `data-en` dans `index.html`.
- `tests/reference.py` reste indépendant du moteur : ne pas y copier du code JavaScript.

## Nouvelle version

1. Changer `quickerpile/version.py` et la ligne de version du `README.md`.
2. Ajouter « What's new in X » en tête de `CHANGELOG.md`.
3. Une fois la pull request fusionnée et les tests passés, GitHub publie la page portable à
   https://acheruel.github.io/QuickerPile/ (adresse fixe, sans numéro de version) et crée la
   release avec sa somme SHA-256.

Réglage requis une seule fois : Settings > Pages > Source : GitHub Actions.
