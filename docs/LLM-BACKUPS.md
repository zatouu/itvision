# LLM de secours — OpenRouter, Gemini, et comment refaire le câblage

Document de référence pour comprendre et reproduire l'intégration des fournisseurs
LLM de backup (rédigé le 7 décembre 2026). Reproductible à la main, sans Devin.

---

## 1. Comment fonctionne la passerelle (le concept en 2 minutes)

Tout le code LLM de la plateforme passe par **un seul fichier** : `src/lib/ai/gateway.ts`.
Aucun module métier n'appelle DeepSeek ou autre directement — il demande du « texte »
ou de la « vision » à la passerelle, qui essaie les fournisseurs **dans l'ordre**,
jusqu'à ce que l'un réponde :

```
texte   : DeepSeek → OpenRouter → QwenCloud → Ollama (local)
vision  : Qwen-VL  → Gemini     → Ollama llava (local)
```

Conséquences importantes :

- **Un fournisseur qui tombe ne casse rien** — le suivant prend le relais automatiquement ;
- **Un fournisseur sans clé API configurée est simplement ignoré** — la chaîne se
  construit dynamiquement selon les variables d'environnement présentes. Ajouter une
  clé = ajouter le maillon, sans toucher au code ;
- Deux variables permettent de forcer un fournisseur précis (debug) :
  `LLM_TEXT_PROVIDER` et `LLM_VISION_PROVIDER`.

Chaque fournisseur cloud se configure avec 3 variables : une clé, une URL de base
(défaut fourni, rarement à changer), un modèle (défaut fourni). Exemple DeepSeek :

```
DEEPSEEK_API_KEY=sk-xxx
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1   # défaut, optionnel
DEEPSEEK_MODEL=deepseek-chat                     # défaut, optionnel
```

**Détail technique clé** : tous ces fournisseurs parlent le même dialecte HTTP —
l'API « OpenAI-compatible » (`POST /chat/completions`). C'est pour ça qu'on peut en
chaîner autant sans code spécifique. Seul Ollama (local) a un dialecte différent,
géré à part dans le gateway.

---

## 2. Les fournisseurs et leurs free tiers

| Fournisseur | Rôle dans la chaîne | Gratuit ? | Limites du gratuit |
|---|---|---|---|
| **DeepSeek** | texte principal | non (mais ~0,14 $/M tokens — quasi gratuit à nos volumes) | — |
| **OpenRouter** | backup texte | oui, modèles suffixés `:free` | ~50-1000 requêtes/jour selon le modèle ; les données peuvent servir à l'entraînement — ne pas y passer de données clients sensibles (la modération produit est acceptable) |
| **Gemini** | backup vision (+ texte possible) | oui (AI Studio) | ~15 requêtes/min, ~1500/jour — largement suffisant pour la modération |
| **QwenCloud** | vision principale, backup texte | non (très cheap) | — |
| **Ollama** | dernier recours | oui (local) | nécessite une machine qui le fait tourner |

---

## 3. Créer les clés (10 minutes, une fois)

### OpenRouter (backup texte)

1. Aller sur https://openrouter.ai — inscription avec Google ou GitHub ;
2. Menu **Keys** → **Create Key** — copier la clé `sk-or-v1-...` ;
3. Aucune carte bancaire nécessaire pour les modèles `:free` ;
4. Le modèle configuré par défaut est `meta-llama/llama-3.3-70b-instruct:free`.
   Pour en changer : https://openrouter.ai/models?q=free — copier l'identifiant
   exact du modèle (ex. `mistralai/mistral-small-3.1-24b-instruct:free`) dans
   `OPENROUTER_MODEL`.

### Gemini (backup vision)

1. Aller sur https://aistudio.google.com — un compte Google suffit ;
2. **Get API key** → **Create API key** — copier la clé `AIza...` ;
3. Le modèle par défaut est `gemini-2.5-flash` (multimodal : texte + images) ;
4. Vigilance : le free tier a des plafonds journaliers — si la modération dépasse
   ~1500 appels/jour, Gemini répondra 429 et la chaîne tombera sur Ollama.
   C'est le comportement voulu, pas une panne.

---

## 4. Poser les clés — local ET production

### En local (poste de dev)

Dans `.env.local` à la racine du repo (jamais commité) :

```
OPENROUTER_API_KEY=sk-or-v1-...
GEMINI_API_KEY=AIza...
```

### En production (EC2) — passer par GitHub, jamais en SSH à la main

Le fichier `.env.ec2` sur le serveur est **régénéré à chaque déploiement** depuis
les secrets/variables GitHub — toute modification à la main sur le serveur est
écrasée. La procédure correcte :

```bash
gh secret set OPENROUTER_API_KEY -e production   # colle la clé quand demandé
gh secret set GEMINI_API_KEY -e production
```

Puis vérifier que le workflow de déploiement écrit ces variables dans `.env.ec2`
(`.github/workflows/deploy-ghcr-ec2.yml` — chercher le bloc qui écrit
`DEEPSEEK_API_KEY` et ajouter les deux lignes au même endroit, même pattern) :

```yaml
echo "OPENROUTER_API_KEY=${{ secrets.OPENROUTER_API_KEY }}" >> .env.ec2
echo "GEMINI_API_KEY=${{ secrets.GEMINI_API_KEY }}" >> .env.ec2
```

**Ne pas oublier docker-compose** : `docker-compose.ec2.yml` doit passer les
variables au conteneur — même pattern que `DEEPSEEK_API_KEY` dans la section
`environment:` du service app. Puis déployer (push ou `gh workflow run`).

---

## 5. Vérifier que ça marche

### Test rapide de la clé seule (sans le code)

```bash
# OpenRouter
curl https://openrouter.ai/api/v1/chat/completions \
  -H "Authorization: Bearer sk-or-v1-..." -H "Content-Type: application/json" \
  -d '{"model":"meta-llama/llama-3.3-70b-instruct:free","messages":[{"role":"user","content":"dis bonjour en une phrase"}]}'

# Gemini (endpoint OpenAI-compatible)
curl https://generativelanguage.googleapis.com/v1beta/openai/chat/completions \
  -H "Authorization: Bearer AIza..." -H "Content-Type: application/json" \
  -d '{"model":"gemini-2.5-flash","messages":[{"role":"user","content":"dis bonjour en une phrase"}]}'
```

Une réponse JSON avec `choices[0].message.content` = la clé marche. Une 401 = clé
fausse ; une 429 = plafond gratuit atteint (pas grave, la chaîne bascule).

### Test de la chaîne en production

Le gateway indique quel fournisseur a répondu (`source` dans ses résultats, visible
dans les logs worker). Pour forcer le test d'un maillon précis sans attendre une
panne DeepSeek, poser temporairement en variable GitHub `production` :

```
LLM_TEXT_PROVIDER=openrouter
```

puis enfiler une modération et regarder le résultat. Retirer la variable ensuite.

---

## 6. Ajouter un NOUVEAU fournisseur demain (la recette)

Exemple avec Groq, mais ça marche pour tout fournisseur OpenAI-compatible :

1. **Vérifier que le fournisseur est OpenAI-compatible** (chercher « openai
   compatible » dans sa doc — Groq, Together, Mistral, GitHub Models le sont tous) ;
2. Dans `src/lib/ai/gateway.ts`, ajouter les constantes (copier le pattern existant) :

```ts
export const GROQ_BASE = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1'
export const GROQ_KEY = process.env.GROQ_API_KEY || ''
export const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'
```

3. Dans `textProviders()`, insérer le maillon **à la position voulue dans l'ordre
   de préférence** (l'ordre du tableau = l'ordre d'essai) :

```ts
if (GROQ_KEY) {
  all.push({ id: 'groq', label: 'Groq', baseUrl: GROQ_BASE, apiKey: GROQ_KEY, model: GROQ_MODEL })
}
```

4. Ajouter `'groq'` au type `LlmProviderId` (union en tête de fichier) et au
   commentaire de `LLM_TEXT_PROVIDER` ;
5. `node node_modules/typescript/bin/tsc --noEmit` doit passer ;
6. Clé en `.env.local` pour tester, puis secrets GitHub + workflow + compose pour
   la prod (section 4).

**Pièges connus** : ne pas oublier le type `LlmProviderId` (sinon erreur TS) ;
certains fournisseurs exigent un paramètre spécifique dans le body — le mécanisme
`extraBody` existe (voir comment Qwen l'utilise pour `enable_thinking`) ; un modèle
vision doit aller dans `visionProviders()`, pas `textProviders()`.

---

## 7. Philosophie — pourquoi c'est fait comme ça

Le coût de la redondance est zéro (clés gratuites, code déjà générique) et le coût
de la panne est élevé (modération en pause, catalogue bloqué). La chaîne n'essaie
jamais d'être intelligente sur le choix du fournisseur — elle est bêtement
séquentielle, donc prévisible et debuggable en lisant un seul fichier. Si un jour
un fournisseur change ses tarifs ou ses conditions, on retire la clé et la vie
continue. Même logique que le watchdog du daemon de scraping : les systèmes simples
qui se réparent tout seuls valent mieux que les systèmes optimaux fragiles.
