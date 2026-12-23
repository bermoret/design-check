---
name: design-check
description: Applique et contrôle cinq règles de design qui séparent une interface soignée d'une interface générée, soit rayons concentriques, espacements en multiples de 4, ombres en trois couches, élévation des surfaces en thème sombre et équilibre des couleurs 60-30-10. À utiliser à chaque fois qu'on crée ou modifie une page, un écran, un composant visuel, un layout ou des styles (React, Next.js, Tailwind, CSS, HTML…), avant de livrer ce changement, même si personne ne parle de design. À utiliser aussi pour « check design », « contrôle le design », « audite le design de mes projets Vercel », « ça fait pas fini », « pourquoi c'est moche ». Pas pour les slides, documents ou images.
---

# Contrôle design

Cinq règles, mesurées sur la page rendue. Elles valent par défaut : **la charte, le design system et le `CLAUDE.md` du projet priment**. Lis-les avant de coder ou de juger. Un choix de charte (design à plat, angles droits, une seule couleur) n'est pas un écart : dis-le et passe la règle avec `--ignore`.

## Choisir le mode

| Situation | Ce que tu fais |
|---|---|
| Une page ou un composant est créé ou modifié | Applique les règles en codant, puis contrôle les pages touchées avant de livrer. Corrige sans demander, dans le périmètre du changement. |
| « Contrôle ce site » ou « tous mes projets » | Lance le script, livre le constat. Ne corrige que ce qui est demandé. |

Un changement sans effet visuel (API, logique, texte seul) n'appelle pas de contrôle.

## Les cinq règles

### 1. Rayons concentriques (`rayons`)

Rayon intérieur = rayon extérieur moins la distance entre les deux bords. Cette distance est le padding, plus la bordure s'il y en a une.

- Carte `border-radius: 24px`, padding 8 : l'image dedans prend 16.
- Si la distance dépasse le rayon extérieur, la règle ne dit rien : choisis un petit rayon de l'échelle du projet.
- Contenu collé au bord : `overflow: hidden` sur le parent, sans rayon sur l'enfant.
- En CSS : `--r: 24px; --p: 8px;` puis `border-radius: calc(var(--r) - var(--p))` sur l'enfant. En Tailwind : `rounded-3xl p-2` contient `rounded-2xl`.

### 2. Espacements en multiples de 4 (`espacements`)

Padding, marge et gap pris dans 4, 8, 12, 16, 24, 32, 48, 64, 96.

- En Tailwind, avec l'échelle d'origine, les pas entiers tombent juste (`p-3` = 12). Évite `p-2.5`, `p-3.5` et les valeurs libres comme `p-[13px]`.
- 1 et 2 px restent permis pour une bordure ou une correction optique.
- Les valeurs fluides (`clamp()`, `vw`) sont permises, avec des bornes multiples de 4.
- Remets à zéro les marges par défaut du navigateur sur les titres, paragraphes et listes.
- Rapproche ce qui va ensemble : l'écart dans un groupe est plus petit que l'écart entre deux groupes.

### 3. Profondeur en trois couches (`profondeur`)

Un élément qui flotte (carte, menu, modale) porte une ombre ambiante large et douce, une ombre de contact courte, et un liseré clair.

```css
--ombre: 0 12px 32px rgb(0 0 0 / .08), 0 1px 3px rgb(0 0 0 / .10), inset 0 1px 0 rgb(255 255 255 / .6);
```

- Une seule source de lumière : toutes les ombres descendent dans la même direction.
- Plus l'élément est haut, plus l'ombre ambiante est large et légère.
- Deux ou trois niveaux en variables pour tout le projet, pas une ombre par composant.
- N'ajoute pas d'ombre à ce qui ne flotte pas. Une bordure peut servir de liseré.

### 4. Élévation en thème sombre (`elevation`)

Sur fond sombre, une ombre se voit à peine : c'est la clarté qui dit ce qui est devant. Chaque niveau est un peu plus clair que celui qui le porte.

```css
--fond: #0f1115; --surface-1: #181b21; --surface-2: #21252d; --surface-3: #2b303a;
```

- Une modale est plus claire qu'une carte, qui est plus claire que la page.
- Ce qui est creusé (champ, bloc de code, piste d'un curseur) peut être plus sombre.
- Vérifie que le texte garde un contraste d'au moins 4,5 pour 1 sur la surface la plus claire.

### 5. Couleurs 60-30-10 (`couleurs`)

Environ 60 % de dominante (le fond), 30 % de secondaire (surfaces, blocs), 10 % d'accent.

- L'accent va aux actions et à l'état actif. S'il est partout, il ne montre plus rien.
- Une teinte d'accent, deux au plus. Les couleurs d'état (erreur, succès) ne comptent pas.
- C'est un repère, pas une cible au pixel : une page de texte à 90 % de blanc peut être juste.

## Contrôler

Le script est dans `scripts/design-check.mjs`, à côté de ce fichier. S'il manque, clone `https://github.com/bermoret/design-check` dans un dossier temporaire. Node 22 ou plus et Chrome, aucune dépendance. Il ouvre les pages sans rien cliquer.

```bash
node scripts/design-check.mjs http://localhost:3000/ma-page --pages 1
node scripts/design-check.mjs http://localhost:3000 --width 390          # en largeur de téléphone
node scripts/design-check.mjs https://exemple.ch --ignore profondeur     # charte à plat
node scripts/design-check.mjs --vercel --json > constat.json             # tous les projets de la CLI vercel
```

`✗` est un écart, `△` un point à juger, `–` une règle sans objet sur ces pages. Le code de sortie vaut 1 s'il reste un `✗`.

- Seules les règles 1 et 2 peuvent donner un `✗` : elles se calculent. Les trois autres demandent un œil.
- Regarde toujours une capture de la page avant de conclure. Un bon score sur une page laide reste une page laide.
- Le thème sombre est lu s'il suit `prefers-color-scheme`. S'il dépend d'un bouton, contrôle-le à la main.
- Derrière une connexion, le script ne voit que la page de connexion. Contrôle l'app en local, ou dis qu'elle n'a pas été contrôlée.
- `--vercel` demande une CLI connectée (`vercel whoami`). Un team illisible est signalé sur la sortie d'erreur : reporte-le.

Ce que le script ne voit pas : les pseudo-éléments, les états au survol, les menus et modales fermés, la hiérarchie du texte, le goût.

## Corriger

Corrige à la source : la variable, le thème ou le composant partagé, pas chaque usage. Puis relance le script sur les mêmes pages. Une bibliothèque de composants qui a ses propres rayons ou espacements se règle dans son thème.

## Rendre compte

Après une page codée : une ligne, les règles vérifiées et ce qui reste.

Pour plusieurs sites : un tableau site par règle, les `✗` d'abord, puis ce qui n'a pas pu être contrôlé, puis les corrections proposées. Annonce le nombre de pages lues. Un constat contient des noms de projets : il ne va jamais dans un dépôt public.
