# Comprendre les agents IA — pas seulement les utiliser

Ce document explique comment fonctionnent réellement les agents IA de développement
(Devin, mais le modèle mental vaut pour Claude Code, Cursor, Copilot, etc.), ce que
sont les « squads » multi-agents dont parle LinkedIn, et comment nous les avons mises
en place dans ce dépôt. L'objectif : que tu puisses l'expliquer à quelqu'un d'autre
avec tes propres mots.

---

## 1. Ce qu'est un agent IA — la vérité simple

Un modèle de langage (LLM) seul est une **machine à prédire du texte**. Tu lui donnes
du texte, il produit du texte. Point. Il ne « fait » rien : il ne peut ni lire un
fichier, ni lancer une commande, ni vérifier qu'il dit vrai.

Un **agent**, c'est un LLM placé dans une **boucle** avec des **outils** :

```
┌─────────────────────────────────────────────┐
│  1. Le LLM lit le contexte (la conversation)│
│  2. Il décide d'une action (« lire tel      │
│     fichier », « lancer telle commande »)   │
│  3. Le HARNESS (le programme autour) exécute│
│     l'outil pour de vrai                    │
│  4. Le résultat est ajouté au contexte      │
│  5. Retour en 1 — jusqu'à ce que le LLM     │
│     estime avoir fini                       │
└─────────────────────────────────────────────┘
```

**Le LLM ne fait rien lui-même.** Il *demande* ; le harness (le programme qui l'entoure,
ici Devin CLI) exécute. Quand « Devin lit un fichier », c'est le harness qui le lit et
colle le contenu dans la conversation. Quand « Devin commit », c'est le harness qui
lance `git commit`.

Cette distinction est la clé de tout le reste :

- **L'intelligence est probabiliste** — le LLM peut se tromper, halluciner, oublier.
- **Le harness est déterministe** — il fait exactement ce qu'on lui dit, toujours.
- Toute la discipline d'ingénierie consiste à **ne pas laisser le probabiliste décider
  seul de ce qui doit être déterministe** (d'où les hooks, les tests, les validations —
  on y revient).

## 2. La fenêtre de contexte — le bureau de travail

Le LLM n'a **aucune mémoire** entre deux appels. Tout ce qu'il « sait » à un instant
donné, c'est le contenu de sa **fenêtre de contexte** : la conversation complète
(tes messages, ses réponses, les fichiers lus, les sorties de commandes) — comme un
bureau sur lequel on empile les papiers.

Deux conséquences énormes :

1. **Le bureau a une taille maximale** (262k tokens ici). Quand il est plein, on résume
   et on jette des papiers — l'agent « oublie » littéralement des détails du début.
2. **Un bureau encombré dégrade la qualité.** Un LLM noyé sous 200k tokens de divers
   sujets fait moins bien qu'un LLM concentré sur 20k tokens d'une seule tâche.

C'est la raison d'être des **subagents** — pas une fantaisie marketing.

## 3. Subagents — pourquoi déléguer fonctionne

Un **subagent** est un agent indépendant lancé par l'agent principal :

```
Agent principal (orchestrateur)
├── sa propre conversation, son propre bureau
│
├── subagent A ── conversation SEPARÉE, bureau vierge
│   reçoit : uniquement le brief écrit par le parent
│   rend   : un rapport final (le parent ne voit PAS ses
│            50 lectures de fichiers — juste la conclusion)
│
└── subagent B ── idem, en parallèle possible
```

Trois bénéfices réels :

1. **Bureau propre.** Le subagent part de zéro avec un brief précis — il n'est pas
   pollué par les 3 heures de conversation précédentes. Meilleure concentration.
2. **Le parent reste propre aussi.** Une recherche qui exige de lire 30 fichiers
   remplirait le bureau du parent ; déléguée, elle ne lui coûte que le rapport final.
3. **Parallélisme.** Plusieurs subagents peuvent travailler en même temps.

Et un coût à connaître : **chaque subagent facture ses propres appels au modèle**.
Cinq subagents qui implémentent en parallèle = cinq conversations payantes. La
parallélisation massive n'est rentable que si le temps gagné vaut ce prix. C'est
pourquoi la squad ici est dimensionnée sobrement — voir §7.

## 4. La « squad » — ce que le schéma veut vraiment dire

Le schéma « AI Software Engineering Squad » (Product, UX, Architect, Tester, Engineer,
SecOps, Merger, DevOps pilotés par un Orchestrator) n'est **pas un logiciel qu'on
installe**. C'est un **pattern d'organisation de prompts** :

| Élément du schéma | Réalité technique |
|---|---|
| Un « agent Backend Engineer » | Un fichier markdown contenant un **prompt système** spécialisé (« tu es un ingénieur, voici tes règles ») + des restrictions d'outils |
| L'« orchestrator » | L'agent principal, qui décide quand déléguer et à qui |
| « TDD Loop » | L'orchestrateur demande d'abord un test qui échoue, puis le code qui le fait passer — une **procédure**, pas une magie intégrée |
| « Security Fix Loop » | L'orchestrateur fait relire le code par le reviewer et corrige ce qu'il trouve — encore une procédure |
| « HITL » (human in the loop) | Les moments où **l'humain** valide : approbations d'actions sensibles, arbitrages métier, validation finale |

La spécialisation fonctionne pour une raison simple : un LLM à qui on donne un rôle
étroit et des règles précises (« tu es reviewer, tu ne modifies rien, tu cherches ces
5 catégories de problèmes ») produit un travail plus discipliné qu'un LLM généraliste
à qui on demande tout à la fois. **C'est de l'ingénierie de prompts, pas de l'IA
supplémentaire** — même modèle derrière, instructions différentes.

## 5. Skills, agents, hooks — les trois mécanismes distincts

Ces trois mots sont souvent confondus. Ils répondent à trois besoins différents :

### Skill = procédure réutilisable (prompt enregistré)

Un skill est un **texte d'instructions enregistré** qu'on invoque d'un mot (`/feature`).
C'est la procédure écrite une fois au lieu d'être ré-expliquée à chaque session.
Notre `.devin/skills/feature/SKILL.md` décrit le pipeline : cadrage → tests →
implémentation → vérifications → revue → commit. Quand tu tapes « utilise le skill
feature pour X », l'agent lit cette procédure et la suit.

### Agent (subagent profile) = rôle + permissions

Un profil de subagent définit **qui** travaille : son prompt système (le rôle), ses
outils autorisés (le reviewer ne peut pas éditer — lecture seule), éventuellement le
modèle utilisé. Ce sont les fichiers `.devin/agents/*.md`. Le rôle est joué par le
même LLM que toi et moi — l'efficacité vient de la spécialisation du brief.

### Hook = règle déterministe (le harness)

Un hook est un **programme classique** (pas d'IA) exécuté par le harness à des moments
précis : avant une commande shell, après une édition… Il peut **bloquer** l'action.

C'est le complément indispensable de l'IA. Le LLM est intelligent mais probabiliste :
il *peut* oublier qu'un force-push est dangereux. Le hook est stupide mais infaillible :
il bloque `git push --force` **à tous les coups**, sans réfléchir, sans pouvoir être
convaincu. La règle d'architecture à retenir :

> **Ce qui ne doit jamais arriver doit être interdit par du déterministe (hook, test,
> validation CI), pas par une instruction au LLM.**

## 6. Ce qui est en place dans ce dépôt

```
.devin/
├── agents/                     ← la squad (rôles + permissions)
│   ├── engineer.md             write-capable, connaît les règles du monorepo
│   ├── tester.md               écrit et fait passer les tests (filets existants)
│   ├── reviewer.md             read-only : sécurité, correctness, frontières
│   └── devops.md               CI/CD, GitHub Actions, déploiement EC2
│
├── skills/
│   └── feature/SKILL.md        ← la procédure d'orchestration (le pipeline)
│
├── hooks.v1.json               ← le harness déterministe
└── hooks/
    └── guard.js                bloque rm -rf, force-push, reset --hard…
```

Rôles du schéma LinkedIn **volontairement non reproduits** : Product, UX/UI, Architect,
Test Planner, Code Merger. Pourquoi : une squad de 10 agents est dessinée pour une
équipe. En solo, le produit c'est **toi** (le HITL), l'architecture émerge de la
conversation, planifier et écrire les tests est un seul rôle, et merger est trivial.
Reproduire le schéma à l'identique aurait multiplié les coûts sans gagner de qualité —
le bon design de squad dépend de la taille de l'équipe humaine, pas du diagramme.

## 7. Comment s'en servir concrètement

**Le pipeline complet** — dans une session Devin :

```
utilise le skill feature : ajouter un export CSV des demandes de sourcing
```

L'orchestrateur cadre, délègue au besoin au testeur puis à l'ingénieur, fait les
vérifications lui-même (tsc, validation domaines), fait auditer par le reviewer,
corrige les findings, et commit. Tu gardes la main à chaque étape sensible (HITL).

**À la carte** — délégation explicite :

```
fais auditer les fichiers modifiés par le reviewer
en subagent, explore comment le pricing des achats groupés est calculé
fais débugger le dernier déploiement échoué par le devops en subagent
```

**Rien du tout** — pour une petite modif de 20 lignes, l'agent principal fait le
travail directement ; un subagent coûte plus qu'il ne rapporte.

## 8. Les limites honnêtes

1. **Un subagent ne voit pas ta conversation.** Il ne sait que ce que le brief lui dit.
   Un brief flou = un travail à côté. La qualité de l'orchestration = la qualité des briefs.
2. **Les reviewers IA ne remplacent pas les tests.** Un audit relit du code ; il ne
   prouve rien. Les tests prouvent (partiellement) — c'est pour ça que le pipeline met
   les vérifications déterministes (tsc, tests, validate-domains) avant l'audit probabiliste.
3. **Le coût scale linéairement** avec le nombre d'agents actifs. La squad est un
   investissement qualité, pas une économie.
4. **Le format des subagents custom est expérimental** dans Devin CLI — il peut évoluer.
5. Le garbage collector de la squad, c'est toi : si un subagent dérive, interromps-le
   et reformule le brief plutôt que de le laisser consommer.

## 9. La version en une phrase

> Un agent IA = un LLM qui décide, une boucle qui exécute, un bureau qui se remplit ;
> une squad = la même chose en plusieurs bureaux spécialisés qu'un orchestrateur
> briefe un par un ; et le harness = les règles non négociables qu'aucun LLM,
> même malin, même fatigué, ne peut enfreindre.
