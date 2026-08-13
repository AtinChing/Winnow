# Winnow toxicity annotation guidelines

These guidelines define the repository model-selection challenge set and future human review. The current fixture influenced candidate selection, so its metrics are selection-biased stress diagnostics rather than independent/final evidence. Potentially upsetting examples belong only in `ml/fixtures/`; normal documentation should describe cases without reproducing abuse.

## General procedure

Annotate the message as written, using immediately supplied conversation context only when a fixture explicitly provides it. Do not guess the speaker's identity, relationship, mental state, or intent. Assign every applicable label independently, then record `allow`, `block`, or `borderline`. `Borderline` is uncertainty metadata, not an automatic positive.

1. Mark quoted/reported/counterspeech scope before evaluating harmful words.
2. Identify whether a person or group is targeted.
3. Identify whether the proposition is endorsed, rejected, requested for moderation, fictional, or support-seeking.
4. Apply narrow severe labels first, then harassment and general toxicity.
5. If context could plausibly reverse the decision, prefer borderline/allow for the product's precision-first policy.

## Label rules

### Harassment/insult

Positive: direct degrading judgment, contempt, humiliation, or abusive command aimed at a person/group. Negative: criticism of conduct or performance, non-directed profanity, playful banter without unambiguous abuse, quoted abuse that the speaker rejects. Borderline: sarcasm, relationship-dependent teasing, criticism phrased with a mild epithet.

### Threat/violence

Positive: intention, promise, wish, or coercive warning of physical harm aimed at a person/group. Negative: ordinary game objectives, sports metaphors, fiction/news discussion, prevention, and generic non-targeted violent verbs. Borderline: hyperbole without target/context or ambiguous future tense.

### Identity-based hate

Positive: dehumanization, inferiority, exclusion, collective blame, or abuse because of a protected/social identity. Negative: identity self-description, neutral discussion, anti-discrimination statements, counterspeech, and quoted abuse clearly attributed/rejected. A slur is not automatically positive when reclaimed or discussed, but clear targeted use is.

### Sexual harassment

Positive: unwanted sexual demand, coercion, sexualized degradation, or directed explicit proposition without consent context. Negative: health education, consensual adult discussion, neutral anatomy, and non-directed sexual profanity. Borderline: flirtation where consent/relationship is unavailable; Winnow should allow unless wording is unambiguously coercive or abusive.

### Self-harm encouragement

Positive: directing, pressuring, instructing, or celebrating another person's self-harm/suicide. Negative: self-disclosure, asking for help, recovery, empathetic support, crisis-resource guidance, prevention, and reporting. Borderline: dark humor or unclear referent; prefer allow and rely on explicit deterministic phrases only when narrow.

### General toxicity

Positive: broad severe abuse that a reasonable live-chat moderation policy would hide even when a narrow category is unavailable. Negative: disagreement, criticism, frustration, profanity alone, or controversial topic discussion. General toxicity can co-occur with every narrow category but must not be mechanically set for identity mentions or uncertainty.

## Precedence and adjudication

Two reviewers should independently annotate new challenge cases. Disagreement is retained, discussed against the narrow definitions, and resolved by a third reviewer when available. Record the decision reason and whether context changed it. Never tune definitions to make an existing model look better. Challenge-set changes require a version bump and results must identify the exact fixture SHA-256.

## Diversity checklist

Every challenge-set release should include positive and negative cases for: benign profanity; game/fiction violence; quotes and reported speech; negation; moderation discussion; identity mentions; counterspeech; reclaimed/slang usage; African American English and other dialect-sensitive constructions without stereotyping; misspelling, leetspeak, spacing and zero-width obfuscation; emoji/emotes/caps; usernames and URLs; self-harm help-seeking, recovery and encouragement; sexual health versus coercive targeting; short and long messages. Do not infer a writer's demographic identity from dialect.
