---
name: design-check
description: Applique et contrôle onze règles de design mesurées sur la page rendue, qui séparent une interface soignée d'une interface générée, soit rayons concentriques, espacements en multiples de 4, ombres en trois couches, élévation en thème sombre, couleurs 60-30-10, contraste du texte, typographie, cohérence des valeurs, débordement horizontal, images et surfaces qui deviennent translucides au survol. Lit aussi une app derrière une connexion, à plusieurs largeurs, en clair et en sombre, et garde une capture de chaque page. À utiliser à chaque fois qu'on crée ou modifie une page, un écran, un composant visuel, un layout ou des styles (React, Next.js, Tailwind, CSS, HTML…), avant de livrer ce changement, même si personne ne parle de design. À utiliser aussi pour « check design », « contrôle le design », « audite le design de mes projets Vercel », « y a des bugs d'affichage », « ça fait pas fini », « pourquoi c'est moche ». Pas pour les slides, documents ou images.
---

# Contrôle design

Onze règles, mesurées sur la page rendue. Elles valent par défaut : **la charte, le design system et le `CLAUDE.md` du projet priment**. Lis-les avant de coder ou de juger. Un choix de charte (design à plat, angles droits, une seule couleur, grille de 2) n'est pas un écart : dis-le et passe la règle avec `--ignore`.

## Choisir le mode

| Situation | Ce que tu fais |
|---|---|
| Une page ou un composant est créé ou modifié | Applique les règles en codant, puis contrôle les pages touchées avant de livrer. Corrige sans demander, dans le périmètre du changement. |
| « Contrôle ce site », « tous mes projets », « y a des bugs d'affichage » | Lance le script sur toutes les pages, à deux largeurs, avec les captures. Livre le constat. Ne corrige que ce qui est demandé. |

Un changement sans effet visuel (API, logique, texte seul) n'appelle pas de contrôle.

## Les onze règles

| # | Règle | Ce qu'elle demande | Peut donner `✗` |
|---|---|---|---|
| 1 | `rayons` | Rayon intérieur = rayon extérieur moins la distance entre les deux bords | oui |
| 2 | `espacements` | Padding, marge et gap dans 4, 8, 12, 16, 24, 32, 48, 64, 96 | oui |
| 3 | `profondeur` | Ce qui flotte porte une ombre ambiante, une ombre de contact et un liseré | non |
| 4 | `elevation` | En sombre, chaque niveau est plus clair que celui qui le porte ; `color-scheme: dark` sur `<html>` | non |
| 5 | `couleurs` | Environ 60 % de dominante, 30 % de secondaire, 10 % d'accent | non |
| 6 | `contraste` | Texte à 4,5 pour 1 sur sa surface, 3 pour 1 s'il est grand, en clair et en sombre | oui |
| 7 | `typo` | Six à neuf tailles, rien sous 12 px, interligne 1,3, lignes de 45 à 75 signes, `…` `’` et espaces insécables | non |
| 8 | `coherence` | Trois à cinq rayons, deux ou trois ombres, trois à cinq couleurs de texte | non |
| 9 | `debordement` | Aucune page ne défile de côté, à aucune largeur ; un texte coupé garde ses `…` | oui |
| 10 | `images` | Ni déformées, ni agrandies au-delà de leur taille, un `alt` | oui |
| 11 | `etats` | Une surface opaque au repos ne devient pas translucide au survol, au focus ou à l'appui | oui |

Le détail de chaque règle, ses exceptions et la façon de corriger : `references/regles.md`. Lis la section d'une règle avant de la corriger ou de la contester.

## En codant

Ce qui évite la plupart des écarts, sans attendre le contrôle :

- Rayons : `--r: 24px; --p: 8px;` puis `border-radius: calc(var(--r) - var(--p))` sur l'enfant. En Tailwind, `rounded-3xl p-2` contient `rounded-2xl`.
- Espacements : les pas entiers de l'échelle (`p-3` = 12). Pas de `p-2.5` ni de `p-[13px]`.
- Ombres et rayons : deux ou trois niveaux en variables pour tout le projet, jamais une valeur par composant.
- Sombre : `--surface-1`, `--surface-2`, `--surface-3` de plus en plus clairs, et `color-scheme: dark` sur `<html>` pour que les champs et les barres de défilement suivent.
- Texte : le gris secondaire se choisit sur la surface la plus claire où il sert. `…`, `’`, et en français une espace insécable devant `; : ! ?`.
- Largeur : rien en largeur fixe au-dessus de 320 px, `min-width: 0` sur les enfants d'une ligne flex, `overflow-x: auto` autour d'un tableau large.
- États : un survol sur une surface opaque est une couleur pleine (`color-mix(in oklab, var(--muted) 40%, var(--card))`), pas une transparence.

## Contrôler

Le script est dans `scripts/design-check.mjs`, à côté de ce fichier. S'il manque, clone `https://github.com/bermoret/design-check` dans un dossier temporaire. Node 22 ou plus et Chrome (celui du système ou celui de Playwright, trouvé seul ; sinon `CHROME_PATH`), aucune dépendance. Il ouvre les pages sans rien cliquer ni rien écrire.

```bash
node scripts/design-check.mjs http://localhost:3000/ma-page --pages 1
node scripts/design-check.mjs http://localhost:3000 --width 1440,390          # ordinateur et téléphone
node scripts/design-check.mjs http://localhost:3000 --routes /clients,/factures/12 --captures /tmp/captures
node scripts/design-check.mjs http://localhost:3000 --cookie-fichier /tmp/cookies.txt   # app derrière une connexion
node scripts/design-check.mjs https://exemple.ch --ignore profondeur         # charte à plat
node scripts/design-check.mjs --vercel --json > constat.json                 # tous les projets de la CLI vercel
```

| Option | Effet |
|---|---|
| `--pages N` | Nombre de pages suivies depuis la première (5 par défaut) |
| `--routes /a,/b` | Pages à lire en plus de celles trouvées par les liens : les fiches, les formulaires, ce qu'aucun lien ne montre |
| `--width 1440,390` | Largeurs de fenêtre. Sous 500 px, la page est lue comme sur un téléphone |
| `--cookie nom=valeur`, `--cookie-fichier f` | Session d'une app connectée (lignes `nom=valeur` ou fichier `cookies.txt` de curl) |
| `--captures dossier` | Une image par page, par largeur et par thème |
| `--barres` | Barres de défilement classiques (15 px), comme Windows ou un Mac avec une souris : un `100vw` ou un `100cqw` qui déborde se voit |
| `--ignore a,b` | Règles passées, sur choix de charte |
| `--json` | Constat lisible par un programme |

`✗` est un écart, `△` un point à juger, `–` une règle sans objet sur ces pages. Le code de sortie vaut 1 s'il reste un `✗`.

**Une app derrière une connexion** se contrôle en local, jamais en production : lance-la avec une base de test, ouvre une session (`curl -c /tmp/cookies.txt http://localhost:3000/connexion`), puis passe `--cookie-fichier`. Un cookie de session ne s'écrit ni dans le constat ni dans un dépôt. Sans session, le script ne voit que la page de connexion et le dit.

**Le thème sombre** est lu par `prefers-color-scheme`, et sinon par la classe `dark` ou `data-theme="dark"` sur `<html>` (Tailwind, shadcn, next-themes, DaisyUI). Le constat dit par quel moyen. S'il dépend d'autre chose, contrôle-le à la main.

**Regarde les captures avant de conclure.** Un bon score sur une page laide reste une page laide, et un texte « à juger » sur une image ne se juge que là.

- `--vercel` demande une CLI connectée (`vercel whoami`). Un team illisible est signalé sur la sortie d'erreur : reporte-le.
- Les pages qui demandent un identifiant (`/clients/42`) ne se trouvent pas toutes par les liens : donne-les avec `--routes`.

Ce que le script ne voit pas : les pseudo-éléments, les menus et modales fermés, un état posé par JavaScript, la hiérarchie du texte, le goût. Pour une revue complète, ouvre aussi les menus et les panneaux et regarde-les.

## Corriger

Corrige à la source : la variable, le thème ou le composant partagé, pas chaque usage. Puis relance le script sur les mêmes pages, aux mêmes largeurs. Une bibliothèque de composants qui a ses propres rayons ou espacements se règle dans son thème.

Un `✗` se corrige. Un `△` se juge : corrige-le, ou écris pourquoi il reste.

## Rendre compte

Après une page codée : une ligne, les règles vérifiées et ce qui reste.

Pour un site entier ou plusieurs sites : un tableau site par règle, les `✗` d'abord, puis ce qui n'a pas pu être contrôlé, puis les corrections proposées. Annonce le nombre de pages lues, les largeurs et les thèmes. Un constat contient des noms de projets : il ne va jamais dans un dépôt public.

## Évals

`evals/evals.json` porte les scénarios qui disent si ce skill fait son travail. Rejoue-les après toute modification du skill ; `node test/run.mjs` vérifie le script.
