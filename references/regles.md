# Les onze règles, en détail

Chaque règle porte le nom que le script affiche et que `--ignore` accepte.

## Sommaire

1. Rayons concentriques (`rayons`)
2. Espacements en multiples de 4 (`espacements`)
3. Profondeur en trois couches (`profondeur`)
4. Élévation en thème sombre (`elevation`)
5. Couleurs 60-30-10 (`couleurs`)
6. Contraste du texte (`contraste`)
7. Typographie (`typo`)
8. Cohérence des valeurs (`coherence`)
9. Débordement (`debordement`)
10. Images (`images`)
11. États translucides (`etats`)

## 1. Rayons concentriques (`rayons`)

Rayon intérieur = rayon extérieur moins la distance entre les deux bords. Cette distance est le padding, plus la bordure s'il y en a une.

- Carte `border-radius: 24px`, padding 8 : l'image dedans prend 16.
- Si la distance dépasse le rayon extérieur, la règle ne dit rien : choisis un petit rayon de l'échelle du projet.
- Contenu collé au bord : `overflow: hidden` sur le parent, sans rayon sur l'enfant.
- En CSS : `--r: 24px; --p: 8px;` puis `border-radius: calc(var(--r) - var(--p))` sur l'enfant. En Tailwind : `rounded-3xl p-2` contient `rounded-2xl`.

## 2. Espacements en multiples de 4 (`espacements`)

Padding, marge et gap pris dans 4, 8, 12, 16, 24, 32, 48, 64, 96.

- En Tailwind, avec l'échelle d'origine, les pas entiers tombent juste (`p-3` = 12). Évite `p-2.5`, `p-3.5` et les valeurs libres comme `p-[13px]`.
- 1 et 2 px restent permis pour une bordure ou une correction optique.
- Les valeurs fluides (`clamp()`, `vw`) sont permises, avec des bornes multiples de 4.
- Remets à zéro les marges par défaut du navigateur sur les titres, paragraphes et listes.
- Rapproche ce qui va ensemble : l'écart dans un groupe est plus petit que l'écart entre deux groupes.

## 3. Profondeur en trois couches (`profondeur`)

Un élément qui flotte (carte, menu, modale) porte une ombre ambiante large et douce, une ombre de contact courte, et un liseré clair.

```css
--ombre: 0 12px 32px rgb(0 0 0 / .08), 0 1px 3px rgb(0 0 0 / .10), inset 0 1px 0 rgb(255 255 255 / .6);
```

- Une seule source de lumière : toutes les ombres descendent dans la même direction.
- Plus l'élément est haut, plus l'ombre ambiante est large et légère.
- Deux ou trois niveaux en variables pour tout le projet, pas une ombre par composant.
- N'ajoute pas d'ombre à ce qui ne flotte pas. Une bordure peut servir de liseré.

## 4. Élévation en thème sombre (`elevation`)

Sur fond sombre, une ombre se voit à peine : c'est la clarté qui dit ce qui est devant. Chaque niveau est un peu plus clair que celui qui le porte.

```css
--fond: #0f1115; --surface-1: #181b21; --surface-2: #21252d; --surface-3: #2b303a;
```

- Une modale est plus claire qu'une carte, qui est plus claire que la page.
- Ce qui est creusé (champ, bloc de code, piste d'un curseur) peut être plus sombre.
- Vérifie que le texte garde un contraste d'au moins 4,5 pour 1 sur la surface la plus claire.

## 5. Couleurs 60-30-10 (`couleurs`)

Environ 60 % de dominante (le fond), 30 % de secondaire (surfaces, blocs), 10 % d'accent.

- L'accent va aux actions et à l'état actif. S'il est partout, il ne montre plus rien.
- Une teinte d'accent, deux au plus. Les couleurs d'état (erreur, succès) ne comptent pas.
- C'est un repère, pas une cible au pixel : une page de texte à 90 % de blanc peut être juste.

## 6. Contraste du texte (`contraste`)

Un texte se lit à 4,5 pour 1 sur sa surface, 3 pour 1 s'il est grand (24 px, ou 18,66 px en gras). C'est le critère 1.4.3 des WCAG.

- Le rapport se calcule entre la couleur du texte, opacité comprise, et la première surface opaque derrière lui.
- Le gris des libellés secondaires est le premier à tomber : choisis-le sur la surface la plus claire où il sert, pas sur le fond de page.
- Un texte désactivé n'est pas mesuré. Un texte posé sur une image ou un dégradé ne se calcule pas : le script le compte « à juger », regarde la capture.
- Le thème sombre est mesuré à part. Un texte lisible en clair peut tomber en sombre.
- `✗` si un texte passe sous 3 pour 1 ou si plus d'un texte sur dix est sous le seuil ; `△` en dessous.

## 7. Typographie (`typo`)

Une échelle courte, des paragraphes qui respirent, les bons signes.

- Six à neuf tailles de texte, trois ou quatre graisses, deux familles au plus. Au-delà, chaque composant a choisi la sienne.
- Pas de texte sous 12 px, sauf choix de charte assumé.
- Un paragraphe de trois lignes ou plus : interligne d'au moins 1,3, lignes de 45 à 75 signes (90 au plus).
- `…` et non `...`, l'apostrophe typographique `’` et non `'`.
- En français (`lang="fr"`) : une espace insécable devant `; : ! ?` et à l'intérieur de `« »`, sinon un signe se retrouve seul en début de ligne. L'heure (`12:30`), une URL et le code ne sont pas comptés.
- Jamais de `✗` : ces points se jugent.

## 8. Cohérence des valeurs (`coherence`)

Un système a peu de valeurs. Le script compte, par site, les rayons différents (les pastilles à part), et par page les ombres et les couleurs de texte.

- Trois à cinq rayons, deux ou trois ombres, trois à cinq couleurs de texte (titre, texte, secondaire, accent, état).
- Les rayons calculés pour rester concentriques (règle 1) s'ajoutent à l'échelle : c'est attendu, le compte reste un repère.
- Corrige dans les variables du thème, pas composant par composant.

## 9. Débordement (`debordement`)

Une page ne défile jamais de côté, à aucune largeur. C'est le critère 1.4.10 des WCAG, qui demande 320 px.

- Contrôle au moins deux largeurs : `--width 1440,390`.
- Le script nomme l'élément qui dépasse et de combien. Les causes habituelles : une largeur fixe, un tableau sans boîte défilante, un mot long sans coupure, un `100vw` qui ignore la barre de défilement.
- Une app qui défile dans une boîte (`<main>` en `overflow: auto`) ne fait jamais défiler le document : le script contrôle aussi la boîte qui tient lieu de page et le dit (« 15 px de trop dans main »). Un tableau large dans sa propre boîte défilante n'est pas un écart.
- Chrome sans écran masque les barres de défilement, comme un Mac au trackpad. Sous Windows, ou sur un Mac avec une souris, la barre prend 15 px : un `100vw` ou un `100cqw` dépasse alors d'autant. `--barres` les dessine ; lance le contrôle une fois avec, à la largeur d'ordinateur.
- Sans `<meta name="viewport" content="width=device-width, initial-scale=1">`, un téléphone dessine la page en 980 px puis la réduit : `✗`.
- Un texte coupé garde ses points de suspension (`text-overflow: ellipsis`) ; coupé net, il est signalé en `△`. Un texte réservé aux lecteurs d'écran (`sr-only`) n'est pas compté.

## 10. Images (`images`)

Ni déformée, ni floue.

- Une image étirée (proportions affichées différentes des proportions du fichier, sans `object-fit`) est un `✗` : pose `object-fit: cover` ou les bonnes dimensions.
- Une image matricielle affichée à plus de 1,15 fois sa taille est floue : `△`. Fournis un fichier plus grand ou un `srcset`. Un fond d'ambiance déjà flou peut rester tel quel : dis-le.
- Une image sans attribut `alt` est comptée. Décorative, elle porte `alt=""`.

## 11. États translucides (`etats`)

Une surface opaque au repos reste opaque au survol, au focus et à l'appui.

- Le cas type : une carte en `background: var(--card)` qui passe à `rgb(… / 0.4)` au survol. Sur un fond uni, ça fait une teinte. Posée sur une image, ou à cheval sur deux fonds, la carte laisse voir ce qu'elle recouvre et son texte devient illisible.
- Le script lit les règles CSS d'état (`:hover`, `:focus-visible`, `:focus-within`, `:active`, y compris `:has(a:hover)` et le CSS imbriqué de Tailwind 4), sans rien survoler. Il ne retient que les surfaces opaques au repos.
- `✗` sous 70 % d'opacité quand la surface recouvre une image ou deux fonds ; `△` sinon.
- Corrige par une couleur pleine : `color-mix(in oklab, var(--muted) 40%, var(--card))` au lieu de `var(--muted)` à 40 %.
- Un bouton transparent au repos qui se teinte au survol n'est pas concerné : c'est le bon usage de la transparence.
